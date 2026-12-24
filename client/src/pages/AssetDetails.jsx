import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, CalendarDays, ClipboardCheck, Pencil, RefreshCw, TriangleAlert, Undo2, UserPlus } from 'lucide-react';
import api from '../services/api';
import { ASSET_TONES, errorMessage, humanize } from '../services/format';
import { useAuth } from '../contexts/AuthContext';
import Page from '../layouts/Page';
import { useSave } from '../components/org/hooks';
import RegisterAssetDrawer from '../components/RegisterAssetDrawer';
import TransferAssetModal from '../components/TransferAssetModal';
import { AllocateModal, ChangeStatusModal, ReportProblemModal, ReturnModal, statusOptions } from '../components/asset/AssetForms';
import { AssetHistory } from '../components/asset/AssetHistory';
import { AssetPhoto, BookingsCard, FactsCard, FilesCard, HealthCard, HolderCard, LabelCard, LifeCard, ServiceCard } from '../components/asset/AssetSidebar';
import { AssetTag, Badge, Button, Card, ErrorState, PageHeader, Skeleton, SkeletonRows } from '../components/ui';

const crumbs = (label) => [{ label: 'Assets', path: '/assets' }, { label }];

export const AssetDetails = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const verify = useSave((audit) => api.patch(`/api/audit-cycles/items/${audit.item.id}`, { status: 'VERIFIED' }), (audit) => `Verified in ${audit.name}`, null, ['asset-details', 'asset-timeline', 'audit-items']);

  const { data: asset, error, refetch } = useQuery({
    queryKey: ['asset-details', id],
    queryFn: async () => (await api.get(`/api/assets/${id}`)).data.data,
  });

  if (!asset) {
    return (
      <Page title={error ? 'Asset not available' : 'Asset'} breadcrumbs={crumbs(error ? 'Not available' : 'Loading')}>
        <Card flush={!error}>
          {error ? <ErrorState title="This asset could not be opened" message={errorMessage(error, 'Check your connection.')} onRetry={refetch} /> : <SkeletonRows rows={5} />}
        </Card>
        {!error && <Skeleton className="h-64 w-full rounded-card" />}
      </Page>
    );
  }

  const isManager = ['ADMIN', 'ASSET_MANAGER'].includes(user.role);
  const canEdit = isManager || user.role === 'DEPARTMENT_HEAD';
  const canChangeRecord = canEdit && !user.demo;
  const allocation = asset.allocations?.[0];
  const returnWaiting = allocation?.returns.length > 0;
  const isMine = allocation?.employeeId === user.uuid;
  const canTransfer = allocation && allocation.status !== 'TRANSFER_PENDING' && (canEdit || isMine);
  const isOutOfService = ['RETIRED', 'DISPOSED', 'LOST'].includes(asset.status);

  return (
    <Page>
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-5">
        <AssetPhoto asset={asset} />
        <div className="min-w-0 flex-1 space-y-3">
          <PageHeader title={asset.name} breadcrumbs={crumbs(asset.assetTag)} />
          <div className="flex flex-wrap items-center gap-2">
            <AssetTag>{asset.assetTag}</AssetTag>
            <Badge tone={ASSET_TONES[asset.status]}>{humanize(asset.status)}</Badge>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {asset.resource && asset.isBookable && !asset.bookingBlocker && <Button variant="primary" icon={CalendarDays} to={`/resource-booking?resource=${asset.resource.id}`}>Book</Button>}
            {canEdit && !asset.isBookable && asset.status === 'AVAILABLE' && <Button variant="primary" icon={UserPlus} onClick={() => setDialog('allocate')}>Allocate</Button>}
            {returnWaiting && isManager && <Button variant="primary" icon={Undo2} to="/allocations/returns">Review return</Button>}
            {allocation && !returnWaiting && isManager && <Button variant="primary" icon={Undo2} onClick={() => setDialog('return')}>Return</Button>}
            {isMine && !returnWaiting && !isManager && <Button variant="primary" icon={Undo2} onClick={() => setDialog('return')}>Request return</Button>}
            {!user.demo && asset.audits.filter((a) => ['NOT_VERIFIED', 'MISSING'].includes(a.item.status)).map((a) => (
              <Button key={a.id} icon={ClipboardCheck} title={a.name} loading={verify.isPending} onClick={() => verify.mutate(a)}>Verify in audit</Button>
            ))}
            {canTransfer && <Button icon={ArrowLeftRight} onClick={() => setDialog('transfer')}>Transfer</Button>}
            {!isOutOfService && <Button icon={TriangleAlert} onClick={() => setDialog('problem')}>Report a problem</Button>}
            {canChangeRecord && statusOptions(asset).length > 0 && <Button icon={RefreshCw} onClick={() => setDialog('status')}>Change status</Button>}
            {canChangeRecord && <Button icon={Pencil} onClick={() => setDialog('edit')}>Edit</Button>}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:order-2">
          {asset.isBookable && !allocation ? <BookingsCard asset={asset} /> : <HolderCard asset={asset} />}
          <HealthCard asset={asset} />
          <LifeCard asset={asset} />
          <ServiceCard asset={asset} canPlan={isManager && !user.demo && !isOutOfService} />
          <FactsCard asset={asset} />
          <LabelCard asset={asset} />
          <FilesCard asset={asset} canUpload={canChangeRecord} />
        </div>
        <div className="min-w-0 lg:order-1 lg:col-span-2">
          <AssetHistory assetId={id} />
        </div>
      </div>

      {canChangeRecord && (
        <RegisterAssetDrawer isOpen={dialog === 'edit'} onClose={close} assetId={id} onSuccess={() => queryClient.invalidateQueries()} />
      )}
      {dialog === 'allocate' && <AllocateModal asset={asset} onClose={close} />}
      {dialog === 'status' && <ChangeStatusModal asset={asset} onClose={close} />}
      {dialog === 'problem' && <ReportProblemModal asset={asset} onClose={close} />}
      {dialog === 'return' && allocation && <ReturnModal asset={asset} asRequest={!isManager} onClose={close} />}
      {dialog === 'transfer' && allocation && (
        <TransferAssetModal assetName={asset.name} holderName={asset.allocatedTo?.name} allocation={allocation} onClose={close} />
      )}
    </Page>
  );
};

export default AssetDetails;
