import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Undo2, Wrench } from 'lucide-react';
import api from '../../services/api';
import { fileUrl } from '../../services/files';
import { errorMessage, humanize, PRIORITY_TONES, timeAgo } from '../../services/format';
import { useToast } from '../../contexts/ToastContext';
import { AssetTag, Badge, Button, Card, EmptyState, Modal, Textarea } from '../ui';

const TYPES = {
  TRANSFER: {
    icon: ArrowLeftRight, approve: 'Approve', done: 'Transfer approved', path: (id) => `/api/allocations/transfers/${id}`,
    title: (i) => `Transfer from ${i.from.name} to ${i.to.name}`,
  },
  RETURN: {
    icon: Undo2, approve: 'Accept return', done: 'Return accepted', path: (id) => `/api/allocations/returns/${id}`,
    title: (i) => `Return from ${i.requestedBy.name}`,
  },
  REPAIR: {
    icon: Wrench, approve: 'Approve repair', done: 'Repair approved', path: (id) => `/api/maintenance/${id}`,
    title: (i) => `Repair requested by ${i.requestedBy.name}`,
  },
};

const DeclineModal = ({ item, onClose, onConfirm, isPending }) => {
  const [reason, setReason] = useState('');
  return (
    <Modal isOpen onClose={onClose} title="Decline request">
      <form onSubmit={(e) => { e.preventDefault(); onConfirm(reason.trim()); }} className="space-y-4">
        <p className="text-sm text-muted">{TYPES[item.type].title(item)}, {item.asset.name}.</p>
        <Textarea label="Reason" hint={`${item.requestedBy.name} will see this.`} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={isPending} disabled={!reason.trim()}>Decline request</Button>
        </div>
      </form>
    </Modal>
  );
};

/** Transfers, returns and repairs waiting for a decision, oldest first. */
export const ApprovalQueue = ({ queue }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [declining, setDeclining] = useState(null);

  const decide = useMutation({
    mutationFn: ({ item, reason }) => {
      const base = TYPES[item.type].path(item.id);
      return reason ? api.patch(`${base}/reject`, { rejectedReason: reason }) : api.patch(`${base}/approve`);
    },
    onSuccess: (_, { item, reason }) => {
      addToast(reason ? 'Request declined' : TYPES[item.type].done, 'success');
      setDeclining(null);
    },
    onError: (error) => addToast(errorMessage(error, 'That did not go through. Try again.'), 'error'),
    // Also after an error: someone else may have decided first
    onSettled: () => queryClient.invalidateQueries(),
  });
  const pendingId = decide.isPending ? decide.variables.item.id : null;

  return (
    <Card id="queue" title="Waiting for your decision" count={queue.total} flush className="scroll-mt-20">
      {queue.items.length === 0 ? (
        <EmptyState title="You are up to date">New transfer, return and repair requests appear here.</EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {queue.items.map((item) => {
            const type = TYPES[item.type];
            const Icon = type.icon;
            return (
              <li key={item.id} className="flex flex-wrap items-start gap-x-3 gap-y-3 px-4 py-4">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-sm font-medium">{type.title(item)}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <AssetTag>{item.asset.assetTag}</AssetTag>
                    <Link to={`/assets/${item.asset.id}`} className="underline-offset-2 hover:underline">{item.asset.name}</Link>
                    {item.condition && <Badge tone={['DAMAGED', 'NEEDS_REPAIR'].includes(item.condition) ? 'warning' : 'neutral'}>{humanize(item.condition)}</Badge>}
                    {item.priority && <Badge tone={PRIORITY_TONES[item.priority]}>{humanize(item.priority)} priority</Badge>}
                  </p>
                  {item.note && <p className="mt-1.5 line-clamp-2 break-words text-sm text-muted">{item.note}</p>}
                  <p className="mt-1 text-xs text-muted">
                    Requested {timeAgo(item.createdAt)}
                    {item.photoUrl && <> · <a href={fileUrl(item.photoUrl)} target="_blank" rel="noreferrer" className="text-primary underline">View photo</a></>}
                  </p>
                </div>
                <div className="flex w-full gap-2 sm:w-auto">
                  <Button size="sm" className="flex-1" onClick={() => setDeclining(item)} disabled={decide.isPending} aria-label={`Decline: ${type.title(item)}, ${item.asset.assetTag}`}>Decline</Button>
                  <Button size="sm" className="flex-1" variant="primary" onClick={() => decide.mutate({ item })} loading={pendingId === item.id && !declining} disabled={decide.isPending} aria-label={`${type.approve}: ${type.title(item)}, ${item.asset.assetTag}`}>
                    {type.approve}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {queue.total > queue.items.length && (
        <p className="border-t border-line px-4 py-3 text-sm text-muted">Showing the oldest {queue.items.length} of {queue.total}.</p>
      )}
      {declining && (
        <DeclineModal item={declining} onClose={() => setDeclining(null)} onConfirm={(reason) => decide.mutate({ item: declining, reason })} isPending={decide.isPending} />
      )}
    </Card>
  );
};

export default ApprovalQueue;
