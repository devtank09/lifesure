import { api, unwrap } from './client.js';

export const notificationsApi = {
  listMine: (params) => api.get('/notifications/me', { params }).then((res) => res.data),
  unreadCount: () => unwrap(api.get('/notifications/me/unread-count')),
  markRead: (id) => unwrap(api.patch(`/notifications/${id}/read`)),
  markAllRead: () => api.patch('/notifications/me/read-all'),
  // admin
  list: (params) => api.get('/notifications', { params }).then((res) => res.data),
};
