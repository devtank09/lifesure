import { api, unwrap } from './client.js';
import { openFile } from './files.js';

export const claimsApi = {
  types: (policyId) => unwrap(api.get('/claims/types', { params: { policyId } })),
  create: (body) => unwrap(api.post('/claims', body)),
  listMine: (params) => api.get('/claims/me', { params }).then((res) => res.data),
  get: (id) => unwrap(api.get(`/claims/${id}`)),
  uploadDocument: (id, docType, file) => {
    const form = new FormData();
    form.append('docType', docType);
    form.append('file', file);
    return unwrap(api.post(`/claims/${id}/documents`, form));
  },
  openDocument: (id, docId) => openFile(`/claims/${id}/documents/${docId}/file`),
  respond: (id, note) => unwrap(api.post(`/claims/${id}/respond`, { note })),
  withdraw: (id) => unwrap(api.post(`/claims/${id}/withdraw`)),
  // staff
  list: (params) => api.get('/claims', { params }).then((res) => res.data),
  assign: (id, officerId) => unwrap(api.post(`/claims/${id}/assign`, { officerId })),
  setStatus: (id, body) => unwrap(api.post(`/claims/${id}/status`, body)),
};
