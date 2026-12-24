import { useQueryClient } from '@tanstack/react-query';
import api from '../services/api';

export const useNotificationActions = () => {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  return {
    setRead: (item, read = true) => (item.read === read ? undefined : api.patch(`/api/notifications/${item.id}/read`, { read }).then(refresh, refresh)),
    markAllRead: () => api.patch('/api/notifications/read-all').then(refresh, refresh),
    remove: (item) => api.delete(`/api/notifications/${item.id}`).then(refresh, refresh),
  };
};
