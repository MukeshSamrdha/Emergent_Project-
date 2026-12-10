import re
from typing import Any, Dict, List, Optional, TypedDict

from langgraph.graph import END, StateGraph

from app.agents.llm_adapter import generate_grounded_summary
from app.agents.security import extract_order_items_from_text, inspect_prompt_safety
from app.analytics.forecasting import compute_demand_forecast, detect_inventory_anomalies
from app.core.config import Settings
from app.schemas.agent import AgentExecuteRequest, AgentExecuteResponse, HistoricalSalePoint
from app.tools.backend_client import BackendToolClient, ToolCallError


class AgentGraphState(TypedDict, total=False):
    request: AgentExecuteRequest
    settings: Settings
    client: BackendToolClient
    steps: int
    route: List[str]
    pending_agents: List[str]
    next_node: str
    warnings: List[str]
    approval_ids: List[str]
    recommendations: List[Dict[str, Any]]
    findings: Dict[str, Any]
    shortages: List[Dict[str, Any]]
    reply: str
    token_usage: Dict[str, int]
    mode_used: str


def _tokenize_phrase(phrase: str) -> List[str]:
    tokens = [t for t in re.split(r"[\s\-_]+", phrase.lower()) if len(t) >= 2]
    # Singularize common plurals like bulbs -> bulb, fans -> fan, switches -> switch
    normalized = []
    for t in tokens:
        if t.endswith("ches") or t.endswith("shes") or t.endswith("xes"):
            normalized.append(t[:-2])
        elif t.endswith("s") and len(t) > 3:
            normalized.append(t[:-1])
        else:
            normalized.append(t)
    return list(dict.fromkeys(normalized))


def _pick_best_product_match(phrase: str, candidates: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Ranks candidate products by token overlap, SKU prefix match, and head-noun alignment."""
    tokens = _tokenize_phrase(phrase)
    head_token = tokens[-1] if tokens else ""

    def score_candidate(prod: Dict[str, Any]) -> tuple:
        name_lower = (prod.get("name") or "").lower()
        sku_lower = (prod.get("sku") or "").lower()
        name_words = re.split(r"[\s\-_]+", name_lower)

        exact_word_hits = sum(1 for t in tokens if t in name_words)
        substr_hits = sum(1 for t in tokens if t in name_lower or t in sku_lower)
        sku_prefix_hit = 1 if any(sku_lower.startswith(t) for t in tokens) else 0
        head_noun_end = 1 if head_token and name_words and name_words[-1] == head_token else 0
        return (exact_word_hits, substr_hits, sku_prefix_hit, head_noun_end, -len(name_words))

    return max(candidates, key=score_candidate)


def _classify_intent(message: str, mode: str) -> List[str]:
    text = message.lower()
    if mode == "ORDER_PARSE":
        return ["order_intelligence"]

    queue: List[str] = []
    if extract_order_items_from_text(message) and any(
        w in text for w in ["need", "order", "buy", "want", "quote", "send"]
    ):
        queue.append("order_intelligence")

    if any(w in text for w in ["purchase order", "procure", "replenish", "supplier", "reorder", "po "]):
        if "inventory_intelligence" not in queue:
            queue.append("inventory_intelligence")
        if "procurement" not in queue:
            queue.append("procurement")

    if any(w in text for w in ["stock", "inventory", "run out", "out of stock", "overstock", "anomaly"]):
        if "inventory_intelligence" not in queue:
            queue.append("inventory_intelligence")

    if any(w in text for w in ["invoice", "overdue", "payment", "receivable", "reminder", "credit"]):
        queue.append("finance")

    if any(
        w in text
        for w in [
            "revenue",
            "sales",
            "top customer",
            "top product",
            "performance",
            "forecast",
            "demand",
            "summarize",
            "summary",
            "report",
            "why did",
        ]
    ):
        queue.append("business_analytics")

    if any(w in text for w in ["shipment", "dispatch", "delivery", "fulfil", "fulfill", "delayed"]):
        queue.append("fulfilment")

    if not queue:
        queue.append("business_analytics")

    return queue


async def supervisor_node(state: AgentGraphState) -> Dict[str, Any]:
    steps = state.get("steps", 0) + 1
    route = list(state.get("route", []))
    if "SUPERVISOR_AGENT" not in route:
        route.append("SUPERVISOR_AGENT")

    settings = state["settings"]
    if steps > settings.agent_max_steps:
        warnings = list(state.get("warnings", []))
        warnings.append(f"Reached agent max step limit ({settings.agent_max_steps}); finalizing response.")
        return {"steps": steps, "route": route, "warnings": warnings, "next_node": "synthesizer"}

    pending = list(state.get("pending_agents", []))
    if steps == 1:
        req = state["request"]
        injection, sec_warnings, _ = inspect_prompt_safety(req.message)
        warnings = list(state.get("warnings", [])) + sec_warnings
        if injection:
            # Even when prompt injection phrasing appears, strictly disallow privilege bypass;
            # only execute safe read-only analytics or return refusal warning.
            return {
                "steps": steps,
                "route": route,
                "warnings": warnings,
                "pending_agents": [],
                "next_node": "synthesizer",
            }
        pending = _classify_intent(req.message, req.mode)
    else:
        warnings = list(state.get("warnings", []))

    if pending:
        next_agent = pending.pop(0)
        return {
            "steps": steps,
            "route": route,
            "warnings": warnings,
            "pending_agents": pending,
            "next_node": next_agent,
        }

    return {"steps": steps, "route": route, "warnings": warnings, "next_node": "synthesizer"}


async def order_intelligence_node(state: AgentGraphState) -> Dict[str, Any]:
    client = state["client"]
    req = state["request"]
    route = list(state.get("route", [])) + ["ORDER_INTELLIGENCE_AGENT"]
    warnings = list(state.get("warnings", []))
    findings = dict(state.get("findings", {}))
    pending = list(state.get("pending_agents", []))
    shortages = list(state.get("shortages", []))
    approval_ids = list(state.get("approval_ids", []))

    extracted = extract_order_items_from_text(req.message)
    matched_items: List[Dict[str, Any]] = []
    unmatched: List[Dict[str, Any]] = []

    try:
        for qty, phrase in extracted:
            tokens = _tokenize_phrase(phrase)
            candidates = await client.call_tool(
                "/tools/products/search",
                "ORDER_INTELLIGENCE_AGENT",
                {"query": " ".join(tokens) or phrase, "limit": 25},
            )
            if not candidates:
                merged: Dict[str, Dict[str, Any]] = {}
                for token in tokens:
                    res = await client.call_tool(
                        "/tools/products/search",
                        "ORDER_INTELLIGENCE_AGENT",
                        {"query": token, "limit": 25},
                    )
                    for item in res or []:
                        merged[item["productId"]] = item
                candidates = list(merged.values())

            if not candidates:
                unmatched.append({"phrase": phrase, "requestedQty": qty})
                continue

            best = _pick_best_product_match(phrase, candidates)
            available = best.get("stock", {}).get("availableQty", 0)
            is_short = available < qty
            matched_items.append(
                {
                    "productId": best["productId"],
                    "sku": best["sku"],
                    "name": best["name"],
                    "requestedQty": qty,
                    "unitPrice": best["sellingPrice"],
                    "availableQty": available,
                    "insufficientStock": is_short,
                }
            )
            if is_short:
                shortages.append(
                    {
                        "productId": best["productId"],
                        "sku": best["sku"],
                        "name": best["name"],
                        "requestedQty": qty,
                        "availableQty": available,
                        "shortfall": qty - available,
                    }
                )

        if unmatched:
            warnings.append(
                f"Could not match {len(unmatched)} item(s) to existing SKUs: "
                + ", ".join(u["phrase"] for u in unmatched)
            )

        draft_result = None
        if matched_items and req.customer_id:
            draft_result = await client.call_tool(
                "/tools/orders/propose-draft",
                "ORDER_INTELLIGENCE_AGENT",
                {
                    "customerId": req.customer_id,
                    "rawPromptText": req.message,
                    "items": [
                        {"productId": m["productId"], "quantity": m["requestedQty"]}
                        for m in matched_items
                    ],
                    "createApproval": True,
                },
            )
            if draft_result and draft_result.get("approval"):
                approval_ids.append(str(draft_result["approval"]["_id"]))

        findings["order_intelligence"] = {
            "matchedItems": matched_items,
            "unmatchedItems": unmatched,
            "draftOrder": draft_result.get("order") if draft_result else None,
        }

        if shortages:
            for agent in ["inventory_intelligence", "procurement"]:
                if agent not in pending:
                    pending.append(agent)

    except ToolCallError as exc:
        warnings.append(f"Order Intelligence tool error ({exc.code}): {exc}")

    return {
        "route": route,
        "warnings": warnings,
        "findings": findings,
        "pending_agents": pending,
        "shortages": shortages,
        "approval_ids": approval_ids,
    }


async def inventory_intelligence_node(state: AgentGraphState) -> Dict[str, Any]:
    client = state["client"]
    route = list(state.get("route", [])) + ["INVENTORY_INTELLIGENCE_AGENT"]
    warnings = list(state.get("warnings", []))
    findings = dict(state.get("findings", {}))
    recommendations = list(state.get("recommendations", []))

    try:
        low_stock = await client.call_tool(
            "/tools/inventory/low-stock", "INVENTORY_INTELLIGENCE_AGENT", {}
        )
        all_inv = await client.call_tool(
            "/tools/inventory/query", "INVENTORY_INTELLIGENCE_AGENT", {"limit": 50}
        )

        anomalies: List[Dict[str, Any]] = []
        if low_stock:
            sample_pid = str(low_stock[0]["productId"])
            movements = await client.call_tool(
                "/tools/inventory/movements",
                "INVENTORY_INTELLIGENCE_AGENT",
                {"productId": sample_pid, "limit": 30},
            )
            anomalies = detect_inventory_anomalies(movements or [])

        overstocked = [
            {
                "sku": row.get("productId", {}).get("sku"),
                "name": row.get("productId", {}).get("name"),
                "availableQty": row.get("availableQty", 0),
                "threshold": (row.get("productId", {}).get("reorderThreshold", 0) or 0) * 4,
            }
            for row in (all_inv or [])
            if row.get("productId")
            and row.get("availableQty", 0)
            > max(50, (row.get("productId", {}).get("reorderThreshold", 10) or 10) * 4)
        ]

        findings["inventory_intelligence"] = {
            "lowStockCount": len(low_stock or []),
            "lowStockItems": (low_stock or [])[:15],
            "overstockedItems": overstocked[:10],
            "anomaliesDetected": anomalies,
        }
        for ls in (low_stock or [])[:5]:
            recommendations.append(
                {
                    "type": "REORDER_ALERT",
                    "sku": ls.get("sku"),
                    "name": ls.get("name"),
                    "availableQty": ls.get("availableQty"),
                    "recommendedQty": ls.get("recommendedReorderQty"),
                }
            )
    except ToolCallError as exc:
        warnings.append(f"Inventory Intelligence tool error ({exc.code}): {exc}")

    return {
        "route": route,
        "warnings": warnings,
        "findings": findings,
        "recommendations": recommendations,
    }


async def procurement_node(state: AgentGraphState) -> Dict[str, Any]:
    client = state["client"]
    route = list(state.get("route", [])) + ["PROCUREMENT_AGENT"]
    warnings = list(state.get("warnings", []))
    findings = dict(state.get("findings", {}))
    approval_ids = list(state.get("approval_ids", []))
    recommendations = list(state.get("recommendations", []))

    try:
        # Determine items needing replenishment from either order shortages or low-stock alerts
        targets: Dict[str, Dict[str, Any]] = {}
        for s in state.get("shortages", []):
            pid = str(s["productId"])
            targets[pid] = {
                "productId": pid,
                "sku": s["sku"],
                "name": s["name"],
                "qty": max(10, s["shortfall"] + 10),
                "reason": f"Order shortfall of {s['shortfall']} units (requested {s['requestedQty']}, available {s['availableQty']})",
            }

        if not targets:
            low_stock = await client.call_tool(
                "/tools/inventory/low-stock", "PROCUREMENT_AGENT", {}
            )
            for ls in (low_stock or [])[:5]:
                pid = str(ls["productId"])
                rec_qty = max(10, int(ls.get("recommendedReorderQty", 0) or 10))
                targets[pid] = {
                    "productId": pid,
                    "sku": ls["sku"],
                    "name": ls["name"],
                    "qty": rec_qty,
                    "reason": f"Available stock ({ls['availableQty']}) is below threshold",
                }

        supplier_groups: Dict[str, Dict[str, Any]] = {}
        comparisons: List[Dict[str, Any]] = []

        for pid, t in targets.items():
            cmp_res = await client.call_tool(
                "/tools/suppliers/compare",
                "PROCUREMENT_AGENT",
                {"productId": pid, "quantity": t["qty"]},
            )
            suppliers = (cmp_res or {}).get("suppliers", [])
            if not suppliers:
                warnings.append(f"No active supplier catalog mapping found for {t['sku']}.")
                continue

            best = suppliers[0]
            comparisons.append({"sku": t["sku"], "topSupplier": best, "alternatives": suppliers[1:3]})
            sup_id = best["supplierId"]
            if sup_id not in supplier_groups:
                supplier_groups[sup_id] = {
                    "supplierId": sup_id,
                    "companyName": best["companyName"],
                    "reliabilityScore": best["reliabilityScore"],
                    "leadTimeDays": best["leadTimeDays"],
                    "items": [],
                    "factors": [],
                }
            order_qty = max(t["qty"], int(best.get("moq", 1)))
            supplier_groups[sup_id]["items"].append(
                {"productId": pid, "quantity": order_qty, "unitCost": best["unitCost"]}
            )
            supplier_groups[sup_id]["factors"].append(
                f"{t['sku']}: {t['reason']}; selected {best['companyName']} (score {best['totalScore']}, cost {best['unitCost']}, lead {best['leadTimeDays']}d, reliability {best['reliabilityScore']}%)"
            )

        proposed_pos = []
        for sup_id, grp in supplier_groups.items():
            po_res = await client.call_tool(
                "/tools/procurement/propose-po",
                "PROCUREMENT_AGENT",
                {
                    "supplierId": sup_id,
                    "items": grp["items"],
                    "reason": f"Replenishment PO for {len(grp['items'])} item(s) via {grp['companyName']}",
                    "reasoningFactors": grp["factors"],
                },
            )
            if po_res and po_res.get("approval"):
                approval_id = str(po_res["approval"]["_id"])
                approval_ids.append(approval_id)
                proposed_pos.append(
                    {
                        "poNumber": po_res["purchaseOrder"]["poNumber"],
                        "supplier": grp["companyName"],
                        "totalAmount": po_res["purchaseOrder"]["totalAmount"],
                        "approvalId": approval_id,
                    }
                )
                recommendations.append(
                    {
                        "type": "PURCHASE_ORDER_DRAFT",
                        "poNumber": po_res["purchaseOrder"]["poNumber"],
                        "supplier": grp["companyName"],
                        "totalAmount": po_res["purchaseOrder"]["totalAmount"],
                        "approvalId": approval_id,
                    }
                )

        findings["procurement"] = {
            "supplierComparisons": comparisons,
            "proposedPurchaseOrders": proposed_pos,
        }
    except ToolCallError as exc:
        warnings.append(f"Procurement tool error ({exc.code}): {exc}")

    return {
        "route": route,
        "warnings": warnings,
        "findings": findings,
        "approval_ids": approval_ids,
        "recommendations": recommendations,
    }


async def finance_node(state: AgentGraphState) -> Dict[str, Any]:
    client = state["client"]
    req = state["request"]
    route = list(state.get("route", [])) + ["FINANCE_AGENT"]
    warnings = list(state.get("warnings", []))
    findings = dict(state.get("findings", {}))
    approval_ids = list(state.get("approval_ids", []))

    try:
        overdue = await client.call_tool("/tools/finance/overdue-invoices", "FINANCE_AGENT", {})
        receivables = await client.call_tool("/tools/finance/receivables-summary", "FINANCE_AGENT", {})

        proposed_reminders = []
        if any(w in req.message.lower() for w in ["reminder", "follow up", "follow-up", "notify"]):
            for inv in (overdue or [])[:3]:
                rem = await client.call_tool(
                    "/tools/finance/propose-reminder",
                    "FINANCE_AGENT",
                    {"invoiceId": str(inv["_id"])},
                )
                if rem and rem.get("approval"):
                    approval_ids.append(str(rem["approval"]["_id"]))
                    proposed_reminders.append(rem["approval"]["_id"])

        findings["finance"] = {
            "overdueCount": len(overdue or []),
            "overdueInvoices": [
                {
                    "invoiceNumber": inv.get("invoiceNumber"),
                    "customer": (inv.get("customerId") or {}).get("companyName"),
                    "balanceDue": inv.get("balanceDue"),
                    "dueDate": inv.get("dueDate"),
                }
                for inv in (overdue or [])[:10]
            ],
            "receivablesSummary": receivables,
            "proposedReminderApprovals": proposed_reminders,
        }
    except ToolCallError as exc:
        warnings.append(f"Finance tool error ({exc.code}): {exc}")

    return {
        "route": route,
        "warnings": warnings,
        "findings": findings,
        "approval_ids": approval_ids,
    }


async def business_analytics_node(state: AgentGraphState) -> Dict[str, Any]:
    client = state["client"]
    req = state["request"]
    route = list(state.get("route", [])) + ["BUSINESS_ANALYTICS_AGENT"]
    warnings = list(state.get("warnings", []))
    findings = dict(state.get("findings", {}))

    try:
        summary = await client.call_tool("/tools/analytics/sales-summary", "BUSINESS_ANALYTICS_AGENT", {})
        top_customers = await client.call_tool(
            "/tools/analytics/top-customers", "BUSINESS_ANALYTICS_AGENT", {"limit": 5}
        )
        sup_perf = await client.call_tool(
            "/tools/analytics/supplier-performance", "BUSINESS_ANALYTICS_AGENT", {}
        )

        forecast_data = None
        if any(w in req.message.lower() for w in ["forecast", "next week", "demand", "predict"]):
            top_products = (summary or {}).get("topSellingProducts", [])
            if top_products:
                target_pid = str(top_products[0]["_id"])
                series = await client.call_tool(
                    "/tools/analytics/sales-series",
                    "BUSINESS_ANALYTICS_AGENT",
                    {"productId": target_pid, "days": 90},
                )
                pts = [HistoricalSalePoint(**pt) for pt in (series or [])]
                forecast_data = compute_demand_forecast(target_pid, 14, pts).model_dump()

        findings["business_analytics"] = {
            "kpis": (summary or {}).get("kpis"),
            "topSellingProducts": (summary or {}).get("topSellingProducts"),
            "topCustomers": top_customers,
            "supplierPerformance": sup_perf,
            "demandForecast": forecast_data,
        }
    except ToolCallError as exc:
        warnings.append(f"Analytics tool error ({exc.code}): {exc}")

    return {"route": route, "warnings": warnings, "findings": findings}


async def fulfilment_node(state: AgentGraphState) -> Dict[str, Any]:
    client = state["client"]
    route = list(state.get("route", [])) + ["FULFILMENT_AGENT"]
    warnings = list(state.get("warnings", []))
    findings = dict(state.get("findings", {}))

    try:
        ready_orders = await client.call_tool(
            "/tools/fulfilment/ready-orders", "FULFILMENT_AGENT", {}
        )
        delayed = await client.call_tool(
            "/tools/fulfilment/delayed-shipments", "FULFILMENT_AGENT", {}
        )
        findings["fulfilment"] = {
            "readyOrdersCount": len(ready_orders or []),
            "readyOrders": [
                {"orderNumber": o.get("orderNumber"), "status": o.get("status")}
                for o in (ready_orders or [])[:10]
            ],
            "delayedShipmentsCount": len(delayed or []),
            "delayedShipments": delayed or [],
        }
    except ToolCallError as exc:
        warnings.append(f"Fulfilment tool error ({exc.code}): {exc}")

    return {"route": route, "warnings": warnings, "findings": findings}


def _build_deterministic_reply(state: AgentGraphState) -> str:
    findings = state.get("findings", {})
    warnings = state.get("warnings", [])
    approvals = state.get("approval_ids", [])
    parts: List[str] = []

    if "order_intelligence" in findings:
        oi = findings["order_intelligence"]
        matched = oi.get("matchedItems", [])
        if matched:
            lines = ", ".join(
                f"{m['requestedQty']}x {m['name']} ({m['sku']}, avail: {m['availableQty']})"
                for m in matched
            )
            parts.append(f"Order Intelligence matched: {lines}.")
        if oi.get("draftOrder"):
            parts.append(
                f"Prepared Order Draft {oi['draftOrder']['orderNumber']} (total {oi['draftOrder']['totalAmount']})."
            )

    if "inventory_intelligence" in findings:
        ii = findings["inventory_intelligence"]
        parts.append(
            f"Inventory Intelligence found {ii.get('lowStockCount', 0)} low-stock SKU(s) and {len(ii.get('anomaliesDetected', []))} movement anomaly(ies)."
        )

    if "procurement" in findings:
        pos = findings["procurement"].get("proposedPurchaseOrders", [])
        if pos:
            po_desc = "; ".join(
                f"{p['poNumber']} with {p['supplier']} (total {p['totalAmount']})"
                for p in pos
            )
            parts.append(f"Procurement Agent prepared Purchase Order draft(s) awaiting approval: {po_desc}.")

    if "finance" in findings:
        fin = findings["finance"]
        rec = fin.get("receivablesSummary") or {}
        parts.append(
            f"Finance Agent found {fin.get('overdueCount', 0)} overdue invoice(s) totaling {rec.get('overdueTotal', 0)} out of {rec.get('totalOutstanding', 0)} open receivables."
        )

    if "business_analytics" in findings:
        ba = findings["business_analytics"]
        kpis = ba.get("kpis") or {}
        parts.append(
            f"Business Analytics (live DB records): Revenue {kpis.get('totalRevenue', 0)}, Orders {kpis.get('totalOrders', 0)}, Inventory Valuation {kpis.get('inventoryValuation', 0)}, Overdue Invoices {kpis.get('overdueInvoicesCount', 0)}."
        )
        if ba.get("demandForecast"):
            fc = ba["demandForecast"]
            parts.append(
                f"Statistical Demand Forecast (estimate, not guaranteed): {fc['forecast_total_units']} units over next {fc['horizon_days']} days (CI: {fc['lower_bound_units']}–{fc['upper_bound_units']})."
            )

    if "fulfilment" in findings:
        ful = findings["fulfilment"]
        parts.append(
            f"Fulfilment Agent found {ful.get('readyOrdersCount', 0)} order(s) ready/in-progress and {ful.get('delayedShipmentsCount', 0)} delayed/failed shipment(s)."
        )

    if approvals:
        parts.append(f"{len(approvals)} action(s) require human review in the Approval Centre before execution.")

    if warnings and not parts:
        parts.append("Request blocked or could not complete due to policy/tool warnings.")

    return " ".join(parts) if parts else "Completed analysis with no actionable findings."


async def synthesizer_node(state: AgentGraphState) -> Dict[str, Any]:
    settings = state["settings"]
    req = state["request"]
    findings = state.get("findings", {})
    warnings = list(state.get("warnings", []))

    llm_reply, usage, llm_warning = await generate_grounded_summary(
        settings=settings,
        user_message=req.message,
        grounded_findings={"findings": findings, "warnings": warnings, "approvalIds": state.get("approval_ids", [])},
    )
    if llm_warning:
        warnings.append(llm_warning)

    reply = llm_reply or _build_deterministic_reply(state)
    mode_used = "llm_grounded_graph" if llm_reply else "deterministic_graph"
    return {
        "reply": reply,
        "token_usage": usage,
        "warnings": warnings,
        "mode_used": mode_used,
    }


def _route_from_supervisor(state: AgentGraphState) -> str:
    return state.get("next_node", "synthesizer")


def build_agent_graph():
    graph = StateGraph(AgentGraphState)
    graph.add_node("supervisor", supervisor_node)
    graph.add_node("order_intelligence", order_intelligence_node)
    graph.add_node("inventory_intelligence", inventory_intelligence_node)
    graph.add_node("procurement", procurement_node)
    graph.add_node("finance", finance_node)
    graph.add_node("business_analytics", business_analytics_node)
    graph.add_node("fulfilment", fulfilment_node)
    graph.add_node("synthesizer", synthesizer_node)

    graph.set_entry_point("supervisor")
    graph.add_conditional_edges(
        "supervisor",
        _route_from_supervisor,
        {
            "order_intelligence": "order_intelligence",
            "inventory_intelligence": "inventory_intelligence",
            "procurement": "procurement",
            "finance": "finance",
            "business_analytics": "business_analytics",
            "fulfilment": "fulfilment",
            "synthesizer": "synthesizer",
        },
    )

    for specialist in [
        "order_intelligence",
        "inventory_intelligence",
        "procurement",
        "finance",
        "business_analytics",
        "fulfilment",
    ]:
        graph.add_edge(specialist, "supervisor")

    graph.add_edge("synthesizer", END)
    return graph.compile()


compiled_agent_graph = build_agent_graph()


async def run_agent_workflow(
    req: AgentExecuteRequest,
    settings: Settings,
    transport=None,
) -> AgentExecuteResponse:
    client = BackendToolClient(
        settings=settings,
        organization_id=req.organization_id,
        user_id=req.user_id,
        role=req.role,
        execution_id=req.execution_id,
        transport=transport,
    )

    initial_state: AgentGraphState = {
        "request": req,
        "settings": settings,
        "client": client,
        "steps": 0,
        "route": [],
        "pending_agents": [],
        "warnings": [],
        "approval_ids": [],
        "recommendations": [],
        "findings": {},
        "shortages": [],
    }

    final_state = await compiled_agent_graph.ainvoke(initial_state)
    route = final_state.get("route", ["SUPERVISOR_AGENT"])
    primary_agent = next((r for r in route if r != "SUPERVISOR_AGENT"), "SUPERVISOR_AGENT")

    return AgentExecuteResponse(
        execution_id=req.execution_id,
        primary_agent=primary_agent,
        route=route,
        reply=final_state.get("reply", ""),
        approval_ids=final_state.get("approval_ids", []),
        recommendations=final_state.get("recommendations", []),
        warnings=final_state.get("warnings", []),
        token_usage=final_state.get(
            "token_usage", {"promptTokens": 0, "completionTokens": 0, "totalTokens": 0}
        ),
        mode_used=final_state.get("mode_used", "deterministic_graph"),
        data=final_state.get("findings", {}),
    )
