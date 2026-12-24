import { Badge, Button, Drawer, Facts, Input, Modal, Select, Textarea } from '../components/ui';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useMatch, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { humanize, formatDate, plural } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import api from '../services/api';
import { fetchDepartments, fetchEmployees } from '../services/lookups';
import ConfirmationDialog from '../components/ConfirmationDialog';
import DataTable from '../components/DataTable';
import { Plus, Users, FileText, Search, MapPin, Eye, Lock, ScanLine } from 'lucide-react';

const AUDIT_TONES = { DRAFT: 'neutral', ACTIVE: 'info', COMPLETED: 'success', CLOSED: 'neutral' };
const ITEM_TONES = { NOT_VERIFIED: 'neutral', VERIFIED: 'success', MISSING: 'danger', DAMAGED: 'warning' };
const REPORT_COLUMNS = [
  { key: 'name', label: 'Asset', title: true, render: (a) => <div className="font-medium">{a.name}<span className="mt-0.5 block"><span className="asset-tag">{a.tag}</span></span></div> },
  { key: 'location', label: 'Last location', render: (a) => a.location || 'Not recorded' },
  { key: 'remarks', label: 'Notes', render: (a) => a.remarks || 'None' },
];

export const AuditDirectory = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdminOrManager = ['ADMIN', 'ASSET_MANAGER'].includes(user?.role) && !user.demo; // the demo only shows audits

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
  const [isClosing, setIsClosing] = useState(false);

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

  const canVerify = selectedCycle?.status === 'ACTIVE' && !user.demo &&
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
        <Badge tone={AUDIT_TONES[row.status]}>{humanize(row.status)}</Badge>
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
                className="control h-10 pl-9"
              />
            </div>
            
            <select
              aria-label="All Statuses"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="control h-10 !w-auto"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="ACTIVE">Active</option>
              <option value="COMPLETED">Completed</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          {isAdminOrManager && (
            <Button
              onClick={() => setIsCreateOpen(true)}
              variant="primary" className="w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span>New Audit Cycle</span>
            </Button>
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

        <Drawer isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} title="New audit">
          <form onSubmit={handleCreateCycle} className="space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-1" className="text-xs font-medium text-muted block">Name *</label>
                  <input id="auditdirectory-1"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Annual IT Assets Audit Q3"
                    className="control h-10"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-2" className="text-xs font-medium text-muted block">Department</label>
                  <select id="auditdirectory-2"
                    value={newDeptId}
                    onChange={(e) => setNewDeptId(e.target.value)}
                    className="control h-10"
                  >
                    <option value="">All departments</option>
                    {departments?.map((dept) => (
                      <option key={dept.id} value={dept.id}>{dept.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="auditdirectory-3" className="text-xs font-medium text-muted block">Location</label>
                  <input id="auditdirectory-3"
                    type="text"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="e.g. Head Office 4th Floor"
                    className="control h-10"
                  />
                  <p className="text-xs text-muted">Only assets at this location are included.</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label htmlFor="auditdirectory-4" className="text-xs font-medium text-muted block">Start Date *</label>
                    <input id="auditdirectory-4"
                      type="date"
                      required
                      value={newStartDate}
                      onChange={(e) => setNewStartDate(e.target.value)}
                      className="control h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="auditdirectory-5" className="text-xs font-medium text-muted block">End Date *</label>
                    <input id="auditdirectory-5"
                      type="date"
                      required
                      value={newEndDate}
                      onChange={(e) => setNewEndDate(e.target.value)}
                      className="control h-10"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
              <Button onClick={() => setIsCreateOpen(false)}>Close</Button>
              <Button type="submit" variant="primary" loading={createMutation.isPending}>Create audit</Button>
            </div>
          </form>
        </Drawer>

        {cycleId && selectedCycle && (
          <Drawer isOpen wide onClose={() => navigate('/audits')} title={selectedCycle.name}>
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={AUDIT_TONES[selectedCycle.status]}>{humanize(selectedCycle.status)}</Badge>
                <span className="flex-1" />
                {canVerify && <Button variant="primary" icon={ScanLine} to={`/audits/${cycleId}/scan`}>Scan assets</Button>}
                {isAdminOrManager && ['DRAFT', 'ACTIVE'].includes(selectedCycle.status) && (
                  <Button icon={Users} onClick={() => { setSelectedAuditorIds(selectedCycle.assignments.map((x) => x.auditorId)); setIsAssignOpen(true); }}>Choose auditors</Button>
                )}
                {isAdminOrManager && selectedCycle.status === 'ACTIVE' && <Button variant="danger" icon={Lock} onClick={() => setIsClosing(true)}>Close audit</Button>}
                {selectedCycle.status === 'CLOSED' && <Button variant="primary" icon={FileText} to={`/audits/${cycleId}/report`}>Open report</Button>}
              </div>
              <Facts
                items={[
                  ['Department', selectedCycle.department?.name ?? 'All departments'],
                  ['Location', selectedCycle.location || 'All locations'],
                  ['Auditors', selectedCycle.assignments?.map((x) => x.auditor.name).join(', ') || 'None chosen yet'],
                  ['Assets', String(selectedCycle._count?.items ?? 0)],
                ]}
              />
              <section>
                <h3 className="border-b border-line pb-2 text-sm font-semibold">Checklist</h3>
                <ul className="divide-y divide-line">
                  {auditItems?.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                      <div className="min-w-0 flex-1 basis-48">
                        <p className="text-sm font-medium">{item.asset.name}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted"><span className="asset-tag">{item.asset.assetTag}</span>{item.asset.location || 'No location'}</p>
                        {item.remarks && <p className="mt-1 text-sm">{item.remarks}</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <Badge tone={ITEM_TONES[item.status]}>{humanize(item.status)}</Badge>
                        {canVerify && (
                          <Button
                            size="sm"
                            aria-label={`Check ${item.asset.assetTag}`}
                            onClick={() => {
                              setSelectedItem(item);
                              setVerifyStatus(item.status !== 'NOT_VERIFIED' ? item.status : 'VERIFIED');
                              setVerifyRemarks(item.remarks || '');
                              setVerifyPhoto(item.photo || '');
                            }}
                          >
                            {item.status === 'NOT_VERIFIED' ? 'Check' : 'Change'}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </Drawer>
        )}

        <ConfirmationDialog
          isOpen={isClosing}
          onClose={() => setIsClosing(false)}
          onConfirm={() => closeMutation.mutate(selectedCycle.id, { onSettled: () => setIsClosing(false) })}
          isLoading={closeMutation.isPending}
          title="Close this audit?"
          message="Missing assets are marked as lost and damaged ones get a repair request. A closed audit cannot be changed."
          confirmText="Close audit"
          cancelText="Keep it open"
        />

        {selectedItem && (
          <Modal isOpen onClose={() => setSelectedItem(null)} title={`Check ${selectedItem.asset.name}`}>
            <form onSubmit={handleVerifyItem} className="space-y-4">
              <Select label="What did you find?" value={verifyStatus} onChange={(e) => setVerifyStatus(e.target.value)}>
                <option value="VERIFIED">It is here and in good condition</option>
                <option value="DAMAGED">It is here but damaged</option>
                <option value="MISSING">It is missing</option>
              </Select>
              <Textarea label="Notes" value={verifyRemarks} onChange={(e) => setVerifyRemarks(e.target.value)} />
              <Input label="Photo link" hint="Optional" value={verifyPhoto} onChange={(e) => setVerifyPhoto(e.target.value)} />
              <div className="flex justify-end gap-2">
                <Button onClick={() => setSelectedItem(null)}>Close</Button>
                <Button type="submit" variant="primary" loading={verifyItemMutation.isPending}>Save</Button>
              </div>
            </form>
          </Modal>
        )}

        {isAssignOpen && selectedCycle && (
          <Modal
            isOpen
            onClose={() => setIsAssignOpen(false)}
            title="Choose auditors"
            footer={(
              <>
                <Button onClick={() => setIsAssignOpen(false)}>Close</Button>
                <Button variant="primary" loading={assignMutation.isPending} disabled={selectedAuditorIds.length === 0} onClick={handleAssignAuditors}>Assign {plural(selectedAuditorIds.length, 'auditor')}</Button>
              </>
            )}
          >
            <div className="grid grid-cols-2 gap-3">
              <Input type="search" aria-label="Search people" placeholder="Search people" value={auditorSearch} onChange={(e) => setAuditorSearch(e.target.value)} />
              <Select aria-label="Department" value={auditorDeptFilter} onChange={(e) => setAuditorDeptFilter(e.target.value)}>
                <option value="">All departments</option>
                {departments?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            <ul className="mt-3 divide-y divide-line">
              {employees?.map((emp) => (
                <li key={emp.uuid}>
                  <label className="flex cursor-pointer items-center gap-3 py-2.5 text-sm">
                    <input type="checkbox" className="h-4 w-4 accent-primary" checked={selectedAuditorIds.includes(emp.uuid)} onChange={() => handleAuditorToggle(emp.uuid)} />
                    <span>{emp.name}<span className="block text-xs text-muted">{emp.department?.name ?? 'No department'}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          </Modal>
        )}

        {isReportOpen && reportData && (
          <Modal
            isOpen
            wide
            onClose={() => navigate(`/audits/${cycleId}`)}
            title={`Report: ${reportData.cycleName}`}
            footer={<Button variant="primary" icon={FileText} onClick={() => window.print()}>Print or save as PDF</Button>}
          >
            <div id="print-area" className="space-y-6">
              <h1 className="hidden text-xl font-semibold print:block">Audit report: {reportData.cycleName}</h1>
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-control border border-line bg-line sm:grid-cols-5">
                {[['Assets', 'totalItems'], ['Verified', 'verifiedCount'], ['Missing', 'missingCount'], ['Damaged', 'damagedCount'], ['Not checked', 'unverifiedCount']].map(([label, key]) => (
                  <div key={key} className="flex flex-col-reverse bg-surface p-3 last:col-span-2 sm:last:col-span-1"><dt className="text-xs text-muted">{label}</dt><dd className="text-2xl font-semibold tabular-nums">{reportData.summary[key]}</dd></div>
                ))}
              </dl>
              <Facts
                items={[
                  ['Department', reportData.department], ['Auditors', reportData.auditors.join(', ') || 'None recorded'],
                  ['Started', formatDate(reportData.startDate)], ['Closed by', reportData.closedBy || 'Not closed yet'],
                ]}
              />
              {[['Missing assets', reportData.missingAssets], ['Damaged assets', reportData.damagedAssets]].map(([heading, assets]) => (
                <section key={heading}>
                  <h3 className="mb-2 text-sm font-semibold">{heading}</h3>
                  <DataTable
                    columns={REPORT_COLUMNS}
                    data={assets.map((x) => ({ ...x, id: x.tag }))}
                    empty={<p className="p-4 text-sm text-muted">None.</p>}
                  />
                </section>
              ))}
            </div>
          </Modal>
        )}

      </div>
    </DashboardLayout>
  );
};

export default AuditDirectory;
