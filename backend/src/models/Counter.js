import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema({
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
  entity: { type: String, enum: ['ORDER', 'PO', 'INVOICE', 'SHIPMENT'], required: true },
  year: { type: Number, required: true },
  seq: { type: Number, default: 0 },
});

counterSchema.index({ organizationId: 1, entity: 1, year: 1 }, { unique: true });

export const Counter = mongoose.model('Counter', counterSchema);

const PREFIX_MAP = {
  ORDER: 'ORD',
  PO: 'PO',
  INVOICE: 'INV',
  SHIPMENT: 'SHP',
};

/**
 * Generates an atomic organization-scoped sequential document number (e.g. INV-2026-00001).
 */
export async function getNextSequenceNumber(organizationId, entity, session = null) {
  const year = new Date().getUTCFullYear();
  const counter = await Counter.findOneAndUpdate(
    { organizationId, entity, year },
    { $inc: { seq: 1 } },
    { upsert: true, new: true, session },
  );
  const prefix = PREFIX_MAP[entity] || entity;
  return `${prefix}-${year}-${String(counter.seq).padStart(5, '0')}`;
}
