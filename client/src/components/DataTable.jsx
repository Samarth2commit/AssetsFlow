import React from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { EmptyState } from './ui/EmptyState';
import { SkeletonRows } from './ui/Skeleton';
import Button from './ui/Button';

/** First, last and the pages around the current one, with gaps as null */
const pageList = (page, total) => {
  const wanted = [...new Set([1, page - 1, page, page + 1, total])].filter((p) => p >= 1 && p <= total);
  return wanted.flatMap((p, i) => (i && p - wanted[i - 1] > 1 ? [null, p] : [p]));
};

/**
 * Columns are { key, label, render, sortable, className, title }, or the older { sortBy, header, accessor }.
 * On phones each row becomes a block; mark the column that names the row with `title: true`.
 */
export const DataTable = ({
  columns = [],
  data = [],
  isLoading = false,
  sortBy = '',
  sortOrder = 'desc',
  onSort = () => {},
  onPageChange = () => {},
  empty,
  pagination, // the API's `meta`, or pass the four values below
  page = pagination?.page ?? 1,
  totalPages = pagination?.totalPages ?? 1,
  totalCount = pagination?.total ?? 0,
  limit = pagination?.limit ?? 20,
}) => {
  const cols = columns.map((col, i) => ({
    key: col.key || col.sortBy || col.header || `col-${i}`,
    label: col.label || col.header || '',
    sortable: col.sortable || Boolean(col.sortBy),
    render: col.render || col.accessor,
    className: col.className || '',
    title: col.title,
  }));
  const sort = (key) => onSort(key, sortBy === key && sortOrder === 'asc' ? 'desc' : 'asc');

  return (
    <div className="overflow-hidden rounded-card border border-line bg-surface shadow-raised">
      <div className="overflow-x-auto">
        <table className="list-table w-full text-left text-sm">
          <thead className="border-b border-line bg-sunken text-xs text-muted">
            <tr>
              {cols.map((col) => {
                const active = col.sortable && sortBy === col.key;
                const Arrow = sortOrder === 'asc' ? ArrowUp : ArrowDown;
                return (
                  <th key={col.key} scope="col" aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined} className={`whitespace-nowrap px-4 py-2.5 font-medium ${col.className}`}>
                    {col.sortable ? (
                      <button type="button" onClick={() => sort(col.key)} className="inline-flex items-center gap-1 hover:text-fg">
                        {col.label}
                        {active && <Arrow className="h-3.5 w-3.5" aria-hidden="true" />}
                      </button>
                    ) : col.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {!isLoading && data.map((item, index) => (
              <tr key={item.id || item.uuid || index} className="hover:bg-sunken/60">
                {cols.map((col) => (
                  <td key={col.key} data-label={col.label} className={`whitespace-nowrap px-4 py-2.5 ${col.title ? 'list-title' : ''} ${col.className}`}>
                    {col.render ? col.render(item, index) : item[col.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isLoading && <SkeletonRows rows={5} />}
      {!isLoading && data.length === 0 && (empty ?? <EmptyState title="Nothing found">Try a different search or remove a filter.</EmptyState>)}

      {totalPages > 1 && (
        <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-sm">
          <p className="tabular-nums text-muted">{(page - 1) * limit + 1} to {Math.min(page * limit, totalCount)} of {totalCount}</p>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" icon={ChevronLeft} aria-label="Previous page" disabled={page === 1} onClick={() => onPageChange(page - 1)} />
            {pageList(page, totalPages).map((p, i) => (p
              ? <Button key={p} size="icon" variant={p === page ? 'primary' : 'ghost'} aria-current={p === page ? 'page' : undefined} aria-label={`Page ${p}`} onClick={() => onPageChange(p)}>{p}</Button>
              : <span key={`gap-${i}`} className="px-1 text-muted">…</span>))}
            <Button size="icon" variant="ghost" icon={ChevronRight} aria-label="Next page" disabled={page === totalPages} onClick={() => onPageChange(page + 1)} />
          </div>
        </nav>
      )}
    </div>
  );
};

export default DataTable;
