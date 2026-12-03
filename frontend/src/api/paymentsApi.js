import { api, unwrap } from './client.js';
import { newIdempotencyKey, openFile } from './files.js';

export const paymentsApi = {
  /** body = { purpose, applicationId? , policyId? } → { payment, checkoutPath } */
  create: (body, idempotencyKey = newIdempotencyKey()) =>
    unwrap(api.post('/payments', body, { headers: { 'Idempotency-Key': idempotencyKey } })),
  get: (id) => unwrap(api.get(`/payments/${id}`)),
  confirm: (id, body) => unwrap(api.post(`/payments/${id}/confirm`, body)),
  listMine: (params) => api.get('/payments/me', { params }).then((res) => res.data),
  openReceipt: (id) => openFile(`/payments/${id}/receipt`),
  // admin
  list: (params) => api.get('/payments', { params }).then((res) => res.data),
  refund: (id, body) => unwrap(api.post(`/payments/${id}/refund`, body)),
};
