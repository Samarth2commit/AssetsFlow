import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { fileUrl } from '../services/files';

import AllocationTabs from '../components/AllocationTabs';
import DashboardLayout from '../layouts/DashboardLayout';
import DataTable from '../components/DataTable';
import StatusBadge from '../components/StatusBadge';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

import { Check, X, Eye, Image as ImageIcon, AlertTriangle } from 'lucide-react';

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

      {/* Review Modal Dialog */}
      {isReviewOpen && reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setIsReviewOpen(false)}></div>
          <div className="relative bg-surface border border-line rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in text-xs max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-medium text-fg">
              Return Request Review
            </h3>

            <div className="divide-y divide-line text-muted">
              <div className="py-2.5 flex justify-between">
                <span className="font-semibold">Asset:</span>
                <span className="font-medium text-fg">{reviewTarget.asset.name} ({reviewTarget.asset.assetTag})</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="font-semibold">Requested By:</span>
                <span>{reviewTarget.requestedBy.name}</span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="font-semibold">Condition Reported:</span>
                <span className={`font-medium ${reviewTarget.condition === 'GOOD' || reviewTarget.condition === 'EXCELLENT' ? 'text-success' : 'text-danger'}`}>
                  {reviewTarget.condition}
                </span>
              </div>
              <div className="py-2.5 flex flex-col gap-1">
                <span className="font-semibold block">Employee Return Notes:</span>
                <div className="bg-canvas border border-line p-2.5 rounded-lg text-fg">
                  {reviewTarget.notes || 'No notes provided.'}
                </div>
              </div>

              {reviewTarget.photoUrl && (
                <div className="py-2.5 space-y-1.5">
                  <span className="font-semibold block">Inspection Attachment Photo:</span>
                  <a
                    href={fileUrl(reviewTarget.photoUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium"
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>View Full Image Attachment</span>
                  </a>
                  <div className="border border-line rounded-lg overflow-hidden max-h-48 flex justify-center bg-sunken">
                    <img
                      src={fileUrl(reviewTarget.photoUrl)}
                      alt="Inspection attachment"
                      className="object-contain max-h-full"
                    />
                  </div>
                </div>
              )}

              {reviewTarget.status === 'REJECTED' && (
                <div className="py-2.5 flex flex-col gap-1">
                  <span className="font-semibold text-danger block">Rejection Reason:</span>
                  <div className="bg-danger-soft border border-danger-line p-2.5 rounded-lg text-danger">
                    {reviewTarget.rejectedReason || 'No remarks specified.'}
                  </div>
                </div>
              )}
            </div>

            {/* Review actions form */}
            {reviewTarget.status === 'REQUESTED' && isAdminOrManager && (
              <div className="pt-2 border-t border-line space-y-3">
                {!showRejectForm ? (
                  <div className="flex gap-3">
                    <button
                      onClick={() => handleApprove(reviewTarget.id)}
                      disabled={approveMutation.isPending}
                      className="flex-1 py-2 bg-success hover:bg-success text-surface font-medium rounded-lg text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4" />
                      <span>Approve Return</span>
                    </button>
                    <button
                      onClick={() => setShowRejectForm(true)}
                      className="flex-1 py-2 bg-danger hover:bg-danger text-surface font-medium rounded-lg text-sm transition-colors flex items-center justify-center gap-2"
                    >
                      <X className="w-4 h-4" />
                      <span>Reject Return</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleRejectSubmit} className="space-y-3">
                    <div>
                      <label htmlFor="returnrequests-1" className="block font-medium text-muted mb-1.5">Rejection Reason *</label>
                      <textarea id="returnrequests-1"
                        rows="2"
                        placeholder="Specify rejection details or info needed..."
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
                        required
                      ></textarea>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRejectForm(false)}
                        className="flex-1 py-2 border border-line text-fg font-medium rounded-lg text-xs"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        disabled={!rejectReason.trim() || rejectMutation.isPending}
                        className="flex-1 py-2 bg-danger hover:bg-danger text-surface font-medium rounded-lg text-xs disabled:opacity-50"
                      >
                        Confirm Rejection
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={() => setIsReviewOpen(false)}
                className="w-full py-2 bg-canvas hover:bg-sunken border border-line text-fg text-sm font-medium rounded-lg transition-colors"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      )}

    </DashboardLayout>
  );
};

export default ReturnRequests;
