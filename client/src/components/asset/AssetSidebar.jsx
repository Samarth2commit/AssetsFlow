import React, { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Download, FileText, Image, Plus, Printer, Upload } from 'lucide-react';
import api from '../../services/api';
import { downloadQr, fileUrl, printQr } from '../../services/files';
import { errorMessage, every, formatDate, formatSlot, humanize, plural } from '../../services/format';
import { useToast } from '../../contexts/ToastContext';
import AssetQr from '../AssetQr';
import { Badge, Button, Card } from '../ui';

const DAY = 24 * 60 * 60 * 1000;

/** For shared assets: whether it is free, and when it is taken over the next two weeks */
export const BookingsCard = ({ asset }) => {
  const { data: slots = [] } = useQuery({
    queryKey: ['bookings', 'asset', asset.id],
    queryFn: async () => {
      const params = { resourceId: asset.resource.id, start: new Date().toISOString(), end: new Date(Date.now() + 14 * DAY).toISOString() };
      return (await api.get('/api/bookings/availability', { params })).data.data;
    },
    enabled: Boolean(asset.resource),
  });
  const now = slots.find((s) => new Date(s.startDateTime) <= Date.now());
  return (
    <Card title="Bookings, next 14 days" flush>
      <div className="px-4 py-3">
        {asset.bookingBlocker
          ? <p className="text-sm text-warning">{asset.bookingBlocker}.</p>
          : <Badge tone={now ? 'info' : 'success'}>{now ? 'In use now' : 'Free now'}</Badge>}
      </div>
      {slots.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {slots.map((s) => (
            <li key={s.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm">
              <span>{formatSlot(s.startDateTime, s.endDateTime)}</span>
              <span className="text-muted">{s.isMine ? 'Yours' : 'Booked'}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

const Progress = ({ label, value, share, over }) => (
  <div>
    <div className="flex justify-between gap-3 text-sm"><span>{label}</span><span className={over ? 'font-medium text-warning' : 'text-muted'}>{value}</span></div>
    <div className="mt-1.5 h-2 rounded bg-sunken" aria-hidden="true">
      <div className={`h-2 rounded ${over ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${Math.min(100, Math.max(2, share * 100))}%` }} />
    </div>
  </div>
);

const HEALTH_TONES = { Healthy: 'success', Watch: 'info', 'Plan replacement': 'warning', Replace: 'danger' };
const amount = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

/** The score, what it suggests and every reason for it. Sent to managers and department heads only. */
export const HealthCard = ({ asset }) => {
  if (!asset.health) return null;
  const { score, suggestion, reasons, missing } = asset.health;
  const { total, costed, unknown } = asset.repairCosts;
  return (
    <Card title="Health">
      <div className="flex items-center justify-between gap-3">
        <p><span className="text-3xl font-semibold tabular-nums">{score}</span> <span className="text-sm text-muted">out of 100</span></p>
        <Badge tone={HEALTH_TONES[suggestion]}>{suggestion}</Badge>
      </div>
      {reasons.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing counts against it.</p> : (
        <ul className="mt-3 space-y-1.5 text-sm">
          {reasons.map((r) => <li key={r.reason} className="flex justify-between gap-3"><span>{r.reason}</span><span className="shrink-0 tabular-nums text-muted">−{r.points}</span></li>)}
        </ul>
      )}
      {missing.length > 0 && <p className="mt-3 text-sm text-muted">Not recorded, so not counted: {missing.join(', ').toLowerCase()}.</p>}
      {costed + unknown > 0 && (
        <p className="mt-3 border-t border-line pt-3 text-sm">
          {costed > 0 ? `Repairs have cost ${amount(total)}.` : 'No repair cost is recorded.'}
          {costed > 0 && unknown > 0 && <span className="text-muted"> {plural(unknown, 'finished repair')} {unknown === 1 ? 'has' : 'have'} no cost recorded.</span>}
        </p>
      )}
    </Card>
  );
};

export const ServiceCard = ({ asset, canPlan }) => {
  if (!asset.services.length && !canPlan) return null;
  return (
    <Card title="Planned service" action={canPlan && <Button size="sm" variant="ghost" icon={Plus} to={`/maintenance/schedules?asset=${asset.assetTag}`}>Add</Button>}>
      {asset.services.length === 0 ? <p className="text-sm text-muted">None planned.</p> : (
        <ul className="space-y-3 text-sm">
          {asset.services.map((s) => <li key={s.id}><p className="font-medium">{s.title}</p><p className="text-muted">Next {formatDate(s.nextDueDate)}. {every(s)}.</p></li>)}
        </ul>
      )}
    </Card>
  );
};

/** How far through its warranty and expected life the asset is. Hidden without a purchase date. */
export const LifeCard = ({ asset }) => {
  if (!asset.acquisitionDate) return null;
  const bought = new Date(asset.acquisitionDate).getTime();
  const months = (ms) => Math.round(Math.abs(ms) / (30.44 * DAY));
  const bar = (label, end) => {
    const left = end - Date.now();
    return <Progress label={label} over={left < 0} share={(Date.now() - bought) / (end - bought)} value={left < 0 ? `Passed ${plural(months(left), 'month')} ago` : `${plural(months(left), 'month')} left`} />;
  };
  const years = asset.category?.depreciationYears;
  const warrantyEnd = asset.warrantyExpiry && new Date(asset.warrantyExpiry).getTime();
  const showWarranty = warrantyEnd > bought;
  if (!years && !showWarranty) return null;
  return (
    <Card title="Life">
      <div className="space-y-4">
        {showWarranty && bar('Warranty', warrantyEnd)}
        {years > 0 && bar(`Expected life, ${plural(years, 'year')}`, new Date(asset.acquisitionDate).setUTCFullYear(new Date(asset.acquisitionDate).getUTCFullYear() + years))}
      </div>
    </Card>
  );
};

export const HolderCard = ({ asset }) => {
  const allocation = asset.allocations?.[0];
  if (!allocation) {
    return (
      <Card title="Current holder">
        <p className="text-sm text-muted">{asset.status === 'AVAILABLE' ? 'No one. It is ready to allocate.' : 'No one has this asset.'}</p>
      </Card>
    );
  }
  const midnight = new Date().setUTCHours(0, 0, 0, 0);
  const isLate = allocation.expectedReturnDate && new Date(allocation.expectedReturnDate) < midnight;
  return (
    <Card title="Current holder">
      <p className="text-base font-semibold">{asset.allocatedTo?.name}</p>
      <p className="text-sm text-muted">{asset.allocatedTo?.department?.name ?? 'No department'}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-muted">Since</dt><dd>{formatDate(allocation.allocatedDate)}</dd></div>
        <div><dt className="text-xs text-muted">Due back</dt><dd>{formatDate(allocation.expectedReturnDate) ?? 'No date set'}</dd></div>
      </dl>
      {(isLate || allocation.returns.length > 0 || allocation.status === 'TRANSFER_PENDING') && (
        <div className="mt-3 flex flex-wrap gap-2">
          {isLate && <Badge tone="danger">Overdue</Badge>}
          {allocation.returns.length > 0 && <Badge tone="warning">Return waiting for approval</Badge>}
          {allocation.status === 'TRANSFER_PENDING' && <Badge tone="warning">Transfer waiting for approval</Badge>}
        </div>
      )}
    </Card>
  );
};

export const FactsCard = ({ asset }) => {
  const cost = asset.acquisitionCost && Number(asset.acquisitionCost).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const warrantyOver = asset.warrantyExpiry && new Date(asset.warrantyExpiry) < new Date();
  const facts = [
    ['Category', asset.category?.name],
    ['Department', asset.department?.name ?? 'Shared by all'],
    ['Location', asset.location],
    ['Condition', humanize(asset.condition)],
    ['Serial number', asset.serialNumber && <span className="font-mono text-xs">{asset.serialNumber}</span>],
    ['Manufacturer', asset.manufacturer],
    'vendor' in asset && ['Vendor', asset.vendor], // the server leaves this and the cost out for Employees
    ['Bought', formatDate(asset.acquisitionDate)],
    'acquisitionCost' in asset && ['Cost', cost],
    ['Warranty', asset.warrantyExpiry && `${warrantyOver ? 'Ended' : 'Until'} ${formatDate(asset.warrantyExpiry)}`],
    ['Bookable', asset.isBookable ? 'Yes' : 'No'],
    ['Registered by', asset.creator?.name],
  ].filter(Boolean);
  return (
    <Card title="Key facts">
      <dl className="space-y-2.5 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 break-words text-right">{value || <span className="text-muted">Not recorded</span>}</dd>
          </div>
        ))}
      </dl>
      {asset.remarks && <p className="mt-4 whitespace-pre-line border-t border-line pt-3 text-sm">{asset.remarks}</p>}
    </Card>
  );
};

export const LabelCard = ({ asset }) => {
  const { addToast } = useToast();
  const attempt = (action, fallback) => () => Promise.resolve().then(action).catch((e) => addToast(e.message || fallback, 'error'));
  const copy = attempt(async () => {
    await navigator.clipboard.writeText(asset.assetTag);
    addToast(`${asset.assetTag} copied`, 'success');
  }, 'Could not copy the tag');
  return (
    <Card title="Label">
      <div className="flex items-center gap-4">
        {/* Always white: scanners need dark squares on a light background */}
        <div className="h-28 w-28 shrink-0 rounded-control border border-line bg-[#fff] p-1.5">
          <AssetQr assetId={asset.id} alt={`QR code for ${asset.assetTag}`} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Button size="sm" icon={Printer} onClick={attempt(() => printQr(asset.id, asset.assetTag), 'Could not print the label')}>Print</Button>
          <Button size="sm" icon={Download} onClick={attempt(() => downloadQr(asset.id, asset.assetTag), 'Could not download the QR code')}>Download</Button>
          <Button size="sm" icon={Copy} onClick={copy}>Copy tag</Button>
        </div>
      </div>
    </Card>
  );
};

export const FilesCard = ({ asset, canUpload }) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const inputRef = useRef(null);
  const upload = useMutation({
    mutationFn: (file) => {
      const form = new FormData();
      form.append('file', file);
      return api.post(`/api/assets/${asset.id}/documents`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
    },
    onSuccess: () => addToast('File added', 'success'),
    onError: (error) => addToast(errorMessage(error, 'The file could not be uploaded'), 'error'),
    onSettled: () => {
      inputRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['asset-details', asset.id] });
      queryClient.invalidateQueries({ queryKey: ['asset-timeline', asset.id] });
    },
  });
  const choose = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) addToast('Choose a file smaller than 5 MB', 'error');
    else upload.mutate(file);
  };

  return (
    <Card
      title="Photos and files"
      count={asset.documents.length}
      flush
      action={canUpload && <Button size="sm" variant="ghost" icon={Upload} loading={upload.isPending} onClick={() => inputRef.current.click()}>Add</Button>}
    >
      {canUpload && <input ref={inputRef} type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={choose} className="hidden" aria-label="Add a photo or file" />}
      {asset.documents.length === 0 ? (
        <p className="p-4 text-sm text-muted">{canUpload ? 'Add a photo, receipt or manual. JPG, PNG, WebP or PDF, up to 5 MB.' : 'No files yet.'}</p>
      ) : (
        <ul className="divide-y divide-line">
          {asset.documents.map((doc) => {
            const Icon = doc.fileType === 'photo' ? Image : FileText;
            return (
              <li key={doc.id}>
                <a href={fileUrl(doc.fileUrl)} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-4 py-3 text-sm outline-offset-[-3px] hover:bg-sunken">
                  <Icon className="h-4 w-4 text-muted" aria-hidden="true" />
                  <span className="flex-1 font-medium">{humanize(doc.fileType)}</span>
                  <span className="text-xs text-muted">{doc.uploader?.name}, {formatDate(doc.createdAt)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

/** The first photo, or the tag as a stand-in */
export const AssetPhoto = ({ asset }) => {
  const [failed, setFailed] = useState(false);
  const photo = asset.documents.find((d) => d.fileType === 'photo');
  return (
    <div className={`${photo && !failed ? 'flex' : 'hidden sm:flex'} h-44 w-full shrink-0 items-center justify-center overflow-hidden rounded-card border border-line bg-sunken sm:h-32 sm:w-44`}>
      {photo && !failed
        ? <img src={fileUrl(photo.fileUrl)} alt={asset.name} onError={() => setFailed(true)} className="h-full w-full object-cover" />
        : <span className="text-sm text-muted">No photo</span>}
    </div>
  );
};
