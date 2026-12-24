import React from 'react';
import { ChevronUp, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import LoadingSkeleton from './LoadingSkeleton';

export const DataTable = ({
  columns = [],
  data = [],
  isLoading = false,
  sortBy = '',
  sortOrder = 'desc',
  onSort = () => {},
  onPageChange = () => {},
  pagination, // the API's `meta`, or pass the four values below
  page = pagination?.page ?? 1,
  totalPages = pagination?.totalPages ?? 1,
  totalCount = pagination?.total ?? 0,
  limit = pagination?.limit ?? 20,
}) => {
  // Normalize column definitions to support both:
  // 1. key / label / render / sortable (Phase 2 style)
  // 2. sortBy / header / accessor (Phase 3/4 style)
  const normalizedColumns = columns.map((col, idx) => {
    const key = col.key || col.sortBy || col.header || `col-${idx}`;
    const label = col.label || col.header || '';
    const sortable = col.sortable || !!col.sortBy;
    const render = col.render || col.accessor;
    return {
      key,
      label,
      sortable,
      render,
      className: col.className || '',
    };
  });

  const handleSort = (key, sortable) => {
    if (!sortable) return;
    const nextOrder = sortBy === key && sortOrder === 'asc' ? 'desc' : 'asc';
    onSort(key, nextOrder);
  };

  const startRecord = (page - 1) * limit + 1;
  const endRecord = Math.min(page * limit, totalCount);

  return (
    <div className="bg-surface rounded-xl border border-line shadow-sm overflow-hidden flex flex-col">
      {/* Table Container */}
      <div className="overflow-x-auto relative max-h-[500px]">
        <table className="min-w-full divide-y divide-line text-left text-sm">
          {/* Sticky Header */}
          <thead className="bg-canvas text-muted font-bold text-xs uppercase tracking-wider sticky top-0 z-10 border-b border-line">
            <tr>
              {normalizedColumns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => handleSort(col.key, col.sortable)}
                  className={`px-6 py-4 select-none ${
                    col.sortable ? 'cursor-pointer hover:bg-primary-light hover:text-primary' : ''
                  } transition-colors ${col.className || ''}`}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{col.label}</span>
                    {col.sortable && sortBy === col.key && (
                      sortOrder === 'asc' ? (
                        <ChevronUp className="w-3.5 h-3.5 text-primary shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-primary shrink-0" />
                      )
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          {/* Table Body */}
          <tbody className="divide-y divide-line bg-surface text-fg">
            {isLoading ? (
              <tr>
                <td colSpan={normalizedColumns.length} className="px-6 py-8">
                  <LoadingSkeleton count={4} />
                </td>
              </tr>
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={normalizedColumns.length} className="px-6 py-12 text-center text-muted">
                  <div className="flex flex-col items-center justify-center space-y-2">
                    <span className="text-3xl">📭</span>
                    <p className="font-medium text-sm">No records found matching current criteria.</p>
                  </div>
                </td>
              </tr>
            ) : (
              data.map((item, index) => (
                <tr
                  key={item.id || item.uuid || index}
                  className="hover:bg-canvas/50 transition-colors group"
                >
                  {normalizedColumns.map((col) => (
                    <td key={col.key} className={`px-6 py-3.5 whitespace-nowrap ${col.className || ''}`}>
                      {col.render ? col.render(item, index) : item[col.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="px-6 py-4 bg-surface border-t border-line flex items-center justify-between text-xs text-muted">
          <div>
            Showing <span className="font-semibold text-fg">{startRecord}</span> to{' '}
            <span className="font-semibold text-fg">{endRecord}</span> of{' '}
            <span className="font-semibold text-fg">{totalCount}</span> entries
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onPageChange(page - 1)}
              disabled={page === 1}
              className="p-1.5 rounded-md border border-line hover:bg-canvas disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {Array.from({ length: totalPages }).map((_, idx) => {
              const currPage = idx + 1;
              return (
                <button
                  key={currPage}
                  onClick={() => onPageChange(currPage)}
                  className={`w-7 h-7 font-semibold rounded-md border text-center transition-all-custom ${
                    page === currPage
                      ? 'bg-primary border-primary text-white'
                      : 'border-line hover:bg-canvas text-fg'
                  }`}
                >
                  {currPage}
                </button>
              );
            })}

            <button
              onClick={() => onPageChange(page + 1)}
              disabled={page === totalPages}
              className="p-1.5 rounded-md border border-line hover:bg-canvas disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataTable;
