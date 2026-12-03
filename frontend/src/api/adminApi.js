import { api, unwrap } from './client.js';
import { openFile } from './files.js';

export const adminApi = {
  listUsers: (params) => api.get('/users', { params }).then((res) => res.data),
  getUser: (id) => unwrap(api.get(`/users/${id}`)),
  createStaff: (body) => unwrap(api.post('/users', body)),
  setUserStatus: (id, status) => unwrap(api.patch(`/users/${id}/status`, { status })),
  decideKyc: (id, body) => unwrap(api.patch(`/users/${id}/kyc`, body)),
  openKycDocument: (userId, docId) => openFile(`/users/${userId}/kyc/documents/${docId}/file`),

  listProducts: () => unwrap(api.get('/products', { params: { includeInactive: 'true' } })),
  setProductStatus: (code, isActive) => unwrap(api.patch(`/products/${code}/status`, { isActive })),
};
