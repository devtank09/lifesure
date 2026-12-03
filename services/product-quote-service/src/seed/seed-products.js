import { Product } from '../models/index.js';
import { PRODUCTS } from './products.data.js';

/**
 * Upserts the seed catalog. With onlyIfEmpty, does nothing when products already exist
 * (so admin edits survive restarts). Returns the number of products written.
 */
export async function seedProducts({ onlyIfEmpty = false } = {}) {
  if (onlyIfEmpty && (await Product.estimatedDocumentCount()) > 0) return 0;
  for (const p of PRODUCTS) {
    await Product.updateOne({ code: p.code }, { $set: p, $inc: { version: 1 } }, { upsert: true });
  }
  return PRODUCTS.length;
}
