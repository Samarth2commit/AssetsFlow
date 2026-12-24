import React from 'react';
import { humanize } from '../services/format';
import Badge from './ui/Badge';

/** Pass `status` (ACTIVE is green, anything else neutral), or `type` and `label` to choose both. */
export const StatusBadge = ({ status, type, label }) => (
  <Badge tone={type ?? (status === 'ACTIVE' ? 'success' : 'neutral')}>{humanize(label ?? status)}</Badge>
);

export default StatusBadge;
