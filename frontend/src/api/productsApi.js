import { api, unwrap } from './client.js';

export const productsApi = {
  list: (type) => unwrap(api.get('/products', { params: type ? { type } : {} })),
  get: (code) => unwrap(api.get(`/products/${code}`)),
};

export const quotesApi = {
  /** Public: price without saving. body = { productCode, input, riders, paymentFrequency } */
  calculate: (body, opts) => unwrap(api.post('/quotes/calculate', body, opts)),
  save: (body) => unwrap(api.post('/quotes', body)),
  listMine: (params) => api.get('/quotes/me', { params }).then((res) => res.data),
  get: (id) => unwrap(api.get(`/quotes/${id}`)),
};
