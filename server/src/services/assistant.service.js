import allocationService from './allocation.service.js';
import assetService from './asset.service.js';
import { getAuditCycles } from './audit.service.js';
import { OPEN_ALLOCATION, overdueCutoff } from './assetState.js';
import bookingService from './booking.service.js';
import { getHome } from './home.service.js';
import { listCategories, listDepartments, listEmployees } from './lookup.service.js';
import maintenanceService from './maintenance.service.js';
import { getExport } from './report.service.js';
import resourceService from './resource.service.js';
import { parseQuestion } from './assistant.parse.js';

/**
 * Answers common questions by calling the same services as the pages, as the signed-in user.
 * It only reads, and it cannot see anything the user could not open themselves.
 */

const DAY = 86_400_000;
const SHOWN = 10;
const PAGE = 200;
const MANAGERS = ['ADMIN', 'ASSET_MANAGER'];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lower = (value) => String(value ?? '').replace(/_/g, ' ').toLowerCase();
const day = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const url = (path, params = {}) => {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return query ? `${path}?${query}` : path;
};

const say = (text, extra = {}) => ({ understood: true, text, items: [], total: 0, ...extra });
const results = (text, rows, toItem, more) => say(text, { items: rows.slice(0, SHOWN).map(toItem), total: rows.length, more });
const assetItem = (a, detail) => ({ title: a.name, tag: a.assetTag, detail, link: `/assets/${a.id ?? a.assetId}` });

const EXAMPLES = {
  manager: ['Which laptops in IT have been idle for 60 days?', 'What is overdue this week?', 'Which assets should be replaced?', 'What is waiting for approval?', 'Which monitors are available?', 'What service is due in the next 30 days?', 'Who has AF-0012?', 'Which rooms are free now?'],
  head: ['What is overdue?', 'Which assets are idle?', 'Which assets should be replaced?', 'What is in repair?', 'What is due back this week?', 'Which rooms are free now?'],
  employee: ['What do I have?', 'When are my assets due back?', 'What bookings do I have this week?', 'Which rooms are free now?', 'Which monitors are available?', 'How are my repairs going?'],
};
export const examplesFor = (user) => EXAMPLES[MANAGERS.includes(user.role) ? 'manager' : user.role === 'DEPARTMENT_HEAD' ? 'head' : 'employee'];

/** " in Laptops, IT" for the filters that were used */
const where = (q) => { const names = [q.category?.name, q.department?.name].filter(Boolean); return names.length ? ` in ${names.join(', ')}` : ''; };

const openAllocations = async (query, user) => {
  const pages = await Promise.all(OPEN_ALLOCATION.map((status) => allocationService.getAllocations({ ...query, status, limit: 1000, sortBy: 'expectedReturnDate', order: 'asc' }, user)));
  // Soonest first, and those without a date last
  const time = (a) => a.expectedReturnDate?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return pages.flatMap((p) => p.data).sort((a, b) => time(a) - time(b));
};
const allocationItem = (user) => (a) => assetItem(a.asset, [
  a.employeeId === user.uuid ? null : a.employee.name, a.expectedReturnDate ? `due ${day(a.expectedReturnDate)}` : 'no return date',
].filter(Boolean).join(', '));
const allocationFilters = (q) => ({ departmentId: q.department?.id, categoryId: q.category?.id, employeeId: q.person?.uuid });

const section = async (id, q, user) =>
  (await getExport(user, { section: id, departmentId: q.department?.id, categoryId: q.category?.id })).sections[0].rows;
const reportsOnly = say('This comes from the reports, which are for managers and department heads.');

const findAssets = async (q, user, extra = {}) =>
  assetService.getAssets({ categoryId: q.category?.id, departmentId: q.department?.id, search: q.extra.join(' '), sortBy: 'assetTag', order: 'asc', limit: PAGE, ...extra }, user);
const assetsLink = (q, extra = {}) => ({ label: 'Open in Assets', link: url('/assets', { categoryId: q.category?.id, departmentId: q.department?.id, search: q.extra.join(' '), ...extra }) });
/** What kind of thing was asked for, in words */
const kind = (q) => `${q.extra.length ? ` matching “${q.extra.join(' ')}”` : ''}${where(q)}`;

/** Bookings are stored as moments, so the reader's own day has to be shifted to match */
const moments = ({ from, to, offset }) => [new Date(from.getTime() + offset * 60_000), new Date(to.getTime() + offset * 60_000)];

const ANSWERS = {
  help: (q, user) => say('I answer common questions about assets, returns, repairs, bookings and service from the live records. Try one of these.', { examples: examplesFor(user) }),

  book: () => say('I cannot book for you, but the form is ready to fill in.', { more: { label: 'Open the booking form', link: '/resource-booking?new=1' } }),

  report: () => say('I cannot send the report for you, but the form is ready to fill in.', { more: { label: 'Report a problem', link: '/maintenance?new=1' } }),

  change: () => say('I only look things up. Open the asset or the page for it to make a change.', { more: { label: 'Open Assets', link: '/assets' } }),

  async asset(q, user) {
    let a;
    try {
      const found = await assetService.lookup(q.tag, user);
      a = await assetService.getAssetDetails(found.id, user);
    } catch (error) {
      if (error.statusCode === 404) return say(`I cannot find an asset with the tag ${q.tag}.`);
      if (error.statusCode === 403) return say(`You do not have access to ${q.tag}.`);
      throw error;
    }
    // Scoped, so the date is only there for people who may see the allocation
    const open = a.allocatedTo && (await openAllocations({ employeeId: a.allocatedTo.uuid }, user)).find((x) => x.assetId === a.id);
    const facts = [
      a.allocatedTo ? `It is held by ${a.allocatedTo.uuid === user.uuid ? 'you' : a.allocatedTo.name}${open?.expectedReturnDate ? `, due back on ${day(open.expectedReturnDate)}` : ''}.` : `It is ${lower(a.status)}, and no one holds it.`,
      a.location && `Its recorded location is ${a.location}.`,
      a.health && `Its health score is ${a.health.score} out of 100 (${a.health.suggestion}).`,
      a.warrantyExpiry && `Its warranty ${new Date(a.warrantyExpiry) < new Date() ? 'ended' : 'ends'} on ${day(a.warrantyExpiry)}.`,
      a.services[0] && `Its next service is on ${day(a.services[0].nextDueDate)}.`,
    ];
    return say(facts.filter(Boolean).join(' '), { items: [assetItem(a, `${lower(a.status)}, condition ${lower(a.condition)}`)], total: 1 });
  },

  async rooms(q, user) {
    const now = new Date();
    const { data } = await resourceService.getResources({ limit: 100, sortBy: 'name', order: 'asc' });
    const rooms = data.filter((r) => !r.asset && r.bookable && r.status === 'ACTIVE' && !r.unavailableReason);
    const busy = await Promise.all(rooms.map((r) => bookingService.getAvailability({ resourceId: r.id, start: now, end: new Date(now.getTime() + 60_000) }, user)));
    const free = rooms.filter((_, i) => busy[i].length === 0);
    return results(`${free.length} of ${plural(rooms.length, 'room')} ${free.length === 1 ? 'is' : 'are'} free right now.`, free,
      (r) => ({ title: r.name, detail: [r.location, r.capacity && `seats ${r.capacity}`].filter(Boolean).join(', '), link: `/resource-booking?resource=${r.id}` }), { label: 'Open the calendar', link: '/resource-booking' });
  },

  async idle(q, user) {
    if (user.role === 'EMPLOYEE') return reportsOnly;
    const days = Math.max(30, q.days ?? 30); // the report starts at 30
    const rows = (await section('idle', q, user)).filter((r) => r.idleDays >= days);
    return results(`${plural(rows.length, 'available asset')}${where(q)} ${rows.length === 1 ? 'has' : 'have'} been idle for ${days} days or more.${q.days && q.days < 30 ? ' Shorter times are not tracked as idle.' : ''}`,
      rows, (r) => assetItem(r, `${r.idleDays} days${r.lastUsed ? `, last used ${day(r.lastUsed)}` : ', never used'}`), { label: 'Open Reports', link: url('/reports', { department: q.department?.id, category: q.category?.id }) });
  },

  async overdue(q, user) {
    const rows = (await openAllocations(allocationFilters(q), user)).filter((a) => a.isOverdue);
    const recent = q.period && rows.filter((a) => a.expectedReturnDate >= q.period.from && a.expectedReturnDate < q.period.to).length;
    return results(`${plural(rows.length, 'asset')}${where(q)} ${rows.length === 1 ? 'is' : 'are'} overdue now.${rows.length && q.period ? ` ${recent} of them ${recent === 1 ? 'was' : 'were'} due ${q.period.label}.` : ''}`,
      rows, allocationItem(user), { label: 'Open Allocations', link: '/allocations' });
  },

  async dueBack(q, user) {
    const today = overdueCutoff();
    const from = new Date(Math.max(today, q.period?.from ?? today));
    const to = q.period?.to ?? new Date(today.getTime() + ((q.days ?? 7) + 1) * DAY);
    const mine = user.role === 'EMPLOYEE' && !q.period && !q.days; // "when are my assets due back?" means all of them
    const rows = (await openAllocations(allocationFilters(q), user)).filter((a) => (mine ? a.expectedReturnDate : a.expectedReturnDate >= from && a.expectedReturnDate < to));
    return results(`${plural(rows.length, 'asset')}${where(q)} ${rows.length === 1 ? 'has' : 'have'} a return date${mine ? '' : q.period ? ` ${q.period.label}` : ` in the next ${q.days ?? 7} days`}.`,
      rows, allocationItem(user), { label: 'Open Allocations', link: '/allocations' });
  },

  async service(q, user) {
    if (user.role === 'EMPLOYEE') return reportsOnly;
    const limit = Math.min(90, q.days ?? 90);
    const last = q.period ? new Date(q.period.to.getTime() - DAY) : new Date(overdueCutoff().getTime() + limit * DAY);
    const rows = (await section('service', q, user)).filter((r) => new Date(r.due) <= last && (!q.period || new Date(r.due) >= q.period.from));
    return results(`${plural(rows.length, 'planned service')}${where(q)} ${rows.length === 1 ? 'is' : 'are'} due ${q.period ? q.period.label : `in the next ${limit} days`}.`,
      rows, (r) => assetItem(r, `${r.service}, ${day(r.due)}`), MANAGERS.includes(user.role) ? { label: 'Open planned service', link: '/maintenance/schedules' } : undefined);
  },

  async warranty(q, user) {
    const from = q.period ? new Date(Math.max(q.period.from, overdueCutoff())) : overdueCutoff();
    const to = q.period ? new Date(q.period.to.getTime() - DAY) : new Date(from.getTime() + (q.days ?? 60) * DAY);
    const { data, meta } = await findAssets(q, user, { warrantyExpiryStart: from, warrantyExpiryEnd: to, sortBy: 'warrantyExpiry' });
    const text = `${plural(meta.total, 'warranty', 'warranties')}${kind(q)} ${meta.total === 1 ? 'ends' : 'end'} ${q.period ? q.period.label : `in the next ${q.days ?? 60} days`}.`;
    return { ...results(text, data, (a) => assetItem(a, `ends ${day(a.warrantyExpiry)}`)), total: meta.total };
  },

  async repairsMost(q, user) {
    if (user.role === 'EMPLOYEE') return reportsOnly;
    const rows = await section('repairs-by-asset', q, user);
    return results(rows.length ? `These assets${where(q)} had the most problems reported in the last 12 months.` : `No problems were reported${where(q)} in the last 12 months.`,
      rows, (r) => assetItem(r, plural(r.repairs, 'problem')), { label: 'Open Reports', link: '/reports' });
  },

  async health(q, user) {
    if (user.role === 'EMPLOYEE') return reportsOnly;
    const rows = (await section('health', q, user)).filter((r) => r.score < 50);
    return results(`${plural(rows.length, 'asset')}${where(q)} ${rows.length === 1 ? 'scores' : 'score'} below 50 out of 100, so plan to replace ${rows.length === 1 ? 'it' : 'them'}.`,
      rows, (r) => assetItem(r, `${r.score}, ${r.suggestion}: ${r.reasons}`), { label: 'Open Reports', link: '/reports' });
  },

  async repair(q, user) {
    const pages = await Promise.all(['PENDING', 'APPROVED', 'TECHNICIAN_ASSIGNED', 'IN_PROGRESS'].map((status) => maintenanceService.getRequests({ status, limit: 1000, search: q.extra.join(' ') }, user)));
    let rows = pages.flatMap((p) => p.data);
    if (q.mine) rows = rows.filter((r) => [r.raisedBy.uuid, r.technician?.uuid].includes(user.uuid));
    if (q.department) rows = rows.filter((r) => r.asset.departmentId === q.department.id);
    if (q.category) {
      const inCategory = new Set((await assetService.getAssets({ categoryId: q.category.id, limit: 10_000 }, user)).data.map((a) => a.id));
      rows = rows.filter((r) => inCategory.has(r.asset.id));
    }
    return results(`${plural(rows.length, 'repair')}${kind(q)} ${rows.length === 1 ? 'is' : 'are'} open${q.mine || user.role === 'EMPLOYEE' ? ' for you' : ''}, including any waiting for approval.`,
      rows, (r) => assetItem(r.asset, `${lower(r.status)}${r.technician ? `, ${r.technician.name}` : ''}`), { label: 'Open Maintenance', link: '/maintenance' });
  },

  async mostUsed(q, user) {
    if (user.role === 'EMPLOYEE') return reportsOnly;
    const rows = await section('most-used', q, user);
    return results(rows.length ? `These assets${where(q)} were allocated for the most days in the last 12 months.` : `Nothing${where(q)} was allocated in the last 12 months.`,
      rows, (r) => assetItem(r, plural(r.usedDays, 'day')), { label: 'Open Reports', link: '/reports' });
  },

  async bookings(q, user) {
    const [start, end] = q.period ? moments(q.period) : [new Date(), new Date(Date.now() + (q.days ?? 7) * DAY)];
    const mine = q.mine ? user.uuid : q.person?.uuid;
    const { data } = await bookingService.getBookings({ startDate: start, endDate: end, employeeId: mine, departmentId: q.department?.id, search: q.extra.join(' '), limit: 1000 }, user);
    const rows = data.filter((b) => b.status !== 'CANCELLED');
    return results(`${plural(rows.length, 'booking')}${kind(q)} ${q.period ? q.period.label : `in the next ${q.days ?? 7} days`}${mine === user.uuid || user.role === 'EMPLOYEE' ? ' for you' : ''}.`,
      rows, (b) => ({ title: b.title, detail: `${b.resource.name}${b.employeeId === user.uuid ? '' : `, ${b.employee.name}`}`, at: [b.startDateTime, b.endDateTime], link: `/resource-booking?booking=${b.id}` }), { label: 'Open the calendar', link: '/resource-booking' });
  },

  async waiting(q, user) {
    const home = await getHome(user);
    if (user.role === 'EMPLOYEE') {
      return results(`You have ${plural(home.mine.requests.length, 'open request')}.`, home.mine.requests, (r) => assetItem(r.asset, `${lower(r.type)}, ${lower(r.status)}`));
    }
    const LINKS = { TRANSFER: '/allocations/transfers', RETURN: '/allocations/returns', REPAIR: '/maintenance' };
    const { total, items } = home.queue;
    return { ...results(`${plural(total, 'request')} ${total === 1 ? 'is' : 'are'} waiting for your decision.`, items,
      (r) => ({ title: r.asset.name, tag: r.asset.assetTag, detail: `${lower(r.type)}, from ${r.requestedBy.name}`, link: LINKS[r.type] }), { label: 'Open Home', link: '/dashboard' }), total };
  },

  async audits(q, user) {
    const { items } = await getAuditCycles({ status: 'ACTIVE', departmentId: q.department?.id, limit: PAGE }, user);
    return results(`${plural(items.length, 'audit')}${where({ department: q.department })} ${items.length === 1 ? 'is' : 'are'} under way${MANAGERS.includes(user.role) ? '' : ' that you can see'}.`,
      items, (a) => ({ title: a.name, detail: `${a.department?.name ?? 'All departments'}, ends ${day(a.endDate)}`, link: `/audits/${a.id}` }), { label: 'Open Audits', link: '/audits' });
  },

  async holds(q, user) {
    const isSelf = q.person.uuid === user.uuid;
    if (user.role === 'EMPLOYEE' && !isSelf) return say("You can only see your own allocations, so I cannot say what someone else holds.");
    const rows = await openAllocations(allocationFilters(q), user);
    const scope = user.role === 'DEPARTMENT_HEAD' && !isSelf ? ' that you can see' : '';
    return results(`${isSelf ? 'You hold' : `${q.person.name} holds`} ${plural(rows.length, 'asset')}${where(q)}${scope}.`, rows, allocationItem(user),
      { label: 'Open Allocations', link: isSelf ? '/allocations' : url('/allocations', { search: q.person.name }) });
  },

  async whoHas(q, user) {
    if (!q.extra.length && !q.category && !q.department) return null;
    const { data, meta } = await findAssets(q, user, { status: 'ALLOCATED' });
    return { ...results(`${plural(meta.total, 'allocated asset')}${kind(q)}.`, data, (a) => assetItem(a, a.allocatedTo?.name ?? 'No holder recorded'), assetsLink(q, { status: 'ALLOCATED' })), total: meta.total };
  },

  async available(q, user) {
    const { data, meta } = await findAssets(q, user, { status: 'AVAILABLE' });
    return { ...results(`${plural(meta.total, 'asset')}${kind(q)} ${meta.total === 1 ? 'is' : 'are'} available.`, data,
      (a) => assetItem(a, [`condition ${lower(a.condition)}`, a.location].filter(Boolean).join(', ')), assetsLink(q, { status: 'AVAILABLE' })), total: meta.total };
  },

  async list(q, user) {
    if (!q.extra.length && !q.category && !q.department && !q.status && !q.countsAll) return null;
    const { data, meta } = await findAssets(q, user, q.status ? { status: q.status } : {});
    // Loose words that match nothing are more likely a question I do not know than an empty search
    if (meta.total === 0 && q.extra.length) return null;
    return { ...results(`${plural(meta.total, `${q.status ? `${lower(q.status)} ` : ''}asset`)}${kind(q)}.`, data, (a) => assetItem(a, `${lower(a.status)}${a.allocatedTo ? `, ${a.allocatedTo.name}` : ''}`), assetsLink(q, { status: q.status })), total: meta.total };
  },
};

// What each topic can filter by. `extra` searches names and titles with the leftover words.
// Anything else the question mentions is reported back as not used.
const USES = {
  rooms: [], waiting: [], audits: ['department'],
  idle: ['department', 'category', 'days'],
  overdue: ['department', 'category', 'person', 'period'],
  dueBack: ['department', 'category', 'person', 'period', 'days'],
  service: ['department', 'category', 'period', 'days'],
  warranty: ['department', 'category', 'period', 'days', 'extra'],
  repairsMost: ['department', 'category'], health: ['department', 'category'], mostUsed: ['department', 'category'],
  repair: ['department', 'category', 'extra'],
  bookings: ['department', 'person', 'period', 'days', 'extra'],
  holds: ['department', 'category', 'person'],
  whoHas: ['department', 'category', 'extra'], available: ['department', 'category', 'extra'], list: ['department', 'category', 'extra', 'status'],
};
const NO_FILTERS = ['help', 'book', 'report', 'change', 'asset'];

const unusedParts = (q, topic) => {
  const said = {
    department: q.department?.name, category: q.category?.name, person: q.person?.name, period: q.period?.label,
    days: q.days && plural(q.days, 'day'), extra: q.extra.join(' '), status: q.status && lower(q.status),
  };
  if (topic === 'whoHas' && q.status === 'ALLOCATED') said.status = null; // already what it looks for
  return Object.keys(said).filter((key) => said[key] && !USES[topic].includes(key)).map((key) => `“${said[key]}”`);
};

const chooseTopic = (q) => {
  if (['help', 'book', 'report', 'change'].includes(q.topic)) return q.topic;
  if (q.tag) return 'asset';
  if (q.person && ['list', 'mine', 'whoHas', null].includes(q.topic)) return 'holds';
  return q.topic;
};

const answerQuestion = async ({ question, offset }, user) => {
  const [departments, categories, people] = await Promise.all([listDepartments(), listCategories(), listEmployees({})]);
  const q = parseQuestion(question, { departments, categories, people }, new Date(), offset);
  q.mine = /\b(i|my|me)\b/i.test(question);
  q.countsAll = /\bhow many\b|\bnumber of\b/i.test(question);
  let topic = chooseTopic(q);
  if (topic === 'mine') { q.person = { uuid: user.uuid, name: user.name }; topic = 'holds'; }
  const unknown = { understood: false, text: 'I do not have an answer for that. I understand a set of common questions, such as these.', items: [], total: 0, examples: examplesFor(user) };

  if (!topic) return unknown;
  if (!NO_FILTERS.includes(topic)) {
    if (q.negative && topic !== 'idle') return { ...unknown, topic, text: 'I cannot work out questions with “not” or “without” yet. Ask for what you do want to see, such as one of these.' };
    if (q.people && !q.category) return say(`More than one person matches. Use their full name: ${q.people.slice(0, 5).map((p) => p.name).join(', ')}.`);
    if (user.role === 'DEPARTMENT_HEAD' && q.department && q.department.id !== user.departmentId) return say(`You can only see your own department, so I cannot answer for ${q.department.name}.`);
    if (q.mine && !q.person && ['overdue', 'dueBack'].includes(topic)) q.person = { uuid: user.uuid, name: user.name };
  }
  const answer = await ANSWERS[topic](q, user);
  if (!answer) return unknown;

  const unused = NO_FILTERS.includes(topic) ? [] : unusedParts(q, topic);
  return { ...answer, topic, ...(unused.length ? { note: `I did not use ${unused.join(' or ')} from your question.` } : {}) };
};

export const ask = async (input, user) => {
  const started = Date.now();
  const answer = await answerQuestion(input, user);
  // Usage only. The question itself may name people, so it is not logged.
  console.info(`[assistant] ${user.role} ${answer.topic ?? 'unknown'} ${answer.total} found, ${Date.now() - started} ms`);
  return answer;
};
