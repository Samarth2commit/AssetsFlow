import api from './api';

const lookup = async (kind, params) => (await api.get(`/api/lookups/${kind}`, { params })).data.data;

// Names for dropdowns, readable by every role. The admin endpoints of the same name are not.
export const fetchDepartments = () => lookup('departments');
export const fetchCategories = () => lookup('categories');
export const fetchEmployees = (params) => lookup('employees', params);

export const employeeLabel = (e) => (e.department ? `${e.name} (${e.department.name})` : `${e.name} (no department)`);
