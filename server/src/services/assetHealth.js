/**
 * A 0 to 100 health score from fixed rules. It starts at 100 and takes points off, and every
 * point taken off has a reason. A fact that is not recorded takes nothing off and is listed.
 */

const DAY = 86_400_000;
const CONDITION_POINTS = { NEW: 0, GOOD: 0, FAIR: 10, POOR: 25, DAMAGED: 35 };
const LEVELS = [[75, 'Healthy'], [50, 'Watch'], [30, 'Plan replacement'], [0, 'Replace']];
const OUT_OF_SERVICE = ['LOST', 'RETIRED', 'DISPOSED'];

/** Which requests count as repairs: the last 12 months, without planned services */
export const isRecentRepair = (now = new Date()) => (r) => !r.dueDate && now - new Date(r.createdAt) <= 365 * DAY;

const years = (n) => `${n.toFixed(1).replace(/\.0$/, '')} ${n === 1 ? 'year' : 'years'}`;

/**
 * `repairs` are problems reported in the last 12 months, leaving out declined ones and
 * planned services: [{ priority, createdAt }]. Critical ones count extra for 6 months.
 */
export const assetHealth = ({ status, condition, acquisitionDate, lifeYears, warrantyExpiry, repairs }, now = new Date()) => {
  if (OUT_OF_SERVICE.includes(status)) return null;
  const reasons = [];
  const missing = [];
  const take = (points, reason) => { if (points > 0) reasons.push({ points, reason }); };

  if (acquisitionDate && lifeYears > 0) {
    const age = Math.max(0, now - new Date(acquisitionDate)) / (365.25 * DAY);
    const used = age / lifeYears;
    // Nothing for the first half of its life, 30 at the end of it, 40 at most
    take(Math.min(40, Math.round(Math.max(0, used - 0.5) * 60)), used >= 1
      ? `Past its expected life of ${years(lifeYears)}`
      : `${years(age)} into an expected life of ${years(lifeYears)}`);
  } else {
    missing.push(acquisitionDate ? 'Expected life of its category' : 'Purchase date');
  }

  take(CONDITION_POINTS[condition] ?? 0, `Condition is ${String(condition).toLowerCase()}`);

  take(Math.min(24, repairs.length * 6), `${repairs.length} ${repairs.length === 1 ? 'repair' : 'repairs'} in 12 months`);
  const critical = repairs.filter((r) => r.priority === 'CRITICAL' && now - new Date(r.createdAt) <= 183 * DAY).length;
  take(Math.min(20, critical * 10), `${critical} critical ${critical === 1 ? 'repair' : 'repairs'} in 6 months`);

  if (!warrantyExpiry) missing.push('Warranty end date');
  else if (new Date(warrantyExpiry) < now) take(5, 'Warranty has ended');

  const score = Math.max(0, 100 - reasons.reduce((sum, r) => sum + r.points, 0));
  return { score, suggestion: LEVELS.find(([least]) => score >= least)[1], reasons: reasons.sort((a, b) => b.points - a.points), missing };
};
