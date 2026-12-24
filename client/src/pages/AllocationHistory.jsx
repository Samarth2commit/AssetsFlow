import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../services/api';

import AllocationTabs from '../components/AllocationTabs';
import DashboardLayout from '../layouts/DashboardLayout';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

import { History, FileClock } from 'lucide-react';

export const AllocationHistory = () => {
  const { user } = useAuth();

  // Fetch chronological allocation timeline events
  const { data: historyEvents, isLoading } = useQuery({
    queryKey: ['allocation-history-events'],
    queryFn: async () => {
      const res = await api.get('/api/allocations/history');
      return res.data.data;
    },
  });

  const getEventStyles = (type) => {
    switch (type) {
      case 'ALLOCATED':
        return { bg: 'bg-success-soft border-success-line', text: 'text-success font-medium', label: 'Allocated' };
      case 'TRANSFER_REQUESTED':
        return { bg: 'bg-warning-soft border-warning-line', text: 'text-warning font-semibold', label: 'Transfer Requested' };
      case 'TRANSFER_APPROVED':
        return { bg: 'bg-success-soft border-success-line', text: 'text-success font-medium', label: 'Transfer Approved' };
      case 'TRANSFER_REJECTED':
        return { bg: 'bg-danger-soft border-danger-line', text: 'text-danger font-semibold', label: 'Transfer Rejected' };
      case 'RETURN_REQUESTED':
        return { bg: 'bg-warning-soft border-warning-line', text: 'text-warning font-semibold', label: 'Return Requested' };
      case 'RETURN_APPROVED':
        return { bg: 'bg-info-soft border-info-line', text: 'text-info font-medium', label: 'Return Approved' };
      case 'RETURN_REJECTED':
        return { bg: 'bg-danger-soft border-danger-line', text: 'text-danger font-semibold', label: 'Return Rejected' };
      case 'OVERDUE_FLAGGED':
        return { bg: 'bg-danger-soft border-danger-line', text: 'text-danger font-semibold', label: 'Overdue Flagged' };
      default:
        return { bg: 'bg-sunken border-line', text: 'text-muted', label: 'Activity Event' };
    }
  };

  return (
    <DashboardLayout
      title="Allocation history"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Allocations', path: '/allocations' }, { label: 'Allocation History' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        
        <AllocationTabs />

        {/* History Timeline */}
        <div className="bg-surface border border-line rounded-card p-6 md:p-8 shadow-sm space-y-6">
          <h3 className="text-base font-medium text-fg flex items-center gap-2">
            <FileClock className="w-5 h-5 text-primary" />
            <span>Everything that changed hands</span>
          </h3>

          {isLoading ? (
            <LoadingSkeleton rows={5} />
          ) : !historyEvents || historyEvents.length === 0 ? (
            <div className="text-center py-12 text-muted">
              <History className="w-12 h-12 mx-auto mb-3 text-muted stroke-1" />
              <p className="text-sm font-semibold">No timeline events recorded yet.</p>
            </div>
          ) : (
            <div className="relative border-l-2 border-line ml-3 md:ml-4 pl-6 space-y-6">
              {historyEvents.map((evt) => {
                const styles = getEventStyles(evt.eventType);
                return (
                  <div key={evt.id} className="relative group text-xs text-muted">
                    {/* Timeline bullet dot */}
                    <div className="absolute -left-[31px] top-1.5 w-4.5 h-4.5 rounded-full bg-surface border-2 border-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                      <div className="w-1.5 h-1.5 rounded-full bg-primary"></div>
                    </div>

                    {/* Timeline event box card */}
                    <div className="border border-line rounded-xl p-4 space-y-2 shadow-sm bg-surface hover:border-primary/30 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 border text-xs rounded-md ${styles.bg} ${styles.text}`}>
                            {styles.label}
                          </span>
                          <span className="font-medium text-fg">
                            {evt.asset.name} ({evt.asset.assetTag})
                          </span>
                        </div>
                        <span className="font-semibold text-xs text-muted">
                          {new Date(evt.createdAt).toLocaleString()}
                        </span>
                      </div>

                      {/* Event Details Description */}
                      <div className="space-y-1.5 pl-1.5 border-l-2 border-primary/20">
                        <div>
                          <span className="font-semibold">Action Performed By:</span>{' '}
                          <span className="text-fg font-medium">{evt.actor.name}</span>{' '}
                          <span className="text-xs bg-sunken text-muted px-1 py-0.2 rounded font-mono">{evt.actor.role}</span>
                        </div>
                        {evt.allocation?.employee && (
                          <div>
                            <span className="font-semibold">Target Allocation Holder:</span>{' '}
                            <span className="text-fg font-medium">{evt.allocation.employee.name}</span>
                          </div>
                        )}
                        {evt.metadata && (
                          <div className="bg-canvas border border-line p-2 rounded-lg mt-1 space-y-0.5 text-xs">
                            {evt.metadata.fromHolder && (
                              <div>
                                <span className="font-semibold">From Holder:</span>{' '}
                                <span className="text-fg">{evt.metadata.fromHolder}</span>
                              </div>
                            )}
                            {evt.metadata.toHolder && (
                              <div>
                                <span className="font-semibold">To Proposed Holder:</span>{' '}
                                <span className="text-primary font-medium">{evt.metadata.toHolder}</span>
                              </div>
                            )}
                            {evt.metadata.condition && (
                              <div>
                                <span className="font-semibold">Inspection Condition:</span>{' '}
                                <span className="text-fg font-medium">{evt.metadata.condition}</span>
                              </div>
                            )}
                            {evt.metadata.rejectedReason && (
                              <div>
                                <span className="font-semibold text-danger">Rejection Reason:</span>{' '}
                                <span className="text-danger">{evt.metadata.rejectedReason}</span>
                              </div>
                            )}
                            {evt.metadata.notes && (
                              <div>
                                <span className="font-semibold">Remarks/Notes:</span>{' '}
                                <span className="text-fg italic">"{evt.metadata.notes}"</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      </div>
    </DashboardLayout>
  );
};

export default AllocationHistory;
