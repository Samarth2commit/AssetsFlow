import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import api from '../services/api';
import { employeeLabel, fetchDepartments, fetchEmployees } from '../services/lookups';

import { Button, Input, Menu, Select, Textarea } from '../components/ui';
import TransferAssetModal from '../components/TransferAssetModal';
import AllocationTabs from '../components/AllocationTabs';
import DashboardLayout from '../layouts/DashboardLayout';
import DataTable from '../components/DataTable';
import SearchBar from '../components/SearchBar';
import StatusBadge from '../components/StatusBadge';
import Drawer from '../components/Drawer';
import Modal from '../components/Modal';
import ConfirmationDialog from '../components/ConfirmationDialog';
import { LoadingSkeleton } from '../components/LoadingSkeleton';

import { Ellipsis, Plus, Search, SlidersHorizontal, ArrowLeftRight, CornerDownLeft, FileText } from 'lucide-react';

export const AllocationsDashboard = () => {
  const { user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isAdminOrManager = user?.role === 'ADMIN' || user?.role === 'ASSET_MANAGER';
  const isDeptHead = user?.role === 'DEPARTMENT_HEAD';
  const isEmployee = user?.role === 'EMPLOYEE';
  const canAllocate = isAdminOrManager || isDeptHead;

  // Search & Params
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parseInt(searchParams.get('page')) || 1;
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [debouncedSearch, setDebouncedSearch] = useState(search);

  // Local Filter States
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [empFilter, setEmpFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // UI Open States
  const [isAllocateOpen, setIsAllocateOpen] = useState(false);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  
  // Direct Actions Form Modals
  
  // Transfer Modal State
  const [transferTarget, setTransferTarget] = useState(null);

  // Return Modal State
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnCondition, setReturnCondition] = useState('GOOD');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnPhoto, setReturnPhoto] = useState(null);
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);

  // Allocate Drawer Form State
  const [allocateAssetId, setAllocateAssetId] = useState('');
  const [allocateEmployeeId, setAllocateEmployeeId] = useState('');
  const [allocateDepartmentId, setAllocateDepartmentId] = useState('');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [conditionAtAllocation, setConditionAtAllocation] = useState('NEW');
  const [remarks, setRemarks] = useState('');

  // Debouncer
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setSearchParams({ page: '1' });
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // Fetch departments & categories
  const { data: departments } = useQuery({
    queryKey: ['lookup', 'departments'],
    queryFn: fetchDepartments,
  });

  // Fetch active employees — scope to dept for DEPARTMENT_HEAD
  const { data: employees } = useQuery({
    queryKey: ['employees-all-list', user?.role, user?.departmentId],
    queryFn: () => fetchEmployees(user?.role === 'DEPARTMENT_HEAD' ? { departmentId: user.departmentId } : undefined),
  });

  // Fetch available assets for direct allocation — scope to dept for DEPARTMENT_HEAD
  const { data: availableAssets } = useQuery({
    queryKey: ['available-assets-list', user?.role, user?.departmentId],
    queryFn: async () => {
      const params = { limit: 100, status: 'AVAILABLE' };
      if (isDeptHead && user?.departmentId) {
        params.departmentId = user.departmentId;
      }
      const res = await api.get('/api/assets', { params });
      return res.data.data;
    },
    enabled: isAllocateOpen,
  });

  // Fetch Allocations List
  const { data: allocationsData, isLoading } = useQuery({
    queryKey: ['allocations', page, debouncedSearch, statusFilter, deptFilter, empFilter, startDate, endDate],
    queryFn: async () => {
      const params = {
        page,
        limit: 10,
        search: debouncedSearch,
        status: statusFilter,
        departmentId: deptFilter,
        employeeId: empFilter,
        startDate,
        endDate,
      };
      const res = await api.get('/api/allocations', { params });
      return res.data;
    },
  });

  // Direct Allocation Submit
  const allocateMutation = useMutation({
    mutationFn: async (payload) => {
      const res = await api.post('/api/allocations', payload);
      return res.data.data;
    },
    onSuccess: () => {
      addToast('Asset allocated successfully!', 'success');
      queryClient.invalidateQueries({ queryKey: ['allocations'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setIsAllocateOpen(false);
      resetAllocateForm();
    },
    onError: (err) => {
      addToast(err.response?.data?.message || 'Failed to allocate asset', 'error');
      const held = err.response?.data?.errors?.[0];
      if (held?.code === 'ASSET_HELD') {
        // Someone else holds it: offer a transfer to the person just chosen
        const asset = availableAssets?.find((a) => a.id === allocateAssetId);
        setTransferTarget({ id: held.allocationId, employeeId: held.holderId, assetName: asset?.name ?? 'This asset', holderName: held.holderName, initialEmployeeId: allocateEmployeeId });
        setIsAllocateOpen(false);
      }
    },
  });

  // Sync direct allocate department when employee changes
  useEffect(() => {
    if (allocateEmployeeId && employees) {
      const selected = employees.find(e => e.uuid === allocateEmployeeId);
      if (selected?.departmentId) {
        setAllocateDepartmentId(selected.departmentId);
      }
    }
  }, [allocateEmployeeId, employees]);

  const resetAllocateForm = () => {
    setAllocateAssetId('');
    setAllocateEmployeeId('');
    setAllocateDepartmentId('');
    setExpectedReturnDate('');
    setConditionAtAllocation('NEW');
    setRemarks('');
  };

  const handleAllocateSubmit = (e) => {
    e.preventDefault();
    if (!allocateAssetId || !allocateEmployeeId || !allocateDepartmentId) {
      addToast('Please fill in all required fields', 'error');
      return;
    }
    allocateMutation.mutate({
      assetId: allocateAssetId,
      employeeId: allocateEmployeeId,
      departmentId: allocateDepartmentId,
      expectedReturnDate: expectedReturnDate || null,
      conditionAtAllocation,
      remarks,
    });
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    setIsSubmittingReturn(true);

    const formData = new FormData();
    formData.append('allocationId', returnTarget.id);
    formData.append('condition', returnCondition);
    if (returnNotes) formData.append('notes', returnNotes);
    if (returnPhoto) formData.append('file', returnPhoto);

    try {
      await api.post('/api/allocations/returns', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      addToast('Return request raised successfully', 'success');
      queryClient.invalidateQueries({ queryKey: ['allocations'] });
      queryClient.invalidateQueries({ queryKey: ['home'] });
      setReturnTarget(null);
      setReturnNotes('');
      setReturnPhoto(null);
    } catch (err) {
      addToast(err.response?.data?.message || 'Failed to submit return request', 'error');
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  const tableColumns = [
    {
      header: 'Asset',
      accessor: (row) => (
        <div>
          <span className="font-medium text-fg block">{row.asset.name}</span>
          <span className="asset-tag">
            {row.asset.assetTag}
          </span>
        </div>
      ),
    },
    {
      header: 'Held by',
      accessor: (row) => (
        <div>
          <span className="font-medium text-fg block">{row.employee.name}</span>
          <span className="text-xs text-muted block">{row.employee.email}</span>
        </div>
      ),
    },
    {
      header: 'Department',
      accessor: (row) => (
        <span className="font-semibold text-xs text-muted">
          {row.department.name} ({row.department.code})
        </span>
      ),
    },
    {
      header: 'Since',
      accessor: (row) => <span className="text-xs">{new Date(row.allocatedDate).toLocaleDateString()}</span>,
    },
    {
      header: 'Due back',
      accessor: (row) => (
        <span className={`text-xs ${row.isOverdue ? 'text-danger font-medium' : ''}`}>
          {row.expectedReturnDate ? new Date(row.expectedReturnDate).toLocaleDateString() : 'No date set'}
        </span>
      ),
    },
    {
      header: 'Status',
      accessor: (row) => {
        let type = 'neutral';
        if (row.status === 'ACTIVE') type = 'success';
        if (row.status === 'TRANSFER_PENDING') type = 'warning';
        if (['OVERDUE', 'LOST'].includes(row.status) || row.isOverdue) type = 'danger';
        return <StatusBadge type={type} label={row.isOverdue ? 'OVERDUE' : row.status} />;
      },
    },
    {
      header: 'Actions',
      accessor: (row) => {
        const canAct = ['ACTIVE', 'OVERDUE'].includes(row.status) && (isAdminOrManager || isDeptHead || row.employeeId === user?.uuid);
        return (
          <Menu
            variant="ghost"
            size="icon"
            icon={Ellipsis}
            aria-label={`Actions for ${row.asset?.assetTag}`}
            items={[
              { label: 'Open asset', icon: FileText, to: `/assets/${row.assetId}` },
              canAct && { label: 'Request transfer', icon: ArrowLeftRight, onSelect: () => { setTransferTarget({ ...row, assetName: row.asset.name, holderName: row.employee?.name ?? 'someone else' }); } },
              canAct && { label: 'Request return', icon: CornerDownLeft, onSelect: () => { setReturnTarget(row); } },
            ].filter(Boolean)}
          />
        );
      },
    },
  ];

  return (
    <DashboardLayout
      title="Allocations"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Allocations' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        
        <AllocationTabs />

        {/* List Operations panel */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex-1 max-w-lg">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Asset, tag, serial number or person"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={() => setIsAdvancedOpen(true)}
            >
              <SlidersHorizontal className="w-4 h-4 text-primary" />
              <span>Filters</span>
            </Button>

            {canAllocate && (
              <Button
                onClick={() => setIsAllocateOpen(true)}
                variant="primary"
              >
                <Plus className="w-4.5 h-4.5" />
                <span>Allocate asset</span>
              </Button>
            )}
          </div>
        </div>

        {/* Allocations Table */}
        <div className="bg-surface border border-line rounded-card shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="p-6">
              <LoadingSkeleton rows={5} />
            </div>
          ) : (
            <DataTable
              columns={tableColumns}
              data={allocationsData?.data || []}
              pagination={allocationsData?.meta}
              onPageChange={(p) => setSearchParams({ page: String(p) })}
            />
          )}
        </div>

      </div>

      {/*Direct Allocate Drawer */}
      <Drawer
        isOpen={isAllocateOpen}
        onClose={() => { setIsAllocateOpen(false); resetAllocateForm(); }}
        title="Allocate an asset"
      >
        <form onSubmit={handleAllocateSubmit} className="space-y-4 text-sm">
          <div>
            <label htmlFor="allocationsdashboard-1" className="block font-medium text-muted mb-1.5">Asset *</label>
            <select id="allocationsdashboard-1"
              value={allocateAssetId}
              onChange={(e) => setAllocateAssetId(e.target.value)}
              className="control h-10"
              required
            >
              <option value="">Select Asset</option>
              {availableAssets?.map(ass => (
                <option key={ass.id} value={ass.id}>
                  {ass.name} ({ass.assetTag})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="allocationsdashboard-2" className="block font-medium text-muted mb-1.5">Employee *</label>
            <select id="allocationsdashboard-2"
              value={allocateEmployeeId}
              onChange={(e) => setAllocateEmployeeId(e.target.value)}
              className="control h-10"
              required
            >
              <option value="">Select Employee</option>
              {employees?.map(emp => (
                <option key={emp.uuid} value={emp.uuid}>
                  {employeeLabel(emp)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="allocationsdashboard-3" className="block font-medium text-muted mb-1.5">Department *</label>
            <select id="allocationsdashboard-3"
              value={allocateDepartmentId}
              onChange={(e) => setAllocateDepartmentId(e.target.value)}
              className="control h-10"
              required
            >
              <option value="">Select Department</option>
              {departments?.map(dept => (
                <option key={dept.id} value={dept.id}>
                  {dept.name} ({dept.code})
                </option>
              ))}
            </select>
            <span className="text-xs text-muted mt-1 block">Filled in from the person. Kept for reports, even if they move later.</span>
          </div>

          <div>
            <label htmlFor="allocationsdashboard-4" className="block font-medium text-muted mb-1.5">Condition at Allocation</label>
            <select id="allocationsdashboard-4"
              value={conditionAtAllocation}
              onChange={(e) => setConditionAtAllocation(e.target.value)}
              className="control h-10"
            >
              <option value="NEW">New</option>
              <option value="GOOD">Good</option>
              <option value="FAIR">Fair</option>
              <option value="POOR">Poor</option>
              <option value="DAMAGED">Damaged</option>
            </select>
          </div>

          <div>
            <label htmlFor="allocationsdashboard-5" className="block font-medium text-muted mb-1.5">Expected Return Date</label>
            <input id="allocationsdashboard-5"
              type="date"
              value={expectedReturnDate}
              onChange={(e) => setExpectedReturnDate(e.target.value)}
              className="control h-10"
            />
          </div>

          <div>
            <label htmlFor="allocationsdashboard-6" className="block font-medium text-muted mb-1.5">Remarks / Notes</label>
            <textarea id="allocationsdashboard-6"
              rows="3"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="control py-2"
            ></textarea>
          </div>

          <div className="pt-4 flex gap-3">
            <button
              type="button"
              onClick={() => { setIsAllocateOpen(false); resetAllocateForm(); }}
              className="flex-1 py-2 border border-line rounded-lg text-sm font-medium text-fg hover:bg-sunken transition-colors"
            >
              Cancel
            </button>
            <Button
              type="submit"
              disabled={allocateMutation.isPending}
              variant="primary" className="flex-1"
            >
              Allocate
            </Button>
          </div>
        </form>
      </Drawer>

      {/* Filter Drawer */}
      <Drawer
        isOpen={isAdvancedOpen}
        onClose={() => setIsAdvancedOpen(false)}
        title="Advanced Allocation Filters"
      >
        <div className="space-y-4 text-sm">
          <div>
            <label htmlFor="allocationsdashboard-7" className="block font-medium text-muted mb-1">Allocation Status</label>
            <select id="allocationsdashboard-7"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="control h-10"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">In use</option>
              <option value="TRANSFER_PENDING">TRANSFER_PENDING (Moving)</option>
              <option value="OVERDUE">OVERDUE</option>
              <option value="RETURNED">RETURNED (Closed)</option>
              <option value="LOST">LOST (Closed, asset missing)</option>
            </select>
          </div>

          {user?.role !== 'DEPARTMENT_HEAD' && (
            <div>
              <label htmlFor="allocationsdashboard-8" className="block font-medium text-muted mb-1">Department</label>
              <select id="allocationsdashboard-8"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="control h-10"
              >
                <option value="">All Departments</option>
                {departments?.map(d => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="allocationsdashboard-9" className="block font-medium text-muted mb-1">Held by</label>
            <select id="allocationsdashboard-9"
              value={empFilter}
              onChange={(e) => setEmpFilter(e.target.value)}
              className="control h-10"
            >
              <option value="">All Employees</option>
              {employees?.map(emp => (
                <option key={emp.uuid} value={emp.uuid}>{emp.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="allocationsdashboard-10" className="block font-medium text-muted mb-1">Date Range Start</label>
            <input id="allocationsdashboard-10"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="control h-10"
            />
          </div>

          <div>
            <label htmlFor="allocationsdashboard-11" className="block font-medium text-muted mb-1">Date Range End</label>
            <input id="allocationsdashboard-11"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="control h-10"
            />
          </div>

          <div className="pt-4 flex gap-3">
            <button
              onClick={() => {
                setStatusFilter('');
                setDeptFilter('');
                setEmpFilter('');
                setStartDate('');
                setEndDate('');
              }}
              className="flex-1 py-2 border border-line rounded-lg text-sm font-medium text-fg hover:bg-sunken transition-colors"
            >
              Reset
            </button>
            <Button
              onClick={() => setIsAdvancedOpen(false)}
              variant="primary" className="flex-1"
            >
              Apply
            </Button>
          </div>
        </div>
      </Drawer>

      {transferTarget && (
        <TransferAssetModal
          assetName={transferTarget.assetName}
          holderName={transferTarget.holderName}
          allocation={transferTarget}
          initialEmployeeId={transferTarget.initialEmployeeId}
          onClose={() => setTransferTarget(null)}
        />
      )}

      <Modal isOpen={Boolean(returnTarget)} onClose={() => setReturnTarget(null)} title={`Request return of ${returnTarget?.asset.name}`}>
        <form onSubmit={handleReturnSubmit} className="space-y-4">
          <Select
            label="Condition"
            hint={['DAMAGED', 'NEEDS_REPAIR'].includes(returnCondition) ? 'A repair ticket will be opened when it is returned.' : undefined}
            value={returnCondition}
            onChange={(e) => setReturnCondition(e.target.value)}
          >
            <option value="EXCELLENT">Excellent</option>
            <option value="GOOD">Good</option>
            <option value="DAMAGED">Damaged</option>
            <option value="NEEDS_REPAIR">Needs repair</option>
          </Select>
          <Input label="Photo or document" hint="Optional" type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => setReturnPhoto(e.target.files[0])} />
          <Textarea label="Notes" hint="Scratches, missing parts or anything else worth knowing." required value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} />
          <div className="flex justify-end gap-2 pt-1">
            <Button onClick={() => setReturnTarget(null)}>Close</Button>
            <Button type="submit" variant="primary" loading={isSubmittingReturn} disabled={!returnNotes.trim()}>Request return</Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
};

export default AllocationsDashboard;
