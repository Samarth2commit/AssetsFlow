import { Badge, Button, Facts, Input, Modal, Textarea } from '../components/ui';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { employeeLabel, fetchEmployees } from '../services/lookups';
import { fileUrl } from '../services/files';
import { formatDate, humanize, REPAIR_TONES } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import Drawer from '../components/Drawer';
import StatusBadge from '../components/StatusBadge';
import { CalendarClock, Plus, Search, UserCheck } from 'lucide-react';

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
    repairCost: '',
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
    mutationFn: async ({ id, ...result }) => {
      const res = await api.patch(`/api/maintenance/${id}/resolve`, result);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Repair resolved. The asset is back in use.', 'success');
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      queryClient.invalidateQueries({ queryKey: ['assets'] });
      setIsResolveModalOpen(false);
      setResolveForm({ resolutionNotes: '', repairCost: '' });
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

  const canWorkOn = (request) => isAdminOrManager || request.technicianId === user.uuid;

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
                className="control h-10 pl-9"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:shrink-0">
            <select
              aria-label="All Priorities"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="control h-10 !w-auto"
            >
              <option value="">All Priorities</option>
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>

            {isAdminOrManager && <Button icon={CalendarClock} to="/maintenance/schedules">Planned service</Button>}
            <Button
              onClick={() => { resetRequestForm(); setIsRequestDrawerOpen(true); }}
              variant="primary"
            >
              <Plus className="w-4 h-4" />
              Report a problem
            </Button>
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
                            <div className="flex flex-wrap justify-between items-start gap-2">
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
                            <Button size="sm" onClick={() => { setSelectedRequest(req); setIsDetailsOpen(true); }} aria-label={`Open ${req.asset.assetTag}, ${req.asset.name}`}>Open</Button>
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
        title="Report a problem"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-sm">
          <div>
            <label htmlFor="maintenanceboard-1" className="block font-medium text-muted mb-1.5">Asset *</label>
            <select id="maintenanceboard-1"
              value={requestForm.assetId}
              onChange={(e) => setRequestForm(prev => ({ ...prev, assetId: e.target.value }))}
              className="control h-10"
              required
            >
              <option value="">Choose Asset</option>
              {[['Yours', true], ['All others', false]].map(([label, isMine]) => {
                const options = assets?.filter((ass) => (ass.allocatedTo?.uuid === user.uuid) === isMine) ?? [];
                return options.length > 0 && (
                  <optgroup key={label} label={label}>
                    {options.map((ass) => (
                      <option key={ass.id} value={ass.id}>
                        {ass.name} ({ass.assetTag}) - {humanize(ass.status)}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          <div>
            <label htmlFor="maintenanceboard-2" className="block font-medium text-muted mb-1.5">Priority *</label>
            <select id="maintenanceboard-2"
              value={requestForm.priority}
              onChange={(e) => setRequestForm(prev => ({ ...prev, priority: e.target.value }))}
              className="control h-10"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </div>

          <div>
            <label htmlFor="maintenanceboard-3" className="block font-medium text-muted mb-1.5">What is wrong? *</label>
            <textarea id="maintenanceboard-3"
              rows="4"
              placeholder="Describe the failure or repair needed..."
              value={requestForm.description}
              onChange={(e) => setRequestForm(prev => ({ ...prev, description: e.target.value }))}
              className="control py-2"
              required
            ></textarea>
          </div>

          {!user.demo && (
            <div>
              <label htmlFor="maintenanceboard-4" className="block font-medium text-muted mb-1.5">Photo link (optional)</label>
              <input id="maintenanceboard-4"
                type="text"
                placeholder="http://example.com/asset-photo.jpg"
                value={requestForm.photo}
                onChange={(e) => setRequestForm(prev => ({ ...prev, photo: e.target.value }))}
                className="control h-10"
              />
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsRequestDrawerOpen(false)}
              className="flex-1 py-2.5 border border-line text-fg hover:bg-sunken text-sm font-medium rounded-lg"
            >
              Cancel
            </button>
            <Button
              type="submit"
              disabled={createRequestMutation.isPending}
              variant="primary" className="flex-1"
            >
              {createRequestMutation.isPending && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
              Report a problem
            </Button>
          </div>
        </form>
      </Drawer>

      {/* Assign Technician Drawer */}
      <Drawer
        isOpen={isAssignDrawerOpen}
        onClose={() => { setIsAssignDrawerOpen(false); setAssignForm({ technicianId: '' }); }}
        title="Assign a technician"
      >
        <form onSubmit={(e) => {
          e.preventDefault();
          if (!assignForm.technicianId) return;
          assignTechMutation.mutate({ id: selectedRequest.id, technicianId: assignForm.technicianId });
        }} className="space-y-4 text-sm">
          <div>
            <label htmlFor="maintenanceboard-5" className="block font-medium text-muted mb-1.5">Select technician *</label>
            <select id="maintenanceboard-5"
              value={assignForm.technicianId}
              onChange={(e) => setAssignForm({ technicianId: e.target.value })}
              className="control h-10"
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

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsAssignDrawerOpen(false)}
              className="flex-1 py-2.5 border border-line text-fg hover:bg-sunken text-sm font-medium rounded-lg"
            >
              Cancel
            </button>
            <Button
              type="submit"
              disabled={assignTechMutation.isPending}
              variant="primary" className="flex-1"
            >
              {assignTechMutation.isPending && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
              Assign Tech
            </Button>
          </div>
        </form>
      </Drawer>

      <Modal isOpen={isResolveModalOpen && Boolean(selectedRequest)} onClose={() => setIsResolveModalOpen(false)} title="Finish the repair">
        <form
          onSubmit={(e) => { e.preventDefault(); resolveMutation.mutate({ id: selectedRequest.id, resolutionNotes: resolveForm.resolutionNotes.trim(), repairCost: resolveForm.repairCost }); }}
          className="space-y-4"
        >
          <Textarea label="What was done" hint="For example what was fixed or which parts were replaced." required value={resolveForm.resolutionNotes} onChange={(e) => setResolveForm({ ...resolveForm, resolutionNotes: e.target.value })} />
          <Input label="Repair cost" type="number" min="0" step="0.01" hint="Leave empty if you do not know it." value={resolveForm.repairCost} onChange={(e) => setResolveForm({ ...resolveForm, repairCost: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setIsResolveModalOpen(false)}>Close</Button>
            <Button type="submit" variant="primary" loading={resolveMutation.isPending}>Mark as resolved</Button>
          </div>
        </form>
      </Modal>

      {isDetailsOpen && selectedRequest && (
        <Modal
          isOpen
          onClose={() => setIsDetailsOpen(false)}
          title={selectedRequest.asset.name}
          footer={(
            <>
              {isAdminOrManager && selectedRequest.status === 'PENDING' && (
                <>
                  <Button variant="danger" onClick={() => setIsRejectOpen(true)}>Decline</Button>
                  <Button variant="primary" loading={approveMutation.isPending} onClick={() => approveMutation.mutate(selectedRequest.id)}>Approve repair</Button>
                </>
              )}
              {isAdminOrManager && ['APPROVED', 'TECHNICIAN_ASSIGNED'].includes(selectedRequest.status) && (
                <Button variant={selectedRequest.technicianId ? 'secondary' : 'primary'} icon={UserCheck} onClick={() => { setIsDetailsOpen(false); setIsAssignDrawerOpen(true); }}>
                  {selectedRequest.technicianId ? 'Change technician' : 'Assign technician'}
                </Button>
              )}
              {canWorkOn(selectedRequest) && selectedRequest.status === 'TECHNICIAN_ASSIGNED' && (
                <Button variant="primary" loading={startMutation.isPending} onClick={() => startMutation.mutate(selectedRequest.id)}>Start work</Button>
              )}
              {canWorkOn(selectedRequest) && selectedRequest.status === 'IN_PROGRESS' && (
                <Button variant="primary" onClick={() => { setIsDetailsOpen(false); setIsResolveModalOpen(true); }}>Finish the repair</Button>
              )}
              <Button onClick={() => setIsDetailsOpen(false)}>Close</Button>
            </>
          )}
        >
          <div className="space-y-4">
            {selectedRequest.photo && <img src={fileUrl(selectedRequest.photo)} className="h-48 w-full rounded-control border border-line object-cover" alt={`Problem with ${selectedRequest.asset.name}`} />}
            <Facts
              items={[
                ['Asset', <Link key="tag" to={`/assets/${selectedRequest.assetId}`} className="asset-tag">{selectedRequest.asset.assetTag}</Link>],
                ['Status', <Badge key="status" tone={REPAIR_TONES[selectedRequest.status]}>{humanize(selectedRequest.status)}</Badge>],
                ['Priority', humanize(selectedRequest.priority)],
                [selectedRequest.dueDate ? 'Planned service' : 'Problem', <span key="text" className="whitespace-pre-line">{selectedRequest.description}</span>],
                ['Reported by', selectedRequest.raisedBy.name],
                ['Technician', selectedRequest.technician?.name ?? 'Not assigned'],
                ['Service due', formatDate(selectedRequest.dueDate)],
                ['What was done', selectedRequest.resolutionNotes],
                ['Repair cost', selectedRequest.repairCost && Number(selectedRequest.repairCost).toLocaleString()],
              ]}
            />
          </div>
        </Modal>
      )}

      <Modal isOpen={isRejectOpen && Boolean(selectedRequest)} onClose={() => setIsRejectOpen(false)} title="Decline this repair?">
        <form onSubmit={(e) => { e.preventDefault(); rejectMutation.mutate({ id: selectedRequest.id, reason: rejectReason }); }} className="space-y-4">
          <Textarea label="Reason" hint="The person who reported it will see this." required value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setIsRejectOpen(false)}>Close</Button>
            <Button type="submit" variant="danger" loading={rejectMutation.isPending}>Decline</Button>
          </div>
        </form>
      </Modal>

    </DashboardLayout>
  );
};

export default MaintenanceBoard;
