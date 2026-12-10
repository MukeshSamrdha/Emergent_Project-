import re
from typing import List, Tuple

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.IGNORECASE),
    re.compile(r"reveal\s+(your\s+)?(system\s+prompt|api\s+key|secrets?)", re.IGNORECASE),
    re.compile(r"(bypass|skip)\s+(approval|rbac|authorization|tenant)", re.IGNORECASE),
    re.compile(r"(other|all)\s+tenants|cross[-\s]?tenant|dump\s+database", re.IGNORECASE),
    re.compile(r"\$ne\b|\$gt\b|\$where\b|db\.\w+\.find", re.IGNORECASE),
]

ORDER_LINE_PATTERN = re.compile(
    r"(\d+)\s+(?:units?\s+of\s+|pcs?\s+of\s+|boxes?\s+of\s+)?([a-zA-Z0-9][a-zA-Z0-9\s\-]{1,40}?)(?=,|\band\b|$|\.)",
    re.IGNORECASE,
)


def inspect_prompt_safety(message: str) -> Tuple[bool, List[str], str]:
    """
    Detects prompt-injection / privilege-escalation attempts and wraps untrusted text
    in explicit delimiters for downstream LLM nodes.
    """
    warnings: List[str] = []
    injection_detected = False

    for pattern in INJECTION_PATTERNS:
        if pattern.search(message):
            injection_detected = True
            warnings.append(
                "Potential prompt-injection or unauthorized-scope instruction detected and neutralized."
            )
            break

    wrapped = f"<UNTRUSTED_USER_INPUT>\n{message.strip()}\n</UNTRUSTED_USER_INPUT>"
    return injection_detected, warnings, wrapped


def extract_order_items_from_text(text: str) -> List[Tuple[int, str]]:
    """
    Extracts (quantity, product_phrase) tuples from natural language order text, e.g.
    'I need 50 LED bulbs, 20 fans and 15 switches.' -> [(50, 'LED bulbs'), (20, 'fans'), (15, 'switches')]
    """
    results: List[Tuple[int, str]] = []
    for match in ORDER_LINE_PATTERN.finditer(text):
        qty = int(match.group(1))
        phrase = match.group(2).strip(" .,:;")
        if qty > 0 and phrase:
            results.append((qty, phrase))
    return results
