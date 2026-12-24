import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { employeeLabel, fetchEmployees } from '../services/lookups';
import { fileUrl } from '../services/files';
import { humanize } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import Drawer from '../components/Drawer';
import StatusBadge from '../components/StatusBadge';
import { Plus, Search, UserCheck, X, Eye } from 'lucide-react';

export const MaintenanceBoard = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const queryClient = useQueryClient();

  const isAdminOrManager = user?.role === 'ADMIN' || user?.role === 'ASSET_MANAGER';
  
  // UI states
  const [searchParams] = useSearchParams();
  const [isRequestDrawerOpen, setIsRequestDrawerOpen] = useState(searchParams.get('new') === '1');
  const [isAssignDrawerOpen, setIsAssignDrawerOpen] = useState(false);
  const [isResolveModalOpen, setIsResolveModalOpen] = useState(false);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);

  // Search/Filters
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Dragging states
  const [draggedRequestId, setDraggedRequestId] = useState(null);
  const [dragOverColumn, setDragOverColumn] = useState(null);

  // Form states
  const [requestForm, setRequestForm] = useState({
    assetId: '',
    priority: 'MEDIUM',
    description: '',
    photo: '',
  });

  const [assignForm, setAssignForm] = useState({
    technicianId: '',
  });

  const [resolveForm, setResolveForm] = useState({
    resolutionNotes: '',
  });

  const [rejectReason, setRejectReason] = useState('');
  const [isRejectOpen, setIsRejectOpen] = useState(false);

  // Columns definition for Kanban
  const KANBAN_COLUMNS = [
    { id: 'PENDING', label: 'Pending Approval', color: 'border-warning-line bg-warning-soft' },
    { id: 'APPROVED', label: 'Approved', color: 'border-info-line bg-info-soft' },
    { id: 'TECHNICIAN_ASSIGNED', label: 'Technician Assigned', color: 'border-line bg-primary-light' },
    { id: 'IN_PROGRESS', label: 'In Progress', color: 'border-warning-line bg-warning-soft' },
    { id: 'RESOLVED', label: 'Resolved', color: 'border-success-line bg-success-soft' },
  ];

  // Queries
  // 1. Fetch Maintenance Requests
  const { data: requestsData, isLoading: isRequestsLoading } = useQuery({
    queryKey: ['maintenance', search, priorityFilter],
    queryFn: async () => {
      const params = { limit: 100, search, priority: priorityFilter };
      const res = await api.get('/api/maintenance', { params });
      return res.data.data;
    },
  });

  // 2. Fetch Assets for Dropdown
  const { data: assets } = useQuery({
    queryKey: ['assets-for-maintenance'],
    queryFn: async () => {
      const res = await api.get('/api/assets', { params: { limit: 200 } });
      return res.data.data;
    },
  });

  // 3. Fetch Technicians/Employees
  const { data: technicians } = useQuery({
    queryKey: ['lookup', 'employees'],
    queryFn: () => fetchEmployees(),
  });

  // Mutations
  const createRequestMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post('/api/maintenance', payload);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Maintenance request raised successfully!', 'success');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsRequestDrawerOpen(false);
      resetRequestForm();
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to submit maintenance request', 'error');
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }) => {
      const res = await api.patch(`/api/maintenance/${id}`, { status });
      return res.data.data;
    },
    onSuccess: (data) => {
      addToast(`Status updated to ${data.status.replace('_', ' ')}`, 'success');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Unauthorized or invalid status transition', 'error');
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.patch(`/api/maintenance/${id}/approve`);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Request approved. Asset is now Under Maintenance.', 'success');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
      if (selectedRequest) setIsDetailsOpen(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to approve', 'error');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async ({ id, reason }) => {
      const res = await api.patch(`/api/maintenance/${id}/reject`, { rejectedReason: reason });
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Maintenance request rejected', 'warning');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsRejectOpen(false);
      setRejectReason('');
      if (selectedRequest) setIsDetailsOpen(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to reject', 'error');
    },
  });

  const assignTechMutation = useMutation({
    mutationFn: async ({ id, technicianId }) => {
      const res = await api.patch(`/api/maintenance/${id}/assign-technician`, { technicianId });
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Technician assigned successfully!', 'success');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      setIsAssignDrawerOpen(false);
      setAssignForm({ technicianId: '' });
      if (selectedRequest) setIsDetailsOpen(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to assign technician', 'error');
    },
  });

  const startMutation = useMutation({
    mutationFn: async (id) => {
      const res = await api.patch(`/api/maintenance/${id}/start`);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Repair work started!', 'success');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      if (selectedRequest) setIsDetailsOpen(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to start maintenance', 'error');
    },
  });

  const resolveMutation = useMutation({
    mutationFn: async ({ id, resolutionNotes }) => {
      const res = await api.patch(`/api/maintenance/${id}/resolve`, { resolutionNotes });
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Repair resolved. The asset is back in use.', 'success');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
      setIsResolveModalOpen(false);
      setResolveForm({ resolutionNotes: '' });
      if (selectedRequest) setIsDetailsOpen(false);
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to resolve request', 'error');
    },
  });

  // Helpers
  const resetRequestForm = () => {
    setRequestForm({ assetId: '', priority: 'MEDIUM', description: '', photo: '' });
  };

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    if (!requestForm.assetId || !requestForm.description) {
      addToast('Asset and issue description are required', 'error');
      return;
    }
    createRequestMutation.mutate(requestForm);
  };

  // Drag and Drop implementation
  const handleDragStart = (e, id) => {
    setDraggedRequestId(id);
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e, colId) => {
    e.preventDefault();
    setDragOverColumn(colId);
  };

  const handleDrop = (e, targetStatus) => {
    e.preventDefault();
    const id = e.dataTransfer.getData('text/plain') || draggedRequestId;
    setDragOverColumn(null);

    if (id) {
      // Find request status to check if it's actually changing
      const req = requestsData?.find(r => r.id === id);
      if (req && req.status !== targetStatus) {
        // Enforce transition validations or handle approvals separately
        if (targetStatus === 'APPROVED' && req.status === 'PENDING') {
          approveMutation.mutate(id);
        } else if (targetStatus === 'RESOLVED' && req.status === 'IN_PROGRESS') {
          setSelectedRequest(req);
          setIsResolveModalOpen(true);
        } else if (targetStatus === 'IN_PROGRESS' && req.status === 'TECHNICIAN_ASSIGNED') {
          startMutation.mutate(id);
        } else if (targetStatus === 'TECHNICIAN_ASSIGNED' && req.status === 'APPROVED') {
          setSelectedRequest(req);
          setIsAssignDrawerOpen(true);
        } else {
          updateStatusMutation.mutate({ id, status: targetStatus });
        }
      }
    }
    setDraggedRequestId(null);
  };

  const getPriorityBadgeType = (priority) => {
    switch (priority) {
      case 'CRITICAL': return 'danger';
      case 'HIGH': return 'warning';
      case 'MEDIUM': return 'info';
      case 'LOW':
      default:
        return 'neutral';
    }
  };

  return (
    <DashboardLayout
      title="Maintenance"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Maintenance' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        
        {/* Top filter dashboard banner */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex-1 max-w-lg">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted" />
              <input
                type="text"
                placeholder="Search issues, asset tags, asset name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-line rounded-lg text-xs bg-surface focus-ring"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="All Priorities"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="px-3 py-2 border border-line rounded-lg text-xs font-semibold bg-surface text-fg focus-ring"
            >
              <option value="">All Priorities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>

            <button
              onClick={() => { resetRequestForm(); setIsRequestDrawerOpen(true); }}
              className="px-4 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-medium rounded-lg flex items-center gap-2 shadow"
            >
              <Plus className="w-4 h-4" />
              Report a problem
            </button>
          </div>
        </div>

        {/* Kanban Columns */}
        {isRequestsLoading ? (
          <div className="py-20 text-center text-xs text-muted">Loading maintenance board...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 overflow-x-auto min-h-[600px] items-start pb-10">
            {KANBAN_COLUMNS.map((col) => {
              const colRequests = requestsData?.filter(r => r.status === col.id) || [];
              const isOver = dragOverColumn === col.id;
              return (
                <div
                  key={col.id}
                  onDragOver={(e) => handleDragOver(e, col.id)}
                  onDragLeave={() => setDragOverColumn(null)}
                  onDrop={(e) => handleDrop(e, col.id)}
                  className={`flex flex-col border border-dashed border-line rounded-card p-3 min-h-[500px] w-full transition-all ${
                    isOver ? 'bg-primary-light/50 border-primary scale-[1.01]' : 'bg-surface'
                  }`}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between pb-3 border-b border-line mb-3 px-1">
                    <span className="text-xs font-medium text-fg">{col.label}</span>
                    <span className="text-xs font-semibold bg-sunken text-muted rounded-full px-2 py-0.5">
                      {colRequests.length}
                    </span>
                  </div>

                  {/* Cards list */}
                  <div className="flex-1 space-y-3 overflow-y-auto max-h-[700px] p-0.5">
                    {colRequests.length === 0 ? (
                      <div className="h-full flex items-center justify-center py-10">
                        <span className="text-xs text-muted italic">Drag cards here</span>
                      </div>
                    ) : (
                      colRequests.map((req) => (
                        <div
                          key={req.id}
                          draggable
                          onDragStart={(e) => handleDragStart(e, req.id)}
                          className="bg-surface border border-line hover:border-primary rounded-xl p-4 shadow-sm hover:shadow cursor-grab active:cursor-grabbing transition-all space-y-3 relative group"
                        >
                          {/* Card details */}
                          <div className="space-y-1">
                            <div className="flex justify-between items-start gap-2">
                              <span className="asset-tag">
                                {req.asset.assetTag}
                              </span>
                              <StatusBadge type={getPriorityBadgeType(req.priority)} label={req.priority} />
                            </div>
                            <h4 className="font-medium text-xs text-fg pt-1 line-clamp-1">{req.asset.name}</h4>
                            <p className="text-xs text-muted line-clamp-2">{req.description}</p>
                          </div>

                          <div className="border-t border-line pt-2 flex items-center justify-between text-xs text-muted">
                            <span>Raised by: {req.raisedBy.name.split(' ')[0]}</span>
                            <button
                              onClick={() => { setSelectedRequest(req); setIsDetailsOpen(true); }}
                              className="p-1 hover:bg-sunken rounded text-primary opacity-0 group-hover:opacity-100 transition-opacity"
                              title="View details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

      </div>

      {/* Report a problem Drawer */}
      <Drawer
        isOpen={isRequestDrawerOpen}
        onClose={() => { setIsRequestDrawerOpen(false); resetRequestForm(); }}
        title="Raise Maintenance Request"
      >
        <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 text-xs pb-20">
          <div>
            <label htmlFor="maintenanceboard-1" className="block font-medium text-muted mb-1.5">Select Asset *</label>
            <select id="maintenanceboard-1"
              value={requestForm.assetId}
              onChange={(e) => setRequestForm(prev => ({ ...prev, assetId: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring text-fg font-semibold"
              required
            >
              <option value="">Choose Asset</option>
              {assets?.map(ass => (
                <option key={ass.id} value={ass.id}>
                  {ass.name} ({ass.assetTag}) - {humanize(ass.status)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="maintenanceboard-2" className="block font-medium text-muted mb-1.5">Priority *</label>
            <select id="maintenanceboard-2"
              value={requestForm.priority}
              onChange={(e) => setRequestForm(prev => ({ ...prev, priority: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring text-fg font-semibold"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>

          <div>
            <label htmlFor="maintenanceboard-3" className="block font-medium text-muted mb-1.5">Explain the Issue *</label>
            <textarea id="maintenanceboard-3"
              rows="4"
              placeholder="Describe the failure or repair needed..."
              value={requestForm.description}
              onChange={(e) => setRequestForm(prev => ({ ...prev, description: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
              required
            ></textarea>
          </div>

          <div>
            <label htmlFor="maintenanceboard-4" className="block font-medium text-muted mb-1.5">Attach Photo URL</label>
            <input id="maintenanceboard-4"
              type="text"
              placeholder="http://example.com/asset-photo.jpg"
              value={requestForm.photo}
              onChange={(e) => setRequestForm(prev => ({ ...prev, photo: e.target.value }))}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring"
            />
          </div>

          <div className="absolute bottom-0 right-0 max-w-md w-full bg-surface border-t border-line p-4 flex gap-3 z-10 shrink-0">
            <button
              type="button"
              onClick={() => setIsRequestDrawerOpen(false)}
              className="flex-1 py-2.5 border border-line text-fg hover:bg-sunken text-sm font-medium rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createRequestMutation.isPending}
              className="flex-1 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 shadow"
            >
              {createRequestMutation.isPending && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
              Report a problem
            </button>
          </div>
        </form>
      </Drawer>

      {/* Assign Technician Drawer */}
      <Drawer
        isOpen={isAssignDrawerOpen}
        onClose={() => { setIsAssignDrawerOpen(false); setAssignForm({ technicianId: '' }); }}
        title="Assign Technician"
      >
        <form onSubmit={(e) => {
          e.preventDefault();
          if (!assignForm.technicianId) return;
          assignTechMutation.mutate({ id: selectedRequest.id, technicianId: assignForm.technicianId });
        }} className="p-6 space-y-4 text-xs pb-20">
          <div>
            <label htmlFor="maintenanceboard-5" className="block font-medium text-muted mb-1.5">Select technician *</label>
            <select id="maintenanceboard-5"
              value={assignForm.technicianId}
              onChange={(e) => setAssignForm({ technicianId: e.target.value })}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-sm focus-ring text-fg font-semibold"
              required
            >
              <option value="">Choose Employee</option>
              {technicians?.map(tech => (
                <option key={tech.uuid} value={tech.uuid}>
                  {employeeLabel(tech)}
                </option>
              ))}
            </select>
          </div>

          <div className="absolute bottom-0 right-0 max-w-md w-full bg-surface border-t border-line p-4 flex gap-3 z-10 shrink-0">
            <button
              type="button"
              onClick={() => setIsAssignDrawerOpen(false)}
              className="flex-1 py-2.5 border border-line text-fg hover:bg-sunken text-sm font-medium rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={assignTechMutation.isPending}
              className="flex-1 py-2.5 bg-primary hover:bg-primary-hover text-white text-xs font-medium rounded-lg flex items-center justify-center gap-1.5"
            >
              {assignTechMutation.isPending && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
              Assign Tech
            </button>
          </div>
        </form>
      </Drawer>

      {/* Resolution Notes Modal */}
      {isResolveModalOpen && selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setIsResolveModalOpen(false)}></div>
          <div className="relative bg-surface border border-line rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in">
            <h3 className="text-sm font-semibold text-fg">Resolve Maintenance request</h3>
            <p className="text-xs text-muted">Provide repair/resolution details before marking as resolved.</p>

            <form onSubmit={(e) => {
              e.preventDefault();
              if (!resolveForm.resolutionNotes.trim()) return;
              resolveMutation.mutate({ id: selectedRequest.id, resolutionNotes: resolveForm.resolutionNotes });
            }} className="space-y-3">
              <textarea
                rows="3"
                placeholder="Specify what was fixed, parts replaced, etc."
                value={resolveForm.resolutionNotes}
                onChange={(e) => setResolveForm({ resolutionNotes: e.target.value })}
                className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-xs focus-ring"
                required
              ></textarea>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsResolveModalOpen(false)}
                  className="flex-1 py-2 border border-line rounded-lg text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={resolveMutation.isPending}
                  className="flex-1 py-2 bg-success hover:bg-success text-surface rounded-lg text-xs font-medium flex items-center justify-center gap-1.5"
                >
                  {resolveMutation.isPending && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                  Resolve Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Details & Action Modal */}
      {isDetailsOpen && selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setIsDetailsOpen(false)}></div>
          <div className="relative bg-surface border border-line rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-start">
              <div className="space-y-1">
                <span className="asset-tag">
                  {selectedRequest.asset.assetTag}
                </span>
                <h3 className="text-sm font-semibold text-fg">{selectedRequest.asset.name}</h3>
              </div>
              <button onClick={() => setIsDetailsOpen(false)} className="p-1 hover:bg-sunken rounded-md text-muted">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Photos */}
            {selectedRequest.photo && (
              <img src={fileUrl(selectedRequest.photo)} className="w-full h-40 object-cover rounded-xl border border-line" alt="Asset Fail details" />
            )}

            {/* Info panel */}
            <div className="bg-canvas border border-line rounded-xl p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">Raised By:</span>
                <span className="font-medium text-fg">{selectedRequest.raisedBy.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Priority:</span>
                <span className="font-medium"><StatusBadge type={getPriorityBadgeType(selectedRequest.priority)} label={selectedRequest.priority} /></span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Status:</span>
                <span className="font-medium text-primary">{selectedRequest.status.replace('_', ' ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Technician:</span>
                <span className="font-medium text-fg">{selectedRequest.technician?.name || 'Unassigned'}</span>
              </div>
              {selectedRequest.description && (
                <div className="border-t border-line pt-2 mt-2">
                  <span className="text-muted block font-medium mb-1">Issue Details:</span>
                  <span className="text-fg block italic font-semibold">"{selectedRequest.description}"</span>
                </div>
              )}
              {selectedRequest.resolutionNotes && (
                <div className="border-t border-line pt-2 mt-2 bg-success-soft p-2 rounded-lg border">
                  <span className="text-success block font-medium mb-0.5">Resolution Notes:</span>
                  <span className="text-fg block font-semibold">{selectedRequest.resolutionNotes}</span>
                </div>
              )}
            </div>

            {/* Transition Actions */}
            <div className="flex flex-wrap gap-2 pt-2">
              {isAdminOrManager && selectedRequest.status === 'PENDING' && (
                <>
                  <button
                    onClick={() => approveMutation.mutate(selectedRequest.id)}
                    className="flex-1 py-2 bg-success hover:bg-success text-surface rounded-lg text-xs font-medium transition-colors"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => setIsRejectOpen(true)}
                    className="flex-1 py-2 bg-danger-soft hover:bg-danger-soft text-danger border border-danger-line rounded-lg text-xs font-medium transition-colors"
                  >
                    Reject
                  </button>
                </>
              )}

              {isAdminOrManager && ['APPROVED', 'TECHNICIAN_ASSIGNED'].includes(selectedRequest.status) && (
                <button
                  onClick={() => { setIsDetailsOpen(false); setIsAssignDrawerOpen(true); }}
                  className="flex-1 py-2 bg-primary text-white rounded-lg text-xs font-medium hover:bg-primary-hover transition-colors flex items-center justify-center gap-1"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {selectedRequest.technicianId ? 'Reassign Tech' : 'Assign Tech'}
                </button>
              )}

              {selectedRequest.status === 'TECHNICIAN_ASSIGNED' && (selectedRequest.technicianId === user.uuid || isAdminOrManager) && (
                <button
                  onClick={() => startMutation.mutate(selectedRequest.id)}
                  className="flex-1 py-2 bg-warning hover:bg-warning text-surface rounded-lg text-xs font-medium transition-colors"
                >
                  Start Work
                </button>
              )}

              {selectedRequest.status === 'IN_PROGRESS' && (selectedRequest.technicianId === user.uuid || isAdminOrManager) && (
                <button
                  onClick={() => { setIsDetailsOpen(false); setIsResolveModalOpen(true); }}
                  className="flex-1 py-2 bg-success hover:bg-success text-surface rounded-lg text-xs font-medium transition-colors"
                >
                  Resolve
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {isRejectOpen && selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/40" onClick={() => setIsRejectOpen(false)}></div>
          <div className="relative bg-surface border border-line rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 animate-scale-in">
            <h3 className="text-sm font-semibold text-fg">Reject request</h3>
            <textarea
              rows="3"
              placeholder="Specify rejection details..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full px-3 py-2 bg-surface border border-line rounded-lg text-xs focus-ring"
              required
            ></textarea>
            <div className="flex gap-2">
              <button onClick={() => setIsRejectOpen(false)} className="flex-1 py-2 border rounded-lg text-xs">Cancel</button>
              <button
                onClick={() => rejectMutation.mutate({ id: selectedRequest.id, reason: rejectReason })}
                className="flex-1 py-2 bg-danger text-surface rounded-lg text-xs font-medium"
              >
                Reject Request
              </button>
            </div>
          </div>
        </div>
      )}

    </DashboardLayout>
  );
};

export default MaintenanceBoard;
