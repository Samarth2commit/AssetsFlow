/**
 * Turns a typed question into a topic and filters with fixed rules. No language model and no
 * outside service: the words are matched here, and nothing the user types is ever run.
 */

const DAY = 86_400_000;

// First match wins, so the narrower topics come first
const TOPICS = [
  ['help', /^(hi|hello|hey|help)\b|what can you|what do you know|how do you work/],
  ['book', /^(please |can i |i want to |i need to |how do i )?(book|reserve)\b/],
  ['report', /\breport (a |an |the )?(problem|fault|issue|damage)|\bis broken\b/],
  ['change', /^(please |can you |could you )?(allocate|assign|approve|reject|decline|delete|remove|cancel|dispose|transfer|update|change|edit|deactivate|activate|onboard|offboard|give|return|mark|set|add|create|register)\b/],
  ['rooms', /\brooms?\b.*\b(free|available)\b|\b(free|available)\b.*\brooms?\b/],
  ['idle', /\b(idle|unused|not been used|not used|nobody uses)\b/],
  ['overdue', /\b(overdue|late)\b/],
  ['service', /\b(service|servicing|serviced)\b/],
  ['warranty', /\b(warranty|warranties)\b/],
  ['repairsMost', /\b(most|often|frequently)\b.*\b(repair|problem|broke|fault)|\brepaired\b.*\bmost\b/],
  ['health', /\b(replac\w*|health\w*|unhealthy|worn|end of life|poor condition)\b/],
  ['repair', /\b(repairs?|repaired|maintenance|fixed)\b/],
  ['mostUsed', /\bmost[ -]used\b|\bused (the )?most\b|\bmost popular\b/],
  ['bookings', /\b(bookings?|booked|meetings?|reservations?)\b/],
  ['waiting', /\b(approv\w*|waiting|pending|requests?)\b/],
  ['audits', /\baudits?\b/],
  ['dueBack', /\bdue\b|\b(returned|coming back|back)\b/],
  ['mine', /\b(do i|i|my|me)\b.*\b(hold|holding|have|assets?|equipment)\b|\bmy (things|stuff)\b/],
  ['whoHas', /\bwho\b.*\b(has|have|holds?|holding|using|uses|got)\b/],
  ['available', /\b(available|free|spare|in stock|unallocated)\b/],
  ['list', /\b(how many|number of|count|list|show|which|what|where|find)\b/],
];

// Words that carry no filter. Anything else that is not understood is reported back.
const KNOWN = new Set(`a an and any are is was were be been the this that these those there their them they of in on at for from to by with or
  i me my mine we our us you your do does did has have had having holds hold holding got get can could would should will what which who whom whose where when why how many much
  number count list show find tell give please need now today tomorrow week weeks month months day days year next last past coming upcoming more than over least about under within since currently right whats wheres whos im ve re
  asset assets item items thing things equipment stuff device devices department departments dept team people person employee employees everyone all every
  hi hello hey help know work book reserve report problem problems fault faults issue issues damage broken broke
  idle unused used use uses using nobody overdue late service servicing serviced planned warranty warranties end ends ending expire expires expiring ended running out
  most often frequently repair repairs repaired maintenance fixed being under replace replaced replacing replacement health healthy unhealthy worn life poor condition soon
  popular booking bookings booked meeting meetings reservation reservations approval approvals approve approved waiting pending request requests audit audits active open running progress
  due return returned returns returning back available free spare stock unallocated room rooms status s doing going`.split(/\s+/));

const stem = (word) => word.replace(/(ch|sh|x|ss)es$/, '$1').replace(/([^s])s$/, '$1');
const STATUSES = { lost: 'LOST', retired: 'RETIRED', disposed: 'DISPOSED', reserved: 'RESERVED', allocated: 'ALLOCATED' };
const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mentions = (text, name) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'iu').test(text);

/** The one item the question names: by full name, then by a word only that item has */
const pickNamed = (text, items, { skip = [], minimum = 4 } = {}) => {
  const [full, ...others] = items.filter((i) => mentions(text, i.name)).sort((a, b) => b.name.length - a.name.length);
  const sameName = others.filter((i) => i.name === full.name);
  if (sameName.length) return { several: [full, ...sameName], used: words(full.name) };
  if (full) return { found: full, used: words(full.name) };
  // "does" must not find John Doe, nor "assets" someone called Asset Manager
  const asked = words(text).filter((word) => !KNOWN.has(word));
  const hits = asked.flatMap((word) => {
    const matching = items.filter((i) => words(i.name).some((w) => w.length >= minimum && !skip.includes(w) && stem(w) === stem(word)));
    return matching.length ? [{ word, matching }] : [];
  });
  const sure = hits.find((h) => h.matching.length === 1);
  if (sure) return { found: sure.matching[0], used: [sure.word] };
  return hits.length ? { several: hits[0].matching, used: [hits[0].word] } : { used: [] };
};

const findDepartment = (text, departments) => {
  // A short code such as IT is also an ordinary word, so it needs capitals or "in IT", "IT department"
  const byCode = departments.find(({ code }) => code && (new RegExp(`(^|\\W)${escape(code)}(?!\\w)`).test(text)
    || new RegExp(`\\b(in|for|from|of)\\s+(the\\s+)?${escape(code)}(\\s+(department|team))?\\s*(\\?|$|\\b(have|has|is|are|been|for)\\b)`, 'i').test(text)));
  if (byCode) return { found: byCode, used: words(byCode.code) };
  return pickNamed(text, departments, { skip: ['information', 'support', 'accounts'] });
};

/** Days are the reader's own: `offset` is what getTimezoneOffset() gives in their browser. */
const findPeriod = (text, now, offset) => {
  const local = new Date(now.getTime() - offset * 60_000);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const monday = start - ((local.getUTCDay() + 6) % 7) * DAY;
  const span = (label, from, to) => ({ label, from: new Date(from), to: new Date(to), offset });
  if (/\btomorrow\b/i.test(text)) return span('tomorrow', start + DAY, start + 2 * DAY);
  if (/\btoday\b/i.test(text)) return span('today', start, start + DAY);
  if (/\bnext week\b/i.test(text)) return span('next week', monday + 7 * DAY, monday + 14 * DAY);
  if (/\bthis week\b/i.test(text)) return span('this week', monday, monday + 7 * DAY);
  if (/\b(this|next) month\b/i.test(text)) {
    const add = /\bnext month\b/i.test(text) ? 1 : 0;
    const month = (n) => Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + n, 1);
    return span(add ? 'next month' : 'this month', month(add), month(add + 1));
  }
  return null;
};

const UNITS = { day: 1, week: 7, month: 30, year: 365 };
const findDays = (text) => {
  const match = /\b(\d{1,4})\s*(day|week|month|year)s?\b/i.exec(text);
  return match ? Number(match[1]) * UNITS[match[2].toLowerCase()] : null;
};

/**
 * `lists` holds the departments, categories and people the user may pick from anyway.
 * `extra` are words that were not understood; the answer says so instead of ignoring them.
 */
export const parseQuestion = (question, { departments, categories, people }, now = new Date(), offset = 0) => {
  const text = question.trim();
  const lower = text.toLowerCase();
  const tag = /\baf[\s-]*(\d{1,9})\b/i.exec(text);
  const rest = tag ? text.replace(tag[0], ' ') : text;
  const department = findDepartment(rest, departments);
  const category = pickNamed(rest, categories, { skip: ['office', 'shared'] });
  const person = pickNamed(rest, people, { minimum: 3 });
  const used = new Set([...department.used, ...category.used, ...person.used]);
  const statusWord = words(rest).find((w) => Object.hasOwn(STATUSES, w));
  if (statusWord) used.add(statusWord);
  const topic = TOPICS.find(([, pattern]) => pattern.test(lower))?.[0] ?? (statusWord ? 'list' : null);
  const extra = words(rest.replace(/\b\d+\s*(day|week|month|year)s?\b/gi, ' ')).filter((w) => !used.has(w) && !KNOWN.has(w));
  return {
    topic, status: STATUSES[statusWord] ?? null, negative: /\b(not|no|without|never|except|excluding)\b|n['’]t\b/.test(lower), tag: tag ? `AF-${tag[1]}` : null, days: findDays(text), period: findPeriod(text, now, offset),
    department: department.found ?? null, category: category.found ?? null, person: person.found ?? null, people: person.several ?? null, extra,
  };
};
