import { Customer } from '../models/Customer.js';
import { AppError } from '../utils/AppError.js';
import { assertObjectId, parsePagination, buildPaginationMeta } from '../utils/dbHelpers.js';
import { recordAudit } from './auditService.js';

export async function listCustomers(organizationId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { organizationId };
  if (query.status) filter.status = query.status;
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { companyName: regex }, { email: regex }];
  }

  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Customer.countDocuments(filter),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, total) };
}

export async function createCustomer(organizationId, payload, auth) {
  const customer = await Customer.create({
    organizationId,
    ...payload,
  });

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'CUSTOMER_CREATED',
    entityType: 'Customer',
    entityId: customer._id,
    afterState: { companyName: customer.companyName },
  });

  return customer.toObject();
}

export async function getCustomerById(organizationId, customerId) {
  const id = assertObjectId(customerId, 'customerId');
  const customer = await Customer.findOne({ _id: id, organizationId }).lean();
  if (!customer) throw new AppError('Customer not found', { statusCode: 404, code: 'NOT_FOUND' });
  return customer;
}

export async function updateCustomer(organizationId, customerId, payload, auth) {
  const id = assertObjectId(customerId, 'customerId');
  const updated = await Customer.findOneAndUpdate(
    { _id: id, organizationId },
    { $set: payload },
    { new: true, runValidators: true },
  ).lean();
  if (!updated) throw new AppError('Customer not found', { statusCode: 404, code: 'NOT_FOUND' });

  await recordAudit({
    organizationId,
    actorUserId: auth.userId,
    actorRole: auth.role,
    action: 'CUSTOMER_UPDATED',
    entityType: 'Customer',
    entityId: id,
  });

  return updated;
}
