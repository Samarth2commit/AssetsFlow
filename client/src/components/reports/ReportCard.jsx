import React, { useState } from 'react';
import { ChartNoAxesColumn, Download, Table2 } from 'lucide-react';
import { Button, Card, EmptyState } from '../ui';
import { show } from './values';

const FIRST_ROWS = 10;

export const ReportTable = ({ section, renderCell }) => {
  const [all, setAll] = useState(false);
  const { rows, columns } = section;
  return (
    <>
      <div className="overflow-x-auto">
        <table className="list-table w-full text-left text-sm print:text-xs">
          <caption className="sr-only">{section.title}</caption>
          <thead className="border-b border-line text-xs text-muted">
            <tr>{columns.map((c) => <th key={c.key} scope="col" className={`whitespace-nowrap px-4 py-2 font-medium print:whitespace-normal print:px-2 ${['number', 'percent'].includes(c.type) ? 'text-right' : ''}`}>{c.label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(all ? rows : rows.slice(0, FIRST_ROWS)).map((row, i) => (
              <tr key={`${row.id}-${i}`}>
                {columns.map((c) => (
                  <td key={c.key} data-label={c.label} className={`px-4 py-2 print:px-2 ${c.key === 'assetTag' ? 'whitespace-nowrap' : ''} ${['number', 'percent'].includes(c.type) ? 'text-right tabular-nums' : ''}`}>
                    {renderCell?.(c, row) ?? show(row[c.key], c.type)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > FIRST_ROWS && !all && <p className="hidden border-t border-line p-2 text-xs text-muted print:block">The first {FIRST_ROWS} of {rows.length}. The Excel file has them all.</p>}
      {rows.length > FIRST_ROWS && (
        <div className="border-t border-line p-2 print:hidden"><Button variant="ghost" size="sm" onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST_ROWS}` : `Show all ${rows.length}`}</Button></div>
      )}
    </>
  );
};

/** A chart that can be read as a table, says how it is worked out, and can be saved. Without `chart` it is a table. */
export const ReportCard = ({ section, chart, empty, onDownload, renderCell, className = '' }) => {
  const [asTable, setAsTable] = useState(false);
  const isEmpty = section.rows.length === 0;
  const table = !chart || asTable;
  return (
    <Card
      title={section.title}
      flush
      className={`break-inside-avoid ${className}`}
      action={!isEmpty && (
        <div className="-mr-2 flex print:hidden">
          {chart && <Button size="icon" variant="ghost" icon={asTable ? ChartNoAxesColumn : Table2} aria-label={asTable ? `Show ${section.title} as a chart` : `Show ${section.title} as a table`} title={asTable ? 'Show the chart' : 'Show as a table'} onClick={() => setAsTable(!asTable)} />}
          <Button size="icon" variant="ghost" icon={Download} aria-label={`Download ${section.title} as CSV`} title="Download as CSV" onClick={() => onDownload('csv', section.id)} />
        </div>
      )}
    >
      <p className="px-4 pt-3 text-xs leading-relaxed text-muted">{section.about}{section.asOfToday && ' As of today, whatever dates you choose.'}</p>
      {isEmpty && <EmptyState title={empty.title}>{empty.text}</EmptyState>}
      {!isEmpty && (table ? <div className="mt-3"><ReportTable section={section} renderCell={renderCell} /></div> : <div className="px-4 pb-4 pt-5">{chart}</div>)}
    </Card>
  );
};

export default ReportCard;
