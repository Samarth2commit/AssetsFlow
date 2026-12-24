import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { UserMinus } from 'lucide-react';
import api from '../../services/api';
import { formatDate, humanize } from '../../services/format';
import { fetchDepartments } from '../../services/lookups';
import { useAuth } from '../../contexts/AuthContext';
import ConfirmationDialog from '../ConfirmationDialog';
import SearchBar from '../SearchBar';
import StatusBadge from '../StatusBadge';
import { AssetTag, Badge, Button, Drawer, EmptyState, Select, Table } from '../ui';
import { useListState, useSave } from './hooks';

const ROLES = { EMPLOYEE: 'Employee', DEPARTMENT_HEAD: 'Department Head', ASSET_MANAGER: 'Asset Manager', ADMIN: 'Admin' };
const OPEN = ['ACTIVE', 'OVERDUE', 'TRANSFER_PENDING'];
const get = async (url, params) => (await api.get(url, { params })).data.data ?? [];

const PersonDrawer = ({ person, departments, onClose }) => {
  const { user } = useAuth();
  const [confirm, setConfirm] = useState(null); // { title, message, text, run }
  const done = () => setConfirm(null);
  const setDepartment = useSave((departmentId) => api.patch(`/api/employees/${person.uuid}/department`, { departmentId: departmentId || null }), 'Department changed');
  const setRole = useSave((role) => api.patch(`/api/employees/${person.uuid}/role`, { role }), 'Role changed', done);
  // The server refuses to deactivate someone who still holds things until that is confirmed
  const setStatus = useSave(
    ({ status, confirm: sure }) => api.patch(`/api/employees/${person.uuid}/status`, { status, confirm: sure }).catch((e) => {
      if (e.response?.data?.errors?.[0]?.code !== 'STILL_HOLDS') throw e;
      return { warning: e.response.data.message };
    }),
    ({ status }, { warning }) => !warning && (status === 'ACTIVE' ? 'Account is active again' : 'Account deactivated'),
    ({ warning }) => setConfirm(warning ? { title: 'They still hold things', message: warning, text: 'Deactivate anyway', run: () => setStatus.mutate({ status: 'INACTIVE', confirm: true }) } : null),
  );

  const { data: held = [] } = useQuery({
    queryKey: ['allocations', 'person', person.uuid],
    queryFn: async () => (await get('/api/allocations', { employeeId: person.uuid, limit: 100 })).filter((a) => OPEN.includes(a.status)),
  });
  const isSelf = person.uuid === user.uuid;
  const isActive = person.status === 'ACTIVE';

  return (
    <Drawer isOpen onClose={onClose} title={person.name}>
      <div className="space-y-6">
        <div className="space-y-1 text-sm">
          <p className="break-words">{person.email}</p>
          <p className="text-muted">Joined {formatDate(person.createdAt)}</p>
          <StatusBadge status={person.status} />
        </div>
        <div className="space-y-4">
          <Select label="Department" value={person.departmentId ?? ''} disabled={setDepartment.isPending} onChange={(e) => setDepartment.mutate(e.target.value)} hint={person.role === 'DEPARTMENT_HEAD' ? 'Moving a Department Head makes them an Employee.' : undefined}>
            <option value="">No department</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select
            label="Role" value={person.role} disabled={isSelf} hint={isSelf ? 'You cannot change your own role.' : undefined}
            onChange={({ target: { value: role } }) => setConfirm({
              title: `Make ${person.name} ${/^[AE]/.test(ROLES[role]) ? 'an' : 'a'} ${ROLES[role]}?`, text: 'Change role',
              message: 'This changes what they can see and do straight away.', run: () => setRole.mutate(role),
            })}
          >
            {Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </div>
        <section>
          <h3 className="text-sm font-semibold">Assets held <span className="ml-1 font-normal text-muted">{held.length}</span></h3>
          {held.length === 0 ? <p className="mt-2 text-sm text-muted">None.</p> : (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {held.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link to={`/assets/${a.assetId}`} className="min-w-0"><span className="block truncate underline-offset-2 hover:underline">{a.asset.name}</span><AssetTag>{a.asset.assetTag}</AssetTag></Link>
                  {a.status !== 'ACTIVE' && <Badge tone={a.status === 'OVERDUE' ? 'danger' : 'warning'}>{humanize(a.status)}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </section>
        {!isSelf && isActive && <Button to={`/onboarding?tab=offboard&person=${person.uuid}`} icon={UserMinus} className="w-full">Offboard</Button>}
        {!isSelf && (
          <Button
            variant={isActive ? 'danger' : 'secondary'} loading={setStatus.isPending} className="w-full"
            onClick={() => (isActive ? setConfirm({
              title: `Deactivate ${person.name}?`, text: 'Deactivate',
              message: 'They are logged out and cannot log in again until you reactivate the account.',
              run: () => setStatus.mutate({ status: 'INACTIVE' }),
            }) : setStatus.mutate({ status: 'ACTIVE' }))}
          >
            {isActive ? 'Deactivate account' : 'Activate account'}
          </Button>
        )}
      </div>
      <ConfirmationDialog isOpen={Boolean(confirm)} onClose={done} onConfirm={confirm?.run} isLoading={setRole.isPending || setStatus.isPending} title={confirm?.title} message={confirm?.message} confirmText={confirm?.text} />
    </Drawer>
  );
};

export const People = () => {
  const list = useListState();
  const [params, setParams] = useSearchParams();
  const [role, setRole] = useState('');
  const [openId, setOpenId] = useState(null);
  const departmentId = params.get('department') ?? '';
  const { data: departments = [] } = useQuery({ queryKey: ['lookup', 'departments'], queryFn: fetchDepartments });
  const query = { ...list.query, role: role || undefined, departmentId: departmentId || undefined };
  const { data, isPending } = useQuery({
    queryKey: ['employees', query],
    queryFn: async () => (await api.get('/api/employees', { params: query })).data,
    placeholderData: keepPreviousData,
  });
  // Someone given a department drops out of the "No department" list; keep their panel open
  const { data: person } = useQuery({
    queryKey: ['employees', 'one', openId],
    queryFn: async () => (await api.get(`/api/employees/${openId}`)).data.data,
    enabled: Boolean(openId),
    placeholderData: () => data?.data.find((p) => p.uuid === openId),
  });

  const columns = [
    {
      key: 'name', label: 'Name', sortable: true, title: true,
      render: (p) => <div><button type="button" onClick={() => setOpenId(p.uuid)} className="font-medium underline-offset-2 hover:underline">{p.name}</button><span className="block text-xs text-muted">{p.email}</span></div>,
    },
    { key: 'department', label: 'Department', render: (p) => p.department?.name ?? <Badge tone="warning">No department</Badge> },
    { key: 'role', label: 'Role', sortable: true, render: (p) => ROLES[p.role] },
    { key: 'status', label: 'Status', sortable: true, render: (p) => <StatusBadge status={p.status} /> },
    { key: 'actions', label: '', className: 'md:text-right', render: (p) => <Button size="sm" onClick={() => setOpenId(p.uuid)} aria-label={`Manage ${p.name}`}>Manage</Button> },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
        <SearchBar value={list.query.search} onChange={list.setSearch} placeholder="Search name or email" />
        <Select aria-label="Role" value={role} onChange={(e) => { setRole(e.target.value); list.setPage(1); }} className="sm:w-44">
          <option value="">All roles</option>
          {Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
        <Select aria-label="Department" value={departmentId} onChange={(e) => { setParams({ tab: 'people', ...(e.target.value ? { department: e.target.value } : {}) }, { replace: true }); list.setPage(1); }} className="sm:w-52">
          <option value="">All departments</option>
          <option value="none">No department</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
      </div>
      <Table columns={columns} data={data?.data} isLoading={isPending} pagination={data?.meta} {...list.table} empty={<EmptyState title="No one matches">People appear here once they sign up.</EmptyState>} />
      {openId && person && <PersonDrawer person={person} departments={departments} onClose={() => setOpenId(null)} />}
    </div>
  );
};

export default People;
