import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useMatch, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { humanize } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import api from '../services/api';
import { fetchDepartments, fetchEmployees } from '../services/lookups';
import DataTable from '../components/DataTable';
import { Plus, Shield, Users, FileText, AlertTriangle, X, Search, MapPin, Eye, Lock, Wrench } from 'lucide-react';

export const AuditDirectory = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdminOrManager = ['ADMIN', 'ASSET_MANAGER'].includes(user?.role);

  const { addToast } = useToast();
  const showError = (err) => {
    const { message, errors } = err.response?.data ?? {};
    addToast(errors?.[0]?.message || message || 'Something went wrong', 'error');
  };

  // The open audit lives in the URL, so notification links and the back button work
  const navigate = useNavigate();
  const { id: cycleId } = useParams();
  const isReportOpen = Boolean(useMatch('/audits/:id/report'));
  const { data: selectedCycle, error: cycleError } = useQuery({
    queryKey: ['audit-cycles', 'detail', cycleId],
    queryFn: async () => (await api.get(`/api/audit-cycles/${cycleId}`)).data.data,
    enabled: Boolean(cycleId),
    retry: false,
  });

  // States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);

  // Form States
  const [newName, setNewName] = useState('');
  const [newDeptId, setNewDeptId] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newStartDate, setNewStartDate] = useState('');
  const [newEndDate, setNewEndDate] = useState('');

  // Assign Auditors States
  const [selectedAuditorIds, setSelectedAuditorIds] = useState([]);
  const [auditorSearch, setAuditorSearch] = useState('');
  const [auditorDeptFilter, setAuditorDeptFilter] = useState('');

  // Verification Item States
  const [selectedItem, setSelectedItem] = useState(null);
  const [verifyStatus, setVerifyStatus] = useState('VERIFIED');
  const [verifyRemarks, setVerifyRemarks] = useState('');
  const [verifyPhoto, setVerifyPhoto] = useState('');

  // Fetch audit cycles
  const { data: cyclesData, isLoading } = useQuery({
    queryKey: ['audit-cycles', searchQuery, statusFilter],
    queryFn: async () => {
      const params = {};
      if (searchQuery) params.search = searchQuery;
      if (statusFilter) params.status = statusFilter;
      const res = await api.get('/api/audit-cycles', { params });
      return res.data.data;
    },
  });

  // Fetch departments
  const { data: departments } = useQuery({
    queryKey: ['lookup', 'departments'],
    queryFn: fetchDepartments,
  });

  // Fetch employees list for assigning
  const { data: employees } = useQuery({
    queryKey: ['employees-list-auditors', auditorSearch, auditorDeptFilter],
    queryFn: () => fetchEmployees({ search: auditorSearch || undefined, departmentId: auditorDeptFilter || undefined }),
    enabled: isAssignOpen,
  });

  // Fetch items for currently selected audit cycle
  const { data: auditItems, refetch: refetchItems } = useQuery({
    queryKey: ['audit-items', selectedCycle?.id],
    queryFn: async () => {
      const res = await api.get(`/api/audit-cycles/${selectedCycle.id}/items`);
      return res.data.data;
    },
    enabled: !!selectedCycle,
  });

  // Fetch discrepancy report
  const { data: reportData } = useQuery({
    queryKey: ['audit-report', selectedCycle?.id],
    queryFn: async () => {
      const res = await api.get(`/api/audit-cycles/${selectedCycle.id}/report`);
      return res.data.data;
    },
    enabled: !!selectedCycle && isReportOpen,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post('/api/audit-cycles', payload);
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['audit-cycles'] });
      setIsCreateOpen(false);
      resetCreateForm();
      addToast('Audit created. Assign auditors to start it.', 'success');
    },
    onError: showError,
  });

  const assignMutation = useMutation({
    mutationFn: async ({ cycleId, auditorIds }) => {
      const res = await api.post(`/api/audit-cycles/${cycleId}/assign`, { auditorIds });
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['audit-cycles'] });
      setIsAssignOpen(false);
      setSelectedAuditorIds([]);
      addToast('Auditors assigned', 'success');
    },
    onError: showError,
  });

  const verifyItemMutation = useMutation({
    mutationFn: async ({ itemId, payload }) => {
      const res = await api.patch(`/api/audit-cycles/items/${itemId}`, payload);
      return res.data.data;
    },
    onSuccess: () => {
      refetchItems();
      setSelectedItem(null);
      setVerifyRemarks('');
      setVerifyPhoto('');
    },
    onError: showError,
  });

  const closeMutation = useMutation({
    mutationFn: async (cycleId) => {
      const res = await api.post(`/api/audit-cycles/${cycleId}/close`);
      return res.data.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['audit-cycles'] });
      addToast('Audit closed. The discrepancy report is ready.', 'success');
    },
    onError: showError,
  });

  const resetCreateForm = () => {
    setNewName('');
    setNewDeptId('');
    setNewLocation('');
    setNewStartDate('');
    setNewEndDate('');
  };

  const handleCreateCycle = (e) => {
    e.preventDefault();
    createMutation.mutate({
      name: newName,
      departmentId: newDeptId || null,
      location: newLocation || null,
      startDate: newStartDate,
      endDate: newEndDate,
    });
  };

  const handleAssignAuditors = (e) => {
    e.preventDefault();
    assignMutation.mutate({
      cycleId: selectedCycle.id,
      auditorIds: selectedAuditorIds,
    });
  };

  const handleVerifyItem = (e) => {
    e.preventDefault();
    verifyItemMutation.mutate({
      itemId: selectedItem.id,
      payload: {
        status: verifyStatus,
        remarks: verifyRemarks || null,
        photo: verifyPhoto || null,
      },
    });
  };

  const handleAuditorToggle = (uuid) => {
    setSelectedAuditorIds((prev) =>
      prev.includes(uuid) ? prev.filter((id) => id !== uuid) : [...prev, uuid]
    );
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'DRAFT':
        return 'bg-sunken text-fg border-line';
      case 'ACTIVE':
        return 'bg-info-soft text-info border-info-line';
      case 'COMPLETED':
        return 'bg-success-soft text-success border-success-line';
      case 'CLOSED':
        return 'bg-primary-light text-primary border-line';
      default:
        return 'bg-sunken text-fg border-line';
    }
  };

  const canVerify = selectedCycle?.status === 'ACTIVE' &&
    (user?.role === 'ADMIN' || selectedCycle.assignments?.some((a) => a.auditorId === user?.uuid));

  const columns = [
    {
      header: 'Name',
      accessor: 'name',
      render: (row) => (
        <div>
          <span className="font-medium text-fg block">{row.name}</span>
        </div>
      ),
    },
    {
      header: 'Department',
      accessor: 'department',
      render: (row) => (
        <span className="font-semibold text-muted">
          {row.department?.name || 'All Departments'}
        </span>
      ),
    },
    {
      header: 'Location',
      accessor: 'location',
      render: (row) => (
        <div className="flex items-center gap-1 text-muted font-semibold">
          <MapPin className="w-3.5 h-3.5 text-muted" />
          <span>{row.location || 'All Locations'}</span>
        </div>
      ),
    },
    {
      header: 'Dates',
      accessor: 'startDate',
      render: (row) => (
        <span className="text-xs text-muted">
          {new Date(row.startDate).toLocaleDateString()} to {new Date(row.endDate).toLocaleDateString()}
        </span>
      ),
    },
    {
      header: 'Status',
      accessor: 'status',
      render: (row) => (
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${getStatusBadge(row.status)}`}>
          {humanize(row.status)}
        </span>
      ),
    },
    {
      header: 'Actions',
      render: (row) => (
        <button
          onClick={() => navigate(`/audits/${row.id}`)}
          className="text-primary hover:text-primary-hover font-medium text-xs flex items-center gap-1"
        >
          <Eye className="w-4 h-4" />
          <span>Open</span>
        </button>
      ),
    },
  ];

  return (
    <DashboardLayout
      title="Audits"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Audits' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        
        {/* Actions bar */}
        <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-surface p-4 border border-line rounded-xl shadow-sm">
          <div className="flex flex-1 items-center gap-3 w-full sm:w-auto">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-muted" />
              <input
                type="text"
                placeholder="Search audit cycle name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-line bg-surface rounded-lg text-xs font-semibold placeholder:text-muted focus-ring"
              />
            </div>
            
            <select
              aria-label="All Statuses"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3.5 py-2 border border-line bg-surface rounded-lg text-xs font-semibold focus-ring"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="ACTIVE">Active</option>
              <option value="COMPLETED">Completed</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          {isAdminOrManager && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="w-full sm:w-auto px-4 py-2 bg-primary hover:bg-primary-hover text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 shadow-sm transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Audit Cycle</span>
            </button>
          )}
        </div>

        {cycleError && (
          <p role="alert" className="p-4 bg-danger-soft border border-danger-line text-danger text-sm rounded-xl">
            {cycleError.response?.data?.message || 'This audit could not be opened.'}
          </p>
        )}

        {/* Audit listings table */}
        <div className="bg-surface border border-line rounded-xl shadow-sm overflow-hidden">
          <DataTable
            columns={columns}
            data={cyclesData || []}
            isLoading={isLoading}
            emptyMessage="No audit cycles schedule found matching parameters."
          />
        </div>

        {/* CREATE AUDIT CYCLE RIGHT DRAWER */}
        {isCreateOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div className="fixed inset-0 bg-black/40" onClick={() => setIsCreateOpen(false)}></div>
            <div className="relative w-full max-w-lg bg-surface h-full shadow-2xl flex flex-col justify-between border-l border-line animate-slide-left z-10">
              <div className="p-6 border-b border-line flex items-center justify-between shrink-0">
                <h3 className="font-semibold text-fg flex items-center gap-2 text-sm">
                  <Shield className="w-5 h-5 text-primary" />
                  Schedule Audit Cycle
                </h3>
                <button onClick={() => setIsCreateOpen(false)} className="p-1 text-muted hover:text-fg rounded-lg hover:bg-sunken">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateCycle} className="flex-1 overflow-y-auto p-6 space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-1" className="text-xs font-medium text-muted block">Audit Name *</label>
                  <input id="auditdirectory-1"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Annual IT Assets Audit Q3"
                    className="w-full px-3.5 py-2.5 border border-line rounded-lg text-xs font-semibold focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-2" className="text-xs font-medium text-muted block">Target Department</label>
                  <select id="auditdirectory-2"
                    value={newDeptId}
                    onChange={(e) => setNewDeptId(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-line bg-surface rounded-lg text-xs font-semibold focus-ring"
                  >
                    <option value="">All Departments (Global Audit)</option>
                    {departments?.map((dept) => (
                      <option key={dept.id} value={dept.id}>{dept.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-3" className="text-xs font-medium text-muted block">Location Constraint</label>
                  <input id="auditdirectory-3"
                    type="text"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="e.g. Head Office 4th Floor"
                    className="w-full px-3.5 py-2.5 border border-line rounded-lg text-xs font-semibold focus-ring"
                  />
                  <p className="text-xs text-muted">Restricts the snapshot to assets located in this area.</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="auditdirectory-4" className="text-xs font-medium text-muted block">Start Date *</label>
                    <input id="auditdirectory-4"
                      type="date"
                      required
                      value={newStartDate}
                      onChange={(e) => setNewStartDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-line rounded-lg text-xs font-semibold focus-ring"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="auditdirectory-5" className="text-xs font-medium text-muted block">End Date *</label>
                    <input id="auditdirectory-5"
                      type="date"
                      required
                      value={newEndDate}
                      onChange={(e) => setNewEndDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-line rounded-lg text-xs font-semibold focus-ring"
                    />
                  </div>
                </div>
              </form>

              <div className="p-6 border-t border-line flex gap-3 shrink-0 bg-sunken">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="flex-1 py-2.5 border border-line text-fg font-medium rounded-lg text-xs hover:bg-sunken transition-colors focus-ring"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  onClick={handleCreateCycle}
                  disabled={createMutation.isLoading}
                  className="flex-1 py-2.5 bg-primary hover:bg-primary-hover disabled:bg-primary-light text-white font-semibold rounded-lg text-xs shadow-md transition-colors focus-ring"
                >
                  {createMutation.isLoading ? 'Scheduling...' : 'Create Cycle'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VERIFY / INSPECT DIALOG DRAWER */}
        {cycleId && selectedCycle && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div className="fixed inset-0 bg-black/40" onClick={() => navigate('/audits')}></div>
            <div className="relative w-full max-w-4xl bg-surface h-full shadow-2xl flex flex-col border-l border-line animate-slide-left z-10">
              <div className="p-6 border-b border-line flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-semibold text-fg text-sm">
                    {selectedCycle.name} Detail
                  </h3>
                  <span className={`text-xs font-medium px-2 py-0.5 mt-1 rounded-full border inline-block ${getStatusBadge(selectedCycle.status)}`}>
                    {humanize(selectedCycle.status)}
                  </span>
                </div>
                
                <div className="flex items-center gap-2">
                  {isAdminOrManager && ['DRAFT', 'ACTIVE'].includes(selectedCycle.status) && (
                    <button
                      onClick={() => {
                        setSelectedAuditorIds(selectedCycle.assignments.map((a) => a.auditorId));
                        setIsAssignOpen(true);
                      }}
                      className="px-3.5 py-1.5 bg-primary hover:bg-primary-hover text-white text-xs font-medium rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Users className="w-4 h-4" />
                      <span>Assign Auditors</span>
                    </button>
                  )}

                  {isAdminOrManager && selectedCycle.status === 'ACTIVE' && (
                    <button
                      onClick={() => {
                        if (confirm('Are you sure you want to CLOSE this audit cycle? This updates missing assets to LOST and damaged assets will auto-create maintenance logs.')) {
                          closeMutation.mutate(selectedCycle.id);
                        }
                      }}
                      disabled={closeMutation.isPending}
                      className="px-3.5 py-1.5 bg-danger hover:bg-danger text-surface text-xs font-medium rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
                    >
                      <Lock className="w-4 h-4" />
                      <span>{closeMutation.isPending ? 'Closing...' : 'Close Audit'}</span>
                    </button>
                  )}

                  {selectedCycle.status === 'CLOSED' && (
                    <button
                      onClick={() => navigate(`/audits/${cycleId}/report`)}
                      className="px-3.5 py-1.5 bg-success hover:bg-success text-surface text-xs font-medium rounded-lg flex items-center gap-1.5 shadow-sm transition-colors"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Discrepancy Report</span>
                    </button>
                  )}

                  <button onClick={() => navigate('/audits')} className="p-1.5 text-muted hover:text-fg rounded-lg">
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Items checklist view */}
              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-sunken p-4 border border-line rounded-xl">
                  <div>
                    <span className="text-xs text-muted font-medium block">Target Dept</span>
                    <span className="text-xs font-medium text-fg">{selectedCycle.department?.name || 'All Departments'}</span>
                  </div>
                  <div>
                    <span className="text-xs text-muted font-medium block">Location Scope</span>
                    <span className="text-xs font-medium text-fg">{selectedCycle.location || 'All Locations'}</span>
                  </div>
                  <div>
                    <span className="text-xs text-muted font-medium block">Assigned Auditors</span>
                    <span className="text-xs font-medium text-fg block truncate">
                      {selectedCycle.assignments?.map((a) => a.auditor.name).join(', ') || 'No auditor assigned'}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-muted font-medium block">Total Snapshot Assets</span>
                    <span className="text-xs font-medium text-fg">{selectedCycle._count?.items || 0}</span>
                  </div>
                </div>

                <h4 className="text-xs font-medium text-muted border-b border-line pb-2 mt-4">
                  Checklist Snapshot Items
                </h4>

                <div className="divide-y divide-line text-xs">
                  {auditItems?.map((item) => {
                    let badgeColor = 'bg-sunken text-fg';
                    if (item.status === 'VERIFIED') badgeColor = 'bg-success-soft text-success border-success-line';
                    if (item.status === 'MISSING') badgeColor = 'bg-danger-soft text-danger border-danger-line';
                    if (item.status === 'DAMAGED') badgeColor = 'bg-warning-soft text-warning border-warning-line';

                    return (
                      <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-fg truncate">{item.asset.name}</span>
                            <span className="asset-tag">
                              {item.asset.assetTag}
                            </span>
                          </div>
                          <p className="text-xs text-muted mt-0.5">Location: {item.asset.location || 'N/A'}</p>
                          {item.remarks && (
                            <p className="text-xs text-warning mt-1 italic font-semibold">Remarks: {item.remarks}</p>
                          )}
                        </div>
                        
                        <div className="flex items-center gap-3">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded border ${badgeColor}`}>
                            {humanize(item.status)}
                          </span>

                          {canVerify && (
                            <button
                              onClick={() => {
                                setSelectedItem(item);
                                setVerifyStatus(item.status !== 'NOT_VERIFIED' ? item.status : 'VERIFIED');
                                setVerifyRemarks(item.remarks || '');
                                setVerifyPhoto(item.photo || '');
                              }}
                              className="text-xs text-primary hover:underline font-medium"
                            >
                              Verify
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* AUDIT ITEM VERIFICATION SUB-DIALOG FORM */}
        {selectedItem && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setSelectedItem(null)}></div>
            <div className="relative bg-surface w-full max-w-md rounded-xl shadow-2xl p-6 border border-line space-y-4 animate-scale z-10">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-fg">
                  Verify Asset: {selectedItem.asset.name}
                </h4>
                <button onClick={() => setSelectedItem(null)} className="p-1 text-muted hover:text-fg">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleVerifyItem} className="space-y-4 text-xs">
                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-6" className="font-medium text-muted">Verification Status *</label>
                  <select id="auditdirectory-6"
                    value={verifyStatus}
                    onChange={(e) => setVerifyStatus(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-line bg-surface rounded-lg font-semibold focus-ring"
                  >
                    <option value="VERIFIED">Verified (Condition Good)</option>
                    <option value="MISSING">Missing (Unlocatable / Lost)</option>
                    <option value="DAMAGED">Damaged (Requires Maintenance)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-7" className="font-medium text-muted">Remarks & Notes</label>
                  <textarea id="auditdirectory-7"
                    value={verifyRemarks}
                    onChange={(e) => setVerifyRemarks(e.target.value)}
                    placeholder="Enter audit check notes, missing reports, or condition remarks..."
                    rows={3}
                    className="w-full px-3.5 py-2.5 border border-line rounded-lg font-semibold focus-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-8" className="font-medium text-muted">Photo URL link</label>
                  <input id="auditdirectory-8"
                    type="text"
                    value={verifyPhoto}
                    onChange={(e) => setVerifyPhoto(e.target.value)}
                    placeholder="https://example.com/damaged-photo.jpg"
                    className="w-full px-3.5 py-2.5 border border-line rounded-lg font-semibold focus-ring"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedItem(null)}
                    className="flex-1 py-2.5 border border-line text-fg font-medium rounded-lg text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 bg-primary text-white font-semibold rounded-lg text-xs"
                  >
                    Save verification
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ASSIGN AUDITORS MODAL SUB-DIALOG */}
        {isAssignOpen && selectedCycle && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/50" onClick={() => setIsAssignOpen(false)}></div>
            <div className="relative bg-surface w-full max-w-lg rounded-xl shadow-2xl p-6 border border-line flex flex-col max-h-[80vh] z-10">
              <div className="flex items-center justify-between shrink-0 mb-4">
                <h4 className="text-sm font-semibold text-fg flex items-center gap-1.5">
                  <Users className="w-5 h-5 text-primary" />
                  Assign Auditors to Cycle
                </h4>
                <button onClick={() => setIsAssignOpen(false)} className="p-1 text-muted hover:text-fg">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 mb-4 shrink-0">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <input
                    type="text"
                    placeholder="Search employee name..."
                    value={auditorSearch}
                    onChange={(e) => setAuditorSearch(e.target.value)}
                    className="px-3 py-2 border border-line rounded-lg focus-ring"
                  />
                  <select
                    aria-label="All Departments"
                    value={auditorDeptFilter}
                    onChange={(e) => setAuditorDeptFilter(e.target.value)}
                    className="px-3 py-2 border border-line bg-surface rounded-lg focus-ring font-semibold"
                  >
                    <option value="">All Departments</option>
                    {departments?.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-line text-xs pr-1">
                {employees?.map((emp) => (
                  <div
                    key={emp.uuid}
                    onClick={() => handleAuditorToggle(emp.uuid)}
                    className={`p-2.5 flex items-center justify-between cursor-pointer hover:bg-sunken rounded-lg mt-0.5 transition-colors ${
                      selectedAuditorIds.includes(emp.uuid) ? 'bg-primary-light/10 border border-primary/20' : ''
                    }`}
                  >
                    <div>
                      <span className="font-medium text-fg">{emp.name}</span>
                      <span className="text-xs text-muted block font-mono">{emp.department?.name || 'No department'}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={selectedAuditorIds.includes(emp.uuid)}
                      onChange={() => {}} // handled by wrapper div click
                      className="rounded border-line text-primary focus:ring-primary h-4 w-4"
                    />
                  </div>
                ))}
              </div>

              <div className="flex gap-3 pt-4 border-t border-line shrink-0 mt-4">
                <button
                  type="button"
                  onClick={() => setIsAssignOpen(false)}
                  className="flex-1 py-2.5 border border-line text-fg font-medium rounded-lg text-xs"
                >
                  Cancel
                </button>
                <button
                  onClick={handleAssignAuditors}
                  disabled={assignMutation.isPending || selectedAuditorIds.length === 0}
                  className="flex-1 py-2.5 bg-primary disabled:bg-primary-light text-white font-semibold rounded-lg text-xs shadow-md"
                >
                  {assignMutation.isPending ? 'Assigning...' : `Assign ${selectedAuditorIds.length} Auditor(s)`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DISCREPANCY REPORT TIMELINE VIEW */}
        {isReportOpen && reportData && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <div className="fixed inset-0 bg-black/60" onClick={() => navigate(`/audits/${cycleId}`)}></div>
            <div className="relative bg-surface w-full max-w-4xl rounded-2xl shadow-2xl flex flex-col h-[90vh] border border-line z-10 overflow-hidden">
              
              <div className="p-6 border-b border-line flex items-center justify-between shrink-0 bg-sunken">
                <div>
                  <h3 className="font-semibold text-fg text-sm">
                    Discrepancy Audit Report
                  </h3>
                  <span className="text-xs text-muted">Cycle: {reportData.cycleName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => window.print()}
                    className="px-3.5 py-1.5 bg-primary text-white text-xs font-medium rounded-lg flex items-center gap-1.5 shadow-sm"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Print PDF</span>
                  </button>
                  <button onClick={() => navigate(`/audits/${cycleId}`)} className="p-1.5 text-muted hover:text-fg">
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs text-muted" id="print-area">
                {/* Stats grid */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <div className="bg-canvas border border-line p-4 rounded-xl text-center">
                    <span className="text-xs text-muted font-medium block">Total Items</span>
                    <span className="text-xl font-semibold text-fg">{reportData.summary.totalItems}</span>
                  </div>
                  <div className="bg-success-soft border border-success-line p-4 rounded-xl text-center">
                    <span className="text-xs text-success font-medium block">Verified Good</span>
                    <span className="text-xl font-semibold text-success">{reportData.summary.verifiedCount}</span>
                  </div>
                  <div className="bg-danger-soft border border-danger-line p-4 rounded-xl text-center">
                    <span className="text-xs text-danger font-medium block">Missing (Lost)</span>
                    <span className="text-xl font-semibold text-danger">{reportData.summary.missingCount}</span>
                  </div>
                  <div className="bg-warning-soft border border-warning-line p-4 rounded-xl text-center">
                    <span className="text-xs text-warning font-medium block">Damaged reported</span>
                    <span className="text-xl font-semibold text-warning">{reportData.summary.damagedCount}</span>
                  </div>
                  <div className="bg-sunken border border-line p-4 rounded-xl text-center">
                    <span className="text-xs text-muted font-medium block">Unverified</span>
                    <span className="text-xl font-semibold text-muted">{reportData.summary.unverifiedCount}</span>
                  </div>
                </div>

                {/* Audit details metadata */}
                <div className="border border-line rounded-xl p-4 bg-surface space-y-2">
                  <p><strong>Department scope:</strong> {reportData.department}</p>
                  <p><strong>Auditors:</strong> {reportData.auditors.join(', ') || 'No auditors recorded.'}</p>
                  <p><strong>Start Date:</strong> {new Date(reportData.startDate).toLocaleDateString()}</p>
                  <p><strong>Reviewer:</strong> {reportData.closedBy || 'Pending closure'}</p>
                </div>

                {/* Missing assets table */}
                <div className="space-y-3">
                  <h4 className="text-xs font-medium text-danger flex items-center gap-1.5">
                    <AlertTriangle className="w-4.5 h-4.5" />
                    Missing Assets Discrepancies
                  </h4>
                  <div className="border border-line rounded-xl overflow-hidden">
                    <table className="min-w-full divide-y divide-line text-left">
                      <thead className="bg-sunken text-xs font-medium text-muted">
                        <tr>
                          <th className="px-4 py-2.5">Asset tag</th>
                          <th className="px-4 py-2.5">Asset name</th>
                          <th className="px-4 py-2.5">Last location</th>
                          <th className="px-4 py-2.5">Audit remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line bg-surface">
                        {reportData.missingAssets.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-3 text-center text-muted italic">No missing assets reported.</td>
                          </tr>
                        ) : (
                          reportData.missingAssets.map((asset, idx) => (
                            <tr key={idx}>
                              <td className="px-4 py-3 font-mono text-fg">{asset.tag}</td>
                              <td className="px-4 py-3 font-semibold text-fg">{asset.name}</td>
                              <td className="px-4 py-3">{asset.location || 'N/A'}</td>
                              <td className="px-4 py-3 text-danger font-semibold">{asset.remarks || 'No remarks'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Damaged assets table */}
                <div className="space-y-3">
                  <h4 className="text-xs font-medium text-warning flex items-center gap-1.5">
                    <Wrench className="w-4.5 h-4.5" />
                    Damaged Assets Discrepancies (Maintenance Requested)
                  </h4>
                  <div className="border border-line rounded-xl overflow-hidden">
                    <table className="min-w-full divide-y divide-line text-left">
                      <thead className="bg-sunken text-xs font-medium text-muted">
                        <tr>
                          <th className="px-4 py-2.5">Asset tag</th>
                          <th className="px-4 py-2.5">Asset name</th>
                          <th className="px-4 py-2.5">Last location</th>
                          <th className="px-4 py-2.5">Condition Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line bg-surface">
                        {reportData.damagedAssets.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-3 text-center text-muted italic">No damaged assets reported.</td>
                          </tr>
                        ) : (
                          reportData.damagedAssets.map((asset, idx) => (
                            <tr key={idx}>
                              <td className="px-4 py-3 font-mono text-fg">{asset.tag}</td>
                              <td className="px-4 py-3 font-semibold text-fg">{asset.name}</td>
                              <td className="px-4 py-3">{asset.location || 'N/A'}</td>
                              <td className="px-4 py-3 text-warning font-semibold">{asset.remarks || 'No remarks'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

      </div>
    </DashboardLayout>
  );
};

export default AuditDirectory;
