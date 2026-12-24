import { Button, Facts, Modal, Textarea } from '../components/ui';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';

import AllocationTabs from '../components/AllocationTabs';
import { humanize } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

import { Info } from 'lucide-react';

export const TransferRequests = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parseInt(searchParams.get('page')) || 1;

  // Modals/Popups state
  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [actionTargetId, setActionTargetId] = useState(null);
  
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState(null);

  const isAdminOrManager = user?.role === 'ADMIN' || user?.role === 'ASSET_MANAGER';
  const isHead = user?.role === 'DEPARTMENT_HEAD';

  // Fetch Transfer Requests
  const { data: transfersData, isLoading } = useQuery({
    queryKey: ['transfer-requests', page],
    queryFn: async () => {
      const res = await api.get('/api/allocations/transfers', { params: { page, limit: 10 } });
      return res.data;
    },
  });

  // Approve Mutation
  const approveMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.patch(`/api/allocations/transfers/${id}/approve`);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Transfer request approved successfully. Asset is now reassigned.', 'success');
      queryClient.invalidateQueries({ queryKey: ['transfer-requests'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to approve transfer request', 'error');
    },
  });

  // Reject Mutation
  const rejectMutation = useMutation({
    mutationFn: async ({ id, reason }) => {
      const res = await api.patch(`/api/allocations/transfers/${id}/reject`, { rejectedReason: reason });
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Transfer request rejected. Underlying allocation remains active.', 'success');
      queryClient.invalidateQueries({ queryKey: ['transfer-requests'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsRejectOpen(false);
      setRejectReason('');
      setActionTargetId(null);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to reject transfer request', 'error');
    },
  });

  const handleApprove = (id) => {
    approveMutation.mutate(id);
  };

  const handleRejectClick = (id) => {
    setActionTargetId(id);
    setIsRejectOpen(true);
  };

  const handleRejectConfirm = (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) {
      addToast('Please specify a rejection reason', 'error');
      return;
    }
    rejectMutation.mutate({ id: actionTargetId, reason: rejectReason.trim() });
  };

  const tableColumns = [
    {
      header: 'Asset Details',
      accessor: (row) => (
        <div>
          <span className="font-medium text-fg block">{row.asset.name}</span>
          <span className="asset-tag">{row.asset.assetTag}</span>
        </div>
      ),
    },
    {
      header: 'Current Holder',
      accessor: (row) => (
        <div>
          <span className="font-semibold block text-fg">{row.currentHolder.name}</span>
          <span className="text-xs text-muted block">{row.currentHolder.email}</span>
        </div>
      ),
    },
    {
      header: 'Proposed Holder',
      accessor: (row) => (
        <div>
          <span className="font-medium block text-primary">{row.newHolder.name}</span>
          <span className="text-xs text-muted block">{row.newHolder.email}</span>
        </div>
      ),
    },
    {
      header: 'Status',
      accessor: (row) => {
        let type = 'neutral';
        if (row.status === 'COMPLETED') type = 'success';
        if (row.status === 'REQUESTED') type = 'warning';
        if (row.status === 'REJECTED') type = 'danger';
        return <StatusBadge type={type} label={row.status} />;
      },
    },
    {
      header: 'Requested Date',
      accessor: (row) => <span className="text-xs">{new Date(row.requestedAt).toLocaleDateString()}</span>,
    },
    {
      header: 'Actions',
      accessor: (row) => {
        const canReview = isAdminOrManager || (isHead && (row.currentHolder.departmentId === user.departmentId || row.newHolder.departmentId === user.departmentId));
        const isPending = row.status === 'REQUESTED';

        return (
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => { setDetailTarget(row); setIsDetailOpen(true); }} aria-label={`Details of ${row.asset.assetTag}`}>Details</Button>
            {isPending && canReview && (
              <>
                <Button size="sm" variant="danger" onClick={() => handleRejectClick(row.id)} aria-label={`Decline ${row.asset.assetTag}`}>Decline</Button>
                <Button size="sm" variant="primary" disabled={approveMutation.isPending} onClick={() => handleApprove(row.id)} aria-label={`Approve ${row.asset.assetTag}`}>Approve</Button>
              </>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <DashboardLayout
      title="Transfer requests"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Allocations', path: '/allocations' }, { label: 'Transfer Requests' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        
        <AllocationTabs />

        {/* Informative info banner for Department Heads */}
        {isHead && (
          <div className="p-4 bg-success-soft border border-success-line text-success rounded-xl text-xs flex gap-3 items-start shadow-sm">
            <Info className="w-4 h-4 text-success shrink-0 mt-0.5" />
            <div>
              <span className="font-medium block">Department Head Review Enabled:</span>
              <span>You are authorized to approve or reject transfer requests where either the current holder or proposed target holder is within your department boundaries.</span>
            </div>
          </div>
        )}

        {/* Listings Table */}
        <div className="bg-surface border border-line rounded-card shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="p-6">
              <LoadingSkeleton rows={5} />
            </div>
          ) : (
            <DataTable
              columns={tableColumns}
              data={transfersData?.data || []}
              pagination={transfersData?.meta}
              onPageChange={(p) => setSearchParams({ page: String(p) })}
            />
          )}
        </div>

      </div>

      <Modal isOpen={isRejectOpen} onClose={() => setIsRejectOpen(false)} title="Decline this transfer?">
        <form onSubmit={handleRejectConfirm} className="space-y-4">
          <Textarea label="Reason" hint="The people involved will see this." required value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setIsRejectOpen(false)}>Close</Button>
            <Button type="submit" variant="danger" loading={rejectMutation.isPending} disabled={!rejectReason.trim()}>Decline transfer</Button>
          </div>
        </form>
      </Modal>

      {isDetailOpen && detailTarget && (
        <Modal isOpen onClose={() => setIsDetailOpen(false)} title={`Transfer of ${detailTarget.asset.name}`}>
          <Facts
            items={[
              ['Asset', <Link key="tag" to={`/assets/${detailTarget.assetId ?? detailTarget.asset.id}`} className="asset-tag">{detailTarget.asset.assetTag}</Link>],
              ['Status', humanize(detailTarget.status)],
              ['From', detailTarget.currentHolder.name],
              ['To', detailTarget.newHolder.name],
              ['Reason', detailTarget.reason || 'None given'],
              ['Declined because', detailTarget.status === 'REJECTED' && (detailTarget.rejectedReason || 'No reason given')],
              ['Approved by', detailTarget.status === 'COMPLETED' && detailTarget.approvedBy?.name],
            ]}
          />
        </Modal>
      )}

    </DashboardLayout>
  );
};

export default TransferRequests;
