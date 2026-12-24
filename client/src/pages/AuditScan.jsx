import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import api from '../services/api';
import { errorMessage, plural } from '../services/format';
import { useAuth } from '../contexts/AuthContext';
import Page from '../layouts/Page';
import Scanner from '../components/scan/Scanner';
import { AssetTag, Badge, Button, Card, EmptyState, ErrorState, Modal, SkeletonRows, Textarea } from '../components/ui';

const RESULTS = {
  VERIFIED: { tone: 'success', label: 'Verified' },
  ALREADY: { tone: 'info', label: 'Already checked' },
  OUTSIDE: { tone: 'warning', label: 'Not in this audit' },
  UNKNOWN: { tone: 'danger', label: 'Unknown code' },
  DAMAGED: { tone: 'warning', label: 'Marked as damaged' },
};
const explain = ({ result, asset, item, code }) => ({
  VERIFIED: 'Marked as present and in good condition.',
  ALREADY: `This was recorded before${item?.status === 'DAMAGED' ? ' as damaged' : ''}. Nothing changed.`,
  OUTSIDE: `It belongs outside this audit${asset?.location ? `. Its recorded location is ${asset.location}` : ''}. Nothing was recorded.`,
  UNKNOWN: `No asset has the code ${code}.`,
  DAMAGED: 'A repair request is made when the audit closes.',
}[result]);

const DamagedModal = ({ scan, onClose, onSaved }) => {
  const [remarks, setRemarks] = useState('');
  const save = useMutation({
    mutationFn: () => api.patch(`/api/audit-cycles/items/${scan.item.id}`, { status: 'DAMAGED', remarks: remarks.trim() }),
    onSuccess: onSaved,
  });
  return (
    <Modal isOpen onClose={onClose} title={`Mark ${scan.asset.assetTag} as damaged`}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
        <Textarea label="What is damaged?" required hint="A repair request is made when the audit closes." value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        {save.error && <p role="alert" className="text-sm text-danger">{errorMessage(save.error, 'That did not save. Try again.')}</p>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={save.isPending}>Mark as damaged</Button>
        </div>
      </form>
    </Modal>
  );
};

/** Check assets one after another. Each scan is saved at once, so stopping halfway loses nothing. */
export const AuditScan = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [scans, setScans] = useState([]);
  const [damaged, setDamaged] = useState(null);
  const { data: cycle, error, refetch } = useQuery({
    queryKey: ['audit-cycles', 'detail', id],
    queryFn: async () => (await api.get(`/api/audit-cycles/${id}`)).data.data,
  });
  const { data: items } = useQuery({
    queryKey: ['audit-items', id],
    queryFn: async () => (await api.get(`/api/audit-cycles/${id}/items`)).data.data,
  });
  const scan = useMutation({
    scope: { id: `audit-${id}` }, // quick scans wait for each other
    mutationFn: async (code) => ({ ...(await api.post(`/api/audit-cycles/${id}/scan`, { code })).data.data, code }),
    onSuccess: (result) => {
      setScans((list) => [{ ...result, key: Date.now() }, ...list]);
      queryClient.invalidateQueries({ queryKey: ['audit-items', id] });
    },
  });

  const crumbs = [{ label: 'Audits', path: '/audits' }, { label: cycle?.name ?? 'Audit', path: `/audits/${id}` }, { label: 'Scan' }];
  if (!cycle) {
    return (
      <Page title="Scan for an audit" breadcrumbs={crumbs}>
        <Card flush>{error ? <ErrorState title="This audit could not be opened" message={errorMessage(error, 'Check your connection.')} onRetry={refetch} /> : <SkeletonRows rows={4} />}</Card>
      </Page>
    );
  }
  const canRecord = cycle.status === 'ACTIVE' && (user.role === 'ADMIN' || cycle.assignments.some((a) => a.auditorId === user.uuid));
  const latest = scans[0];
  const total = latest?.progress.total ?? items?.length ?? cycle._count.items;
  const checked = latest?.progress.checked ?? items?.filter((i) => i.status !== 'NOT_VERIFIED').length ?? 0;
  const left = items?.filter((i) => i.status === 'NOT_VERIFIED') ?? [];

  return (
    <Page title={cycle.name} description="Scan each label. Results are saved as you go." breadcrumbs={crumbs} actions={<Button to={`/audits/${id}`}>Done</Button>}>
      <Card>
        <div className="flex justify-between gap-3 text-sm"><span className="font-medium">{checked} of {total} checked</span><span className="text-muted">{total - checked} left</span></div>
        <div className="mt-2 h-2 rounded bg-sunken" role="progressbar" aria-label="Assets checked" aria-valuenow={checked} aria-valuemin={0} aria-valuemax={total}>
          <div className="h-2 rounded bg-primary transition-[width]" style={{ width: `${total ? (checked / total) * 100 : 0}%` }} />
        </div>
      </Card>
      {!canRecord ? (
        <Card><EmptyState title={cycle.status === 'ACTIVE' ? 'You are not an auditor for this audit' : 'This audit is not open for checking'}>{cycle.status === 'ACTIVE' ? 'An Admin or Asset Manager can assign you.' : 'Results can only be recorded while an audit is active.'}</EmptyState></Card>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card className="min-w-0"><Scanner busy={scan.isPending} onCode={(code) => scan.mutate(code)} /></Card>
          <div className="min-w-0 space-y-6">
            <Card title="Last scan">
              <div aria-live="assertive">
                {scan.error && <p role="alert" className="text-sm text-danger">{errorMessage(scan.error, 'That scan was not saved. Check your connection and scan it again.')}</p>}
                {!scan.error && !latest && <p className="text-sm text-muted">Nothing scanned yet.</p>}
                {!scan.error && latest && (
                  <div className="space-y-2">
                    <Badge tone={RESULTS[latest.result].tone}>{RESULTS[latest.result].label}</Badge>
                    {latest.asset && <p className="flex flex-wrap items-center gap-2 font-medium"><AssetTag>{latest.asset.assetTag}</AssetTag>{latest.asset.name}</p>}
                    <p className="text-sm text-muted">{explain(latest)}</p>
                    {latest.item && latest.item.status !== 'DAMAGED' && <Button size="sm" icon={TriangleAlert} onClick={() => setDamaged(latest)}>Mark as damaged</Button>}
                  </div>
                )}
              </div>
            </Card>
            {scans.length > 1 && (
              <Card title="Scanned now" count={scans.length} flush>
                <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                  {scans.slice(1).map((s) => (
                    <li key={s.key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <span className="min-w-0 truncate">{s.asset ? <><AssetTag>{s.asset.assetTag}</AssetTag> {s.asset.name}</> : s.code}</span>
                      <Badge tone={RESULTS[s.result].tone}>{RESULTS[s.result].label}</Badge>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <Card title="Still to find" count={left.length} flush>
              {left.length === 0 ? <EmptyState title="Everything has been checked" /> : (
                <ul className="max-h-80 divide-y divide-line overflow-y-auto" tabIndex={0} aria-label={`${plural(left.length, 'asset')} still to find`}>
                  {left.map((i) => (
                    <li key={i.id} className="px-4 py-2.5 text-sm">
                      <Link to={`/assets/${i.asset.id}`} className="font-medium underline-offset-2 hover:underline">{i.asset.name}</Link>
                      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-muted"><AssetTag>{i.asset.assetTag}</AssetTag>{i.asset.location || 'No location'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
      {damaged && (
        <DamagedModal
          scan={damaged} onClose={() => setDamaged(null)}
          onSaved={() => {
            setScans((list) => list.map((s) => (s.item?.id === damaged.item.id ? { ...s, result: 'DAMAGED', item: { ...s.item, status: 'DAMAGED' } } : s)));
            queryClient.invalidateQueries({ queryKey: ['audit-items', id] });
            setDamaged(null);
          }}
        />
      )}
    </Page>
  );
};

export default AuditScan;
