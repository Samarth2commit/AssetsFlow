import { Button, Drawer, Facts } from '../components/ui';
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { humanize } from '../services/format';
import DashboardLayout from '../layouts/DashboardLayout';
import api from '../services/api';
import DataTable from '../components/DataTable';
import { Clock, User, Globe, Search, Eye, FileSpreadsheet } from 'lucide-react';

export const ActivityTrail = () => {
  const { user } = useAuth();

  // Search & Filters states
  const [searchQuery, setSearchQuery] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  // Fetch activity logs
  const { data: logsData, isLoading } = useQuery({
    queryKey: ['activity-logs', searchQuery, moduleFilter, actionFilter, startDate, endDate],
    queryFn: async () => {
      const params = {};
      if (searchQuery) params.search = searchQuery;
      if (moduleFilter) params.module = moduleFilter;
      if (actionFilter) params.action = actionFilter;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      const res = await api.get('/api/activity', { params });
      return res.data.data;
    },
  });

  const getActionColor = (action) => {
    if (action.includes('CREATE')) return 'text-success bg-success-soft border-success-line';
    if (action.includes('DELETE')) return 'text-danger bg-danger-soft border-danger-line';
    if (action.includes('UPDATE')) return 'text-warning bg-warning-soft border-warning-line';
    return 'text-primary bg-primary-light/10 border-primary/20';
  };

  const handleExportCSV = () => {
    if (!logsData || logsData.length === 0) return;
    
    const headers = ['Time', 'User', 'Module', 'Action', 'Entity ID', 'IP Address', 'Browser/User-Agent'];
    const rows = logsData.map((log) => [
      new Date(log.createdAt).toLocaleString(),
      log.user?.name || 'System',
      log.module,
      log.action,
      log.entityId || 'N/A',
      log.ipAddress || 'N/A',
      log.browser || 'N/A',
    ]);

    const csvContent = [headers.join(','), ...rows.map((e) => e.map(val => `"${val.replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `activity_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const columns = [
    {
      header: 'Time stamp',
      accessor: 'createdAt',
      render: (row) => (
        <div className="flex items-center gap-1.5 text-xs text-muted">
          <Clock className="w-3.5 h-3.5 text-muted" />
          <span>{new Date(row.createdAt).toLocaleString()}</span>
        </div>
      ),
    },
    {
      header: 'User',
      accessor: 'user',
      render: (row) => (
        <div>
          <span className="font-medium text-fg block">{row.user?.name || 'System'}</span>
          <span className="text-xs text-muted block">{row.user?.email || 'automated@system.com'}</span>
        </div>
      ),
    },
    {
      header: 'Module',
      accessor: 'module',
      render: (row) => (
        <span className="font-semibold text-muted">{row.module}</span>
      ),
    },
    {
      header: 'Action',
      accessor: 'action',
      render: (row) => (
        <span className={`text-xs font-medium px-2 py-0.5 rounded border ${getActionColor(row.action)}`}>
          {row.action.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      header: 'IP Address',
      accessor: 'ipAddress',
      render: (row) => (
        <div className="flex items-center gap-1 text-xs text-muted font-semibold font-mono">
          <Globe className="w-3 h-3 text-muted" />
          <span>{row.ipAddress || '127.0.0.1'}</span>
        </div>
      ),
    },
    {
      header: 'Actions',
      render: (row) => (
        <button
          onClick={() => setSelectedLog(row)}
          className="text-primary hover:text-primary-hover font-medium text-xs flex items-center gap-1"
        >
          <Eye className="w-4 h-4" />
          <span>View Details</span>
        </button>
      ),
    },
  ];

  return (
    <DashboardLayout
      title="Activity log"
      breadcrumbs={[{ label: 'Home', path: '/dashboard' }, { label: 'Activity log' }]}
    >
      <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
        
        {/* Filters control pane */}
        <div className="bg-surface p-5 border border-line rounded-xl shadow-sm space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-semibold">
            <div className="space-y-1">
              <label className="text-muted">Search target</label>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted" />
                <input
                  type="text"
                  placeholder="User, module, action..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="control h-10 pl-9"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="activitytrail-1" className="text-muted">Module Scope</label>
              <select id="activitytrail-1"
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                className="control h-10"
              >
                <option value="">All Modules</option>
                <option value="User">Employee / User</option>
                <option value="Asset">Asset</option>
                <option value="Allocation">Allocation</option>
                <option value="TransferRequest">Transfer Request</option>
                <option value="ReturnRequest">Return Request</option>
                <option value="Booking">Resource Booking</option>
                <option value="MaintenanceRequest">Maintenance</option>
                <option value="Department">Department</option>
                <option value="AuditCycle">Audit Cycle</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="activitytrail-2" className="text-muted">Start Date</label>
              <input id="activitytrail-2"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="control h-10"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="activitytrail-3" className="text-muted">End Date</label>
              <input id="activitytrail-3"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="control h-10"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button
              onClick={handleExportCSV}
              disabled={!logsData || logsData.length === 0}
            >
              <FileSpreadsheet className="w-4 h-4 text-success" />
              <span>Export CSV Audit Trail</span>
            </Button>
          </div>
        </div>

        {/* Logs Table */}
        <div className="bg-surface border border-line rounded-xl shadow-sm overflow-hidden">
          <DataTable
            columns={columns}
            data={logsData || []}
            isLoading={isLoading}
            emptyMessage="No activity log records found matching the specifications."
          />
        </div>

        {selectedLog && (
          <Drawer isOpen wide onClose={() => setSelectedLog(null)} title="What changed">
            <div className="space-y-6">
              <Facts
                items={[
                  ['Action', humanize(selectedLog.action)], ['Module', selectedLog.module], ['By', selectedLog.user?.name || 'System'],
                  ['IP address', selectedLog.ipAddress], ['Browser', selectedLog.browser], ['Record', selectedLog.entityId],
                ]}
              />
              <div className="grid gap-4 md:grid-cols-2">
                {[['Before', selectedLog.oldValue, 'Nothing before this'], ['After', selectedLog.newValue, 'Nothing recorded after this']].map(([label, value, none]) => (
                  <section key={label} className="min-w-0">
                    <h3 className="mb-2 text-sm font-semibold">{label}</h3>
                    <pre tabIndex={0} className="max-h-96 overflow-auto rounded-control border border-line bg-sunken p-3 font-mono text-xs">{value ? JSON.stringify(value, null, 2) : none}</pre>
                  </section>
                ))}
              </div>
            </div>
          </Drawer>
        )}

      </div>
    </DashboardLayout>
  );
};

export default ActivityTrail;
