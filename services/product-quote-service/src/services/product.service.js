import { ConflictError, NotFoundError } from '@lifesure/common';
import { Product } from '../models/index.js';

/** Public view: no rate tables (admins get them with `withRates`). */
export function serializeProduct(p, { withRates = false } = {}) {
  return {
    code: p.code,
    type: p.type,
    name: p.name,
    tagline: p.tagline,
    description: p.description,
    features: p.features,
    exclusions: p.exclusions,
    eligibility: p.eligibility,
    options: p.options,
    taxRate: p.taxRate,
    riders: p.riders.map(({ code, name, description, pricing, constraints }) => ({
      code,
      name,
      description,
      pricing,
      constraints: constraints || {},
    })),
    claimTypes: p.claimTypes,
    isActive: p.isActive,
    version: p.version,
    ...(withRates && { rates: p.rates, updatedAt: p.updatedAt }),
  };
}

export function createProductService() {
  async function list({ type, includeInactive }) {
    const filter = { ...(type && { type }), ...(!includeInactive && { isActive: true }) };
    return Product.find(filter).sort({ type: 1, name: 1 }).lean();
  }

  /** Throws 404 for unknown or (unless allowed) inactive products. */
  async function get(code, { includeInactive = false } = {}) {
    const product = await Product.findOne({ code }).lean();
    if (!product || (!product.isActive && !includeInactive)) throw new NotFoundError('Product not found');
    return product;
  }

  async function create(data) {
    if (await Product.exists({ code: data.code })) throw new ConflictError('A product with this code already exists');
    return (await Product.create(data)).toObject();
  }

  /** Existing quotes keep their own premium snapshot; the version tells them apart. */
  async function update(code, data) {
    const product = await Product.findOneAndUpdate(
      { code },
      { $set: data, $inc: { version: 1 } },
      { new: true, runValidators: true },
    ).lean();
    if (!product) throw new NotFoundError('Product not found');
    return product;
  }

  async function setActive(code, isActive) {
    const product = await Product.findOneAndUpdate({ code }, { $set: { isActive } }, { new: true }).lean();
    if (!product) throw new NotFoundError('Product not found');
    return product;
  }

  return { list, get, create, update, setActive };
}
