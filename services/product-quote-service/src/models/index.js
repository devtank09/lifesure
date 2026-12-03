// Mongoose models (docs/DATA_MODEL.md §2)
import mongoose from 'mongoose';

const { Schema } = mongoose;

const riderSchema = new Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    description: String,
    // { method: FLAT | PER_MEMBER | PERCENT_OF_BASE | PERCENT_OF_OD | PER_1000_SI | FLAT_BY_VEHICLE, value, cap? }
    pricing: { type: Schema.Types.Mixed, required: true },
    constraints: { type: Schema.Types.Mixed, default: {} },
  },
  { _id: false },
);

const productSchema = new Schema(
  {
    code: { type: String, required: true, unique: true },
    type: { type: String, required: true, enum: ['HEALTH', 'PERSONAL_ACCIDENT', 'TERM_LIFE', 'MOTOR'], index: true },
    name: { type: String, required: true },
    tagline: String,
    description: String,
    features: [String],
    exclusions: [String],
    eligibility: { type: Schema.Types.Mixed, default: {} },
    options: { type: Schema.Types.Mixed, default: {} },
    rates: { type: Schema.Types.Mixed, required: true },
    taxRate: { type: Number, required: true, min: 0, max: 0.5 },
    riders: [riderSchema],
    claimTypes: [String],
    isActive: { type: Boolean, default: true },
    version: { type: Number, default: 1 },
  },
  { timestamps: true, strict: true, minimize: false },
);

const quoteSchema = new Schema(
  {
    quoteNumber: { type: String, required: true, unique: true },
    userId: { type: String, required: true, index: true },
    productCode: { type: String, required: true },
    productName: { type: String, required: true },
    productVersion: { type: Number, required: true },
    type: { type: String, required: true },
    input: { type: Schema.Types.Mixed, required: true },
    selectedRiders: [String],
    paymentFrequency: { type: String, required: true },
    sumInsured: { type: Number, required: true },
    policyTermYears: { type: Number, required: true },
    premium: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['ACTIVE', 'EXPIRED', 'CONVERTED'], default: 'ACTIVE', index: true },
    validUntil: { type: Date, required: true },
  },
  { timestamps: true, minimize: false },
);
quoteSchema.index({ userId: 1, createdAt: -1 });

const counterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });

const processedEventSchema = new Schema(
  { _id: String, eventType: String, processedAt: { type: Date, default: Date.now } },
  { versionKey: false },
);

export const Product = mongoose.model('Product', productSchema);
export const Quote = mongoose.model('Quote', quoteSchema);
export const Counter = mongoose.model('Counter', counterSchema);
export const ProcessedEvent = mongoose.model('ProcessedEvent', processedEventSchema, 'processed_events');

/** Next human-readable number, e.g. Q-2026-000123 (docs/DATA_MODEL.md "Conventions"). */
export async function nextNumber(prefix, date = new Date()) {
  const year = date.getUTCFullYear();
  const counter = await Counter.findOneAndUpdate(
    { _id: `${prefix}-${year}` },
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  );
  return `${prefix}-${year}-${String(counter.seq).padStart(6, '0')}`;
}
