import { NotFoundError } from '@lifesure/common';
import { isStaff } from '@lifesure/auth';
import { Quote, nextNumber } from '../models/index.js';
import { calculateQuote } from '../calculators/index.js';

const DAY = 24 * 60 * 60 * 1000;

/** ACTIVE quotes past validUntil are reported (and lazily stored) as EXPIRED. */
const effectiveStatus = (q, now = new Date()) =>
  q.status === 'ACTIVE' && new Date(q.validUntil) < now ? 'EXPIRED' : q.status;

export function serializeQuote(q) {
  return {
    id: String(q._id),
    quoteNumber: q.quoteNumber,
    userId: q.userId,
    productCode: q.productCode,
    productName: q.productName,
    productVersion: q.productVersion,
    type: q.type,
    input: q.input,
    selectedRiders: q.selectedRiders,
    paymentFrequency: q.paymentFrequency,
    sumInsured: q.sumInsured,
    policyTermYears: q.policyTermYears,
    premium: q.premium,
    status: effectiveStatus(q),
    validUntil: q.validUntil,
    createdAt: q.createdAt,
  };
}

export function createQuoteService({ productService, config }) {
  /** Prices without saving (public). */
  async function calculate({ productCode, input, riders, paymentFrequency }) {
    const product = await productService.get(productCode);
    const result = calculateQuote({ product, input, riders, paymentFrequency });
    return {
      productCode: product.code,
      productName: product.name,
      productVersion: product.version,
      type: product.type,
      ...result,
    };
  }

  async function create(userId, request) {
    const priced = await calculate(request);
    const quote = await Quote.create({
      ...priced,
      quoteNumber: await nextNumber('Q'),
      userId,
      validUntil: new Date(Date.now() + config.QUOTE_VALIDITY_DAYS * DAY),
    });
    return serializeQuote(quote.toObject());
  }

  async function listMine(userId, { status, page, limit }) {
    await expireStale({ userId });
    const filter = { userId, ...(status && { status }) };
    const [rows, total] = await Promise.all([
      Quote.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Quote.countDocuments(filter),
    ]);
    return { data: rows.map(serializeQuote), meta: { page, limit, total } };
  }

  /** Owner or staff only. Other users get 404 (no information leak). */
  async function getForUser(id, user) {
    const quote = await Quote.findById(id).lean();
    if (!quote || (quote.userId !== user.id && !isStaff(user))) throw new NotFoundError('Quote not found');
    return serializeQuote(quote);
  }

  /** Internal view for the Policy Service: includes `isValid`. */
  async function getInternal(id) {
    const quote = await Quote.findById(id).lean();
    if (!quote) throw new NotFoundError('Quote not found');
    const q = serializeQuote(quote);
    return { ...q, isValid: q.status === 'ACTIVE' };
  }

  /** Consumer of application.submitted (docs/EVENTS.md §6). */
  async function markConverted(quoteId) {
    if (!/^[a-f0-9]{24}$/.test(String(quoteId))) return;
    await Quote.updateOne({ _id: quoteId, status: { $ne: 'CONVERTED' } }, { $set: { status: 'CONVERTED' } });
  }

  async function expireStale(filter = {}) {
    await Quote.updateMany(
      { ...filter, status: 'ACTIVE', validUntil: { $lt: new Date() } },
      { $set: { status: 'EXPIRED' } },
    );
  }

  return { calculate, create, listMine, getForUser, getInternal, markConverted };
}
