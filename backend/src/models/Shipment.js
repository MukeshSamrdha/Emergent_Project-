import mongoose from 'mongoose';

export const SHIPMENT_STATUSES = [
  'PENDING_DISPATCH',
  'DISPATCHED',
  'IN_TRANSIT',
  'DELIVERED',
  'FAILED_DELIVERY',
  'RETURNED',
];

const shipmentItemSchema = new mongoose.Schema(
  {
    orderItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'OrderItem', required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const shipmentSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
      index: true,
    },
    shipmentNumber: { type: String, required: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    warehouseCode: { type: String, default: 'MAIN' },
    carrierName: { type: String, default: 'StockPilot Fleet', trim: true },
    driverName: { type: String, default: '', trim: true },
    driverPhone: { type: String, default: '', trim: true },
    vehicleNumber: { type: String, default: '', trim: true },
    trackingNumber: { type: String, default: '', trim: true },
    status: { type: String, enum: SHIPMENT_STATUSES, default: 'PENDING_DISPATCH' },
    items: { type: [shipmentItemSchema], required: true },
    dispatchedAt: { type: Date, default: null },
    estimatedDeliveryAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    failureReason: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

shipmentSchema.index({ organizationId: 1, shipmentNumber: 1 }, { unique: true });
shipmentSchema.index({ organizationId: 1, orderId: 1 });
shipmentSchema.index({ organizationId: 1, status: 1 });

export const Shipment = mongoose.model('Shipment', shipmentSchema);
