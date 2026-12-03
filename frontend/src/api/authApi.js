import { api, unwrap } from './client.js';

export const authApi = {
  register: (body) => unwrap(api.post('/auth/register', body)),
  login: (body) => unwrap(api.post('/auth/login', body)),
  logout: () => api.post('/auth/logout'),
};
