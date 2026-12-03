import { api, unwrap } from './client.js';
import { openFile } from './files.js';

const list = (url, params) => api.get(url, { params }).then((res) => res.data);

export const applicationsApi = {
  create: (quoteId) => unwrap(api.post('/applications', { quoteId })),
  listMine: (params) => list('/applications/me', params),
  get: (id) => unwrap(api.get(`/applications/${id}`)),
  update: (id, body) => unwrap(api.patch(`/applications/${id}`, body)),
  submit: (id) => unwrap(api.post(`/applications/${id}/submit`)),
  cancel: (id) => unwrap(api.post(`/applications/${id}/cancel`)),
  // admin
  list: (params) => list('/applications', params),
  decide: (id, body) => unwrap(api.post(`/applications/${id}/decision`, body)),
};

export const policiesApi = {
  listMine: (params) => list('/policies/me', params),
  get: (id) => unwrap(api.get(`/policies/${id}`)),
  openDocument: (id) => openFile(`/policies/${id}/document`),
  renewalQuote: (id) => unwrap(api.get(`/policies/${id}/renewal-quote`)),
  cancel: (id, reason) => unwrap(api.post(`/policies/${id}/cancel`, { reason })),
  updateNominees: (id, nominees) => unwrap(api.put(`/policies/${id}/nominees`, { nominees })),
  // staff
  list: (params) => list('/policies', params),
};
