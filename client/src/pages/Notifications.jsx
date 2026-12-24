import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { CalendarDays, CheckCheck, ClipboardCheck, Mail, MailOpen, Trash2, TriangleAlert } from 'lucide-react';
import api from '../services/api';
import { errorMessage, timeAgo } from '../services/format';
import { useNotificationActions } from '../hooks/useNotificationActions';
import Page from '../layouts/Page';
import { Button, Card, EmptyState, ErrorState, SkeletonRows, Tabs } from '../components/ui';

const TABS = [{ id: '', label: 'All' }, { id: 'alerts', label: 'Alerts' }, { id: 'approvals', label: 'Approvals' }, { id: 'bookings', label: 'Bookings' }];

const iconFor = (type) => {
  if (type.startsWith('BOOKING_')) return CalendarDays;
  return /^(TRANSFER|RETURN|MAINTENANCE)_/.test(type) ? ClipboardCheck : TriangleAlert;
};

export const Notifications = () => {
  const [params, setParams] = useSearchParams();
  const category = params.get('type') ?? '';
  const unreadOnly = params.get('unread') === '1';
  const page = Number(params.get('page')) || 1;
  const { setRead, markAllRead, remove } = useNotificationActions();
  const update = (changes) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    next.delete('page');
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    return next;
  }, { replace: true });

  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['notifications', 'list', category, unreadOnly, page],
    queryFn: async () => (await api.get('/api/notifications', { params: { category, page, limit: 20, ...(unreadOnly ? { read: false } : {}) } })).data,
    placeholderData: keepPreviousData,
  });
  const { data: unread = 0 } = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: async () => (await api.get('/api/notifications', { params: { read: false, limit: 1 } })).data.pagination.total,
  });
  const { totalPages = 1 } = data?.pagination ?? {};

  return (
    <Page
      title="Notifications"
      description={unread ? `${unread} unread` : 'All read'}
      actions={unread > 0 && <Button icon={CheckCheck} onClick={markAllRead}>Mark all as read</Button>}
    >
      <div className="space-y-3">
        <Tabs label="Type" items={TABS} value={category} onChange={(type) => update({ type })} />
        <label className="flex w-fit items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-primary" checked={unreadOnly} onChange={(e) => update({ unread: e.target.checked ? '1' : '' })} />
          Unread only
        </label>
      </div>
      <Card flush>
        {isPending ? <SkeletonRows rows={6} /> : error && !data ? <ErrorState message={errorMessage(error, 'Check your connection.')} onRetry={refetch} /> : data.data.length === 0 ? (
          <EmptyState title={unreadOnly ? 'Nothing unread here' : 'No notifications here'}>Approvals, repairs, bookings and reminders appear as they happen.</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {data.data.map((item) => {
              const Icon = iconFor(item.type);
              return (
                <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${item.read ? 'text-muted' : 'text-primary'}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className={`break-words text-sm ${item.read ? 'text-muted' : 'font-medium'}`}>
                      {!item.read && <span className="sr-only">Unread. </span>}
                      {item.link ? <Link to={item.link} onClick={() => setRead(item)} className="underline-offset-2 hover:underline">{item.message}</Link> : item.message}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">{timeAgo(item.createdAt)}</p>
                  </div>
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="icon" icon={item.read ? Mail : MailOpen} onClick={() => setRead(item, !item.read)} aria-label={item.read ? 'Mark as unread' : 'Mark as read'} title={item.read ? 'Mark as unread' : 'Mark as read'} />
                    <Button variant="ghost" size="icon" icon={Trash2} onClick={() => remove(item)} aria-label="Remove" title="Remove" />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {totalPages > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-between border-t border-line px-4 py-2.5 text-sm">
            <Button size="sm" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>Newer</Button>
            <span className="text-muted">Page {page} of {totalPages}</span>
            <Button size="sm" disabled={page >= totalPages} onClick={() => update({ page: page + 1 })}>Older</Button>
          </nav>
        )}
      </Card>
    </Page>
  );
};

export default Notifications;
