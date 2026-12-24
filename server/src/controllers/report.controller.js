import * as reports from '../services/report.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { toCsv, toXlsx } from '../utils/spreadsheet.js';
import { exportSchema, recordsSchema, reportSchema } from '../validators/report.validator.js';

export const getReport = asyncHandler(async (req, res) => {
  res.json(new ApiResponse(200, await reports.getReport(req.user, reportSchema.parse(req.query)), 'Report retrieved'));
});

export const getRecords = asyncHandler(async (req, res) => {
  res.json(new ApiResponse(200, await reports.getRecords(req.user, req.params.kind, recordsSchema.parse(req.query)), 'Records retrieved'));
});

/** The first sheet says what the file covers and how each figure is worked out. */
const aboutSheet = ({ filters, sections }) => ({
  title: 'About',
  wrap: true,
  columns: [{ key: 'name', label: 'Report', type: 'text' }, { key: 'value', label: 'How it is worked out', type: 'text' }],
  rows: [
    { name: 'Period', value: `${filters.from} to ${filters.to}` },
    { name: 'Department', value: filters.department },
    { name: 'Category', value: filters.category },
    { name: 'Time zone', value: filters.tz },
    ...sections.map((s) => ({ name: s.title, value: s.about })),
  ],
});

export const exportReport = asyncHandler(async (req, res) => {
  const query = exportSchema.parse(req.query);
  const data = await reports.getExport(req.user, query);
  res.attachment(`assetflow-${query.section ?? 'report'}-${data.filters.from}-to-${data.filters.to}.${query.format}`);
  if (query.format === 'csv') return res.type('text/csv; charset=utf-8').send(toCsv(data.sections[0]));
  return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(toXlsx([aboutSheet(data), ...data.sections]));
});
