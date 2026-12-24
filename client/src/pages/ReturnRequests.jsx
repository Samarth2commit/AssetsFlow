import { Button, Facts, Modal, Textarea } from '../components/ui';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { fileUrl } from '../services/files';

import AllocationTabs from '../components/AllocationTabs';
import { humanize } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

import { Eye, AlertTriangle } from 'lucide-react';

export const ReturnRequests = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parseInt(searchParams.get('page')) || 1;

  // Review states
  const [isReviewOpen, setIsReviewOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);

  const isAdminOrManager = user?.role === 'ADMIN' || user?.role === 'ASSET_MANAGER';

  // Fetch Return Requests
  const { data: returnsData, isLoading } = useQuery({
    queryKey: ['return-requests', page],
    queryFn: async () => {
      const res = await api.get('/api/allocations/returns', { params: { page, limit: 10 } });
      return res.data;
    },
  });

  // Approve Mutation
  const approveMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.patch(`/api/allocations/returns/${id}/approve`);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Return request approved. Asset status synchronized and allocation closed.', 'success');
      queryClient.invalidateQueries({ queryKey: ['return-requests'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsReviewOpen(false);
      setReviewTarget(null);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to approve return request', 'error');
    },
  });

  // Reject Mutation
  const rejectMutation = useMutation({
    mutationFn: async ({ id, reason }) => {
      const res = await api.patch(`/api/allocations/returns/${id}/reject`, { rejectedReason: reason });
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Return request rejected successfully.', 'success');
      queryClient.invalidateQueries({ queryKey: ['return-requests'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsReviewOpen(false);
      setReviewTarget(null);
      setRejectReason('');
      setShowRejectForm(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to reject return request', 'error');
    },
  });

  const handleApprove = (id) => {
    approveMutation.mutate(id);
  };

  const handleRejectSubmit = (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) {
      addToast('Please provide a rejection reason', 'error');
      return;
    }
    rejectMutation.mutate({ id: reviewTarget.id, reason: rejectReason.trim() });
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
      header: 'Requested By',
      accessor: (row) => (
        <div>
          <span className="font-semibold block text-fg">{row.requestedBy.name}</span>
          <span className="text-xs text-muted block">{row.requestedBy.email}</span>
        </div>
      ),
    },
    {
      header: 'Condition Recorded',
      accessor: (row) => {
        let textClass = 'text-success font-medium';
        if (row.condition === 'DAMAGED' || row.condition === 'NEEDS_REPAIR') {
          textClass = 'text-danger font-medium flex items-center gap-1';
        }
        return (
          <span className={textClass}>
            {(row.condition === 'DAMAGED' || row.condition === 'NEEDS_REPAIR') && (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            {row.condition}
          </span>
        );
      },
    },
    {
      header: 'Status',
      accessor: (row) => {
        let type = 'neutral';
        if (row.status === 'APPROVED') type = 'success';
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
        const isPending = row.status === 'REQUESTED';
        return (
          <button
            onClick={() => {
              setReviewTarget(row);
              setIsReviewOpen(true);
              setShowRejectForm(false);
              setRejectReason('');
            }}
            className="p-1.5 bg-sunken border border-line hover:bg-sunken rounded-lg text-muted flex items-center gap-1 text-xs"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{isPending && isAdminOrManager ? 'Review & Resolve' : 'Details'}</span>
          </button>
        );
      },
    },
  ];

  return (
    <DashboardLayout
      title="Return requests"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Allocations', path: '/allocations' }, { label: 'Return Requests' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        
        <AllocationTabs />

        {/* Listings Table */}
        <div className="bg-surface border border-line rounded-card shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="p-6">
              <LoadingSkeleton rows={5} />
            </div>
          ) : (
            <DataTable
              columns={tableColumns}
              data={returnsData?.data || []}
              pagination={returnsData?.meta}
              onPageChange={(p) => setSearchParams({ page: String(p) })}
            />
          )}
        </div>

      </div>

      {isReviewOpen && reviewTarget && (
        <Modal
          isOpen
          onClose={() => setIsReviewOpen(false)}
          title={`Return of ${reviewTarget.asset.name}`}
          footer={reviewTarget.status === 'REQUESTED' && isAdminOrManager && !showRejectForm && (
            <>
              <Button variant="danger" onClick={() => setShowRejectForm(true)}>Decline</Button>
              <Button variant="primary" loading={approveMutation.isPending} onClick={() => handleApprove(reviewTarget.id)}>Accept return</Button>
            </>
          )}
        >
          <div className="space-y-4">
            <Facts
              items={[
                ['Asset', <Link key="tag" to={`/assets/${reviewTarget.assetId ?? reviewTarget.asset.id}`} className="asset-tag">{reviewTarget.asset.assetTag}</Link>],
                ['Returned by', reviewTarget.requestedBy.name],
                ['Condition', humanize(reviewTarget.condition)],
                ['Notes', reviewTarget.notes || 'None'],
                ['Declined because', reviewTarget.status === 'REJECTED' && (reviewTarget.rejectedReason || 'No reason given')],
              ]}
            />
            {reviewTarget.photoUrl && (
              <a href={fileUrl(reviewTarget.photoUrl)} target="_blank" rel="noreferrer" className="block">
                <img src={fileUrl(reviewTarget.photoUrl)} alt="Condition on return. Opens full size." className="max-h-60 w-full rounded-control border border-line bg-sunken object-contain" />
              </a>
            )}
            {showRejectForm && (
              <form onSubmit={handleRejectSubmit} className="space-y-4 border-t border-line pt-4">
                <Textarea label="Reason" hint="The person returning it will see this." required value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                <div className="flex justify-end gap-2">
                  <Button onClick={() => setShowRejectForm(false)}>Back</Button>
                  <Button type="submit" variant="danger" loading={rejectMutation.isPending} disabled={!rejectReason.trim()}>Decline return</Button>
                </div>
              </form>
            )}
          </div>
        </Modal>
      )}

    </DashboardLayout>
  );
};

export default ReturnRequests;
