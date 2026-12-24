import { Prisma } from '@prisma/client';

/**
 * Sorting for a list. Only the model's own columns count: sorting by a linked record would
 * let someone work out hidden values, such as another person's password hash, from the order.
 */
export const listOrder = (model, { sortBy, order }, fallback, fallbackOrder = 'desc') => {
  const columns = Prisma[`${model}ScalarFieldEnum`];
  return { [Object.hasOwn(columns, sortBy ?? '') ? sortBy : fallback]: ['asc', 'desc'].includes(order) ? order : fallbackOrder };
};
