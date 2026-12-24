import React, { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Ellipsis, Pencil, Plus, Power } from 'lucide-react';
import api from '../../services/api';
import { fetchDepartments, fetchEmployees, employeeLabel } from '../../services/lookups';
import ConfirmationDialog from '../ConfirmationDialog';
import SearchBar from '../SearchBar';
import StatusBadge from '../StatusBadge';
import { Button, EmptyState, Input, Menu, Modal, Select, Table, Textarea } from '../ui';
import { useListState, useSave } from './hooks';

const DepartmentForm = ({ department, onClose }) => {
  const [form, setForm] = useState({
    name: department?.name ?? '', code: department?.code ?? '', description: department?.description ?? '',
    parentDepartmentId: department?.parentDepartmentId ?? '', headId: department?.head?.uuid ?? '',
  });
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const { data: departments = [] } = useQuery({ queryKey: ['lookup', 'departments'], queryFn: fetchDepartments });
  const { data: employees = [] } = useQuery({ queryKey: ['lookup', 'employees'], queryFn: () => fetchEmployees() });
  const save = useSave(() => {
    const body = { ...form, parentDepartmentId: form.parentDepartmentId || null, headId: form.headId || null };
    return department ? api.put(`/api/departments/${department.id}`, body) : api.post('/api/departments', body);
  }, department ? 'Department saved' : 'Department added', onClose);
  return (
    <Modal isOpen onClose={onClose} title={department ? `Edit ${department.name}` : 'Add a department'}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4">
        <div className="grid grid-cols-[1fr_7rem] gap-3">
          <Input label="Name" required minLength={2} maxLength={100} {...field('name')} />
          <Input label="Code" required maxLength={10} {...field('code')} />
        </div>
        <Select label="Part of" {...field('parentDepartmentId')}>
          <option value="">No parent department</option>
          {departments.filter((d) => d.id !== department?.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
        <Select label="Head" hint="The person chosen becomes a Department Head." {...field('headId')}>
          <option value="">No head</option>
          {employees.map((e) => <option key={e.uuid} value={e.uuid}>{employeeLabel(e)}</option>)}
        </Select>
        <Textarea label="Description" maxLength={500} {...field('description')} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Close</Button>
          <Button type="submit" variant="primary" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Modal>
  );
};

export const Departments = () => {
  const list = useListState();
  const [dialog, setDialog] = useState(null); // { type, item }
  const close = () => setDialog(null);
  const { data, isPending } = useQuery({
    queryKey: ['departments', list.query],
    queryFn: async () => (await api.get('/api/departments', { params: list.query })).data,
    placeholderData: keepPreviousData,
  });
  const setStatus = useSave(({ id, status }) => api.patch(`/api/departments/${id}/status`, { status }), ({ status }) => (status === 'ACTIVE' ? 'Department is active again' : 'Department deactivated'), close);
  const item = dialog?.item;

  const columns = [
    { key: 'name', label: 'Department', sortable: true, title: true, render: (d) => <div className="font-medium">{d.name}<span className="ml-2 font-normal text-muted">{d.code}</span></div> },
    { key: 'head', label: 'Head', render: (d) => d.head?.name ?? <span className="text-muted">No head</span> },
    { key: 'parent', label: 'Part of', render: (d) => d.parentDepartment?.name ?? <span className="text-muted">None</span> },
    { key: 'status', label: 'Status', sortable: true, render: (d) => <StatusBadge status={d.status} /> },
    {
      key: 'actions', label: '', className: 'md:text-right',
      render: (d) => (
        <Menu
          variant="ghost" size="icon" icon={Ellipsis} aria-label={`Actions for ${d.name}`}
          items={[
            { label: 'Edit', icon: Pencil, onSelect: () => setDialog({ type: 'form', item: d }) },
            d.status === 'ACTIVE'
              ? { label: 'Deactivate', icon: Power, danger: true, onSelect: () => setDialog({ type: 'off', item: d }) }
              : { label: 'Activate', icon: Power, onSelect: () => setStatus.mutate({ id: d.id, status: 'ACTIVE' }) },
          ]}
        />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBar value={list.query.search} onChange={list.setSearch} placeholder="Search name or code" />
        <Button variant="primary" icon={Plus} onClick={() => setDialog({ type: 'form' })}>Add department</Button>
      </div>
      <Table columns={columns} data={data?.data} isLoading={isPending} pagination={data?.meta} {...list.table} empty={<EmptyState title="No departments found" />} />
      {dialog?.type === 'form' && <DepartmentForm department={item} onClose={close} />}
      <ConfirmationDialog
        isOpen={dialog?.type === 'off'} onClose={close} isLoading={setStatus.isPending}
        onConfirm={() => setStatus.mutate({ id: item.id, status: 'INACTIVE' })}
        title={`Deactivate ${item?.name}?`} message="It disappears from lists. Move its active people to another department first." confirmText="Deactivate"
      />
    </div>
  );
};

export default Departments;
