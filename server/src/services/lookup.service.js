import prisma from '../config/db.js';
import { contextStore } from '../utils/contextStore.js';
import { hideOtherGuests } from './demo.service.js';

const ACTIVE_BY_NAME = { where: { status: 'ACTIVE' }, orderBy: { name: 'asc' } };

export const listDepartments = () =>
  prisma.department.findMany({
    where: { status: 'ACTIVE', deletedAt: null },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, code: true },
  });

export const listCategories = () =>
  prisma.category.findMany({ ...ACTIVE_BY_NAME, select: { id: true, name: true } });

// Deliberately no email or role: every signed-in user can read this list.
export const listEmployees = ({ search, departmentId }) =>
  prisma.user.findMany({
    where: {
      status: 'ACTIVE',
      ...hideOtherGuests(contextStore.getStore()),
      ...(departmentId ? { departmentId } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    },
    orderBy: { name: 'asc' },
    select: { uuid: true, name: true, departmentId: true, department: { select: { id: true, name: true } } },
  });
