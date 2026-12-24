import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../../services/format';
import { useToast } from '../../contexts/ToastContext';

/** One save for the organisation screens: message, refresh, and an error the person can act on. */
export const useSave = (mutationFn, message, onDone) => {
  const { addToast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (res, input) => { addToast(typeof message === 'function' ? message(input) : message, 'success'); onDone?.(res); },
    onError: (e) => addToast(errorMessage(e, 'That did not save. Try again.'), 'error'),
    onSettled: () => ['departments', 'categories', 'employees', 'lookup', 'home'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] })),
  });
};

/** Search, sort and page for one list */
export const useListState = () => {
  const [state, setState] = useState({ search: '', page: 1, sortBy: 'name', order: 'asc' });
  return {
    query: { ...state, limit: 10 },
    setSearch: (search) => setState({ ...state, search, page: 1 }),
    setPage: (page) => setState({ ...state, page }),
    table: { sortBy: state.sortBy, sortOrder: state.order, onSort: (sortBy, order) => setState({ ...state, sortBy, order }), onPageChange: (page) => setState({ ...state, page }) },
  };
};
