import { api, unwrap } from './client.js';

export const usersApi = {
  getMe: () => unwrap(api.get('/users/me')),
  updateMe: (body) => unwrap(api.patch('/users/me', body)),

  listFamily: () => unwrap(api.get('/users/me/family-members')),
  addFamilyMember: (body) => unwrap(api.post('/users/me/family-members', body)),
  updateFamilyMember: (id, body) => unwrap(api.patch(`/users/me/family-members/${id}`, body)),
  removeFamilyMember: (id) => api.delete(`/users/me/family-members/${id}`),

  getKyc: () => unwrap(api.get('/users/me/kyc')),
  uploadKycDocument: (docType, file) => {
    const form = new FormData();
    form.append('docType', docType);
    form.append('file', file);
    return unwrap(api.post('/users/me/kyc/documents', form));
  },
  /** Files need the auth header, so they are fetched as a blob and opened via an object URL. */
  openKycDocument: async (docId) => {
    const res = await api.get(`/users/me/kyc/documents/${docId}/file`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
};
