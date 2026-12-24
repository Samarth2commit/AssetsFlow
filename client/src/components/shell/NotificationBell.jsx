import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import api, { getAccessToken } from '../../services/api';
import { timeAgo } from '../../services/format';
import { useAuth } from '../../contexts/AuthContext';
import { useNotificationActions } from '../../hooks/useNotificationActions';
import { useDismiss } from '../../hooks/useDismiss';
import { EmptyState } from '../ui/EmptyState';

const KEY = ['notifications', 'recent'];

const fetchRecent = async () => {
  const [recent, unread] = await Promise.all([
    api.get('/api/notifications', { params: { limit: 6 } }),
    api.get('/api/notifications', { params: { read: false, limit: 1 } }),
  ]);
  return { items: recent.data.data ?? [], unread: (unread.data.pagination ?? unread.data.meta)?.total ?? 0 };
};

/** Lives in the shell, so there is one live connection for the whole visit. */
export const NotificationBell = ({ onOpenLink }) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const ref = useDismiss(isOpen, () => setIsOpen(false));
  const { data } = useQuery({ queryKey: KEY, queryFn: fetchRecent });
  const { items = [], unread = 0 } = data ?? {};

  useEffect(() => {
    if (!user?.uuid) return undefined;
    const socket = io(import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL || undefined, {
      withCredentials: true,
      // Read on every (re)connect, so a refreshed token is picked up
      auth: (send) => send({ token: getAccessToken() }),
    });
    // Socket.IO does not retry after a refusal. The token may just have expired, so try again shortly.
    let retry;
    socket.on('connect_error', () => {
      if (!socket.active) retry = setTimeout(() => socket.connect(), 30_000);
    });
    // Whatever raised the notification probably changed the home page too
    socket.on('notification', () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
    });
    return () => {
      clearTimeout(retry);
      socket.disconnect();
    };
  }, [user?.uuid, queryClient]);

  const { setRead, markAllRead } = useNotificationActions();
  const open = (item) => {
    setRead(item);
    setIsOpen(false);
    if (item.link) onOpenLink(item.link);
  };

  return (
    <div ref={ref} className="sm:relative">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative flex h-10 w-10 items-center justify-center rounded-control hover:bg-sunken"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold leading-none text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute inset-x-2 top-14 z-40 overflow-hidden rounded-card border border-line bg-surface shadow-overlay sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex h-12 items-center justify-between border-b border-line px-4">
            <h2 className="text-sm font-semibold">Notifications</h2>
            {unread > 0 && <button type="button" onClick={markAllRead} className="text-sm font-medium text-primary hover:underline">Mark all as read</button>}
          </div>
          {items.length === 0 ? (
            <EmptyState title="No notifications yet">Approvals, repairs and reminders will appear here.</EmptyState>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
              {items.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => open(item)} className="flex w-full gap-3 px-4 py-3 text-left outline-offset-[-3px] hover:bg-sunken">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.read ? 'bg-transparent' : 'bg-primary'}`} aria-hidden="true" />
                    <span className="min-w-0">
                      {!item.read && <span className="sr-only">Unread. </span>}
                      <span className={`block break-words text-sm ${item.read ? 'text-muted' : ''}`}>{item.message}</span>
                      <span className="mt-0.5 block text-xs text-muted">{timeAgo(item.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => { setIsOpen(false); onOpenLink('/notifications'); }} className="h-11 w-full border-t border-line text-sm font-medium text-primary outline-offset-[-3px] hover:bg-sunken">See all notifications</button>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
