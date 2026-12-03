import { api } from './client.js';

/** Files need the auth header, so they are fetched as a blob and opened via an object URL. */
export async function openFile(url) {
  const res = await api.get(url, { responseType: 'blob' });
  const objectUrl = URL.createObjectURL(res.data);
  window.open(objectUrl, '_blank', 'noopener');
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

/** Returns a fresh idempotency key (crypto.randomUUID with a fallback). */
export const newIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
