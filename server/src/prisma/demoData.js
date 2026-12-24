import { createHash } from 'node:crypto';

/**
 * Builds a year of believable records as plain rows. It touches no database, and the same
 * day always gives the same rows: ids come from names and the random numbers from a fixed seed.
 */

const DAY = 86_400_000;
const HOUR = 3_600_000;

export const demoId = (name) => {
  const h = createHash('sha256').update(`assetflow-demo:${name}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const randomFrom = (seed) => () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const DEPARTMENTS = [
  { code: 'IT', name: 'Information Technology', description: 'IT and Systems Support', people: 7, floor: 4 },
  { code: 'HR', name: 'Human Resources', description: 'People Operations and Talent Acquisition', people: 5, floor: 2 },
  { code: 'FIN', name: 'Finance & Accounts', description: 'Corporate financial planning and accounting', people: 6, floor: 2 },
  { code: 'ENG', name: 'Engineering', description: 'Product development and testing', people: 10, floor: 5 },
  { code: 'SAL', name: 'Sales & Marketing', description: 'Customers, campaigns and events', people: 7, floor: 3 },
  { code: 'OPS', name: 'Operations', description: 'Facilities, logistics and support', people: 5, floor: 1 },
];

const NAMES = `Aarav Mehta,Ananya Iyer,Kabir Singh,Diya Patel,Rohan Kulkarni,Meera Joshi,Vikram Rao,Sara Khan,Arjun Nair,Isha Gupta,
Neha Deshmukh,Karan Malhotra,Tara Fernandes,Dev Chatterjee,Nisha Reddy,Omar Sheikh,Pooja Bhatt,Rahul Verma,Leela Menon,Aditya Shah,
Grace Thomas,Imran Qureshi,Kavya Pillai,Samuel D'Souza,Ritika Bose,Farhan Ali,Sneha Pawar,Yash Agarwal,Maya Krishnan,Nikhil Jain,
Zoya Ansari,Harish Kumar,Anita Rodrigues,Varun Kapoor,Lakshmi Narayan,Joel Mathew,Simran Kaur,Tushar Patil,Elena Pinto,Gaurav Saxena`
  .split(',').map((n) => n.trim());

/** share: how often it is in someone's hands. trouble: repairs per year. */
export const CATEGORIES = [
  { name: 'Laptops & Workstations', description: 'Developer laptops, desktop towers', warrantyMonths: 36, depreciationYears: 3, count: 48, share: 0.88, trouble: 0.55,
    models: [['MacBook Pro 14', 'Apple', 2199], ['ThinkPad X1 Carbon', 'Lenovo', 1649], ['Latitude 7450', 'Dell', 1399], ['EliteBook 840', 'HP', 1299]],
    problems: ['Battery drains within two hours', 'Keyboard keys are sticking', 'Screen flickers when the lid moves', 'Fan is loud and the case gets hot', 'Will not wake from sleep'] },
  { name: 'Monitors & Displays', description: 'Office monitors and screens', warrantyMonths: 24, depreciationYears: 5, count: 34, share: 0.72, trouble: 0.12,
    models: [['UltraSharp U2723QE', 'Dell', 649], ['ThinkVision P27h', 'Lenovo', 429], ['27UP850', 'LG', 479]],
    problems: ['Dead pixels in one corner', 'USB-C port stopped charging', 'Stand no longer holds its height'] },
  { name: 'Office Chairs & Furniture', description: 'Ergonomic chairs and desks', warrantyMonths: 60, depreciationYears: 10, count: 26, share: 0.6, trouble: 0.08,
    models: [['Gesture chair', 'Steelcase', 1299], ['Aeron chair', 'Herman Miller', 1445], ['Standing desk', 'Featherlite', 520]],
    problems: ['Armrest is loose', 'Gas lift sinks slowly', 'Desk motor makes a grinding noise'] },
  { name: 'Phones & Tablets', description: 'Work phones and tablets', warrantyMonths: 12, depreciationYears: 3, count: 18, share: 0.66, trouble: 0.35,
    models: [['iPhone 15', 'Apple', 799], ['Galaxy S24', 'Samsung', 749], ['iPad Air', 'Apple', 599]],
    problems: ['Cracked screen after a drop', 'Charging port is loose', 'Microphone cuts out on calls'] },
  { name: 'Cameras & Projectors', description: 'Shared equipment for events and meetings', warrantyMonths: 24, depreciationYears: 5, count: 10, share: 0.1, trouble: 0.3, shared: true,
    models: [['EOS R10 camera kit', 'Canon', 1099], ['EB-FH52 projector', 'Epson', 899], ['Rally Bar Mini', 'Logitech', 2499]],
    problems: ['Projector lamp is dim', 'Lens will not focus', 'No picture over HDMI'] },
  { name: 'Networking', description: 'Switches, routers and access points', warrantyMonths: 36, depreciationYears: 6, count: 8, share: 0.25, trouble: 0.2,
    models: [['Catalyst 1300 switch', 'Cisco', 1150], ['UniFi U7 access point', 'Ubiquiti', 189]],
    problems: ['Drops the connection every few hours', 'Two ports are dead'] },
  { name: 'Printers & Scanners', description: 'Shared printers and document scanners', warrantyMonths: 12, depreciationYears: 5, count: 6, share: 0.15, trouble: 1.1,
    models: [['LaserJet Pro 4002', 'HP', 329], ['ScanSnap iX1600', 'Ricoh', 495]],
    problems: ['Paper jams on every second page', 'Prints with faint lines', 'Not found on the network'] },
];

export const ROOMS = [
  ['Sahyadri boardroom', 14, 'Floor 5'], ['Godavari meeting room', 8, 'Floor 4'], ['Nilgiri meeting room', 6, 'Floor 3'],
  ['Kaveri focus room', 3, 'Floor 2'], ['Training hall', 40, 'Floor 1'],
];
const MEETINGS = ['Sprint planning', 'Client review', 'Budget check-in', 'Candidate interview', 'Team stand-up', 'Design review', 'Vendor call', 'New starter welcome', 'Quarterly planning', 'Training session'];
const SHOOTS = ['Product photos', 'Client demo', 'Office event', 'Conference stand', 'Training session'];

/**
 * `departments` and `categories` map code or name to id, `actors` holds the uuids of an admin and a manager.
 * `accounts` maps an email to a uuid for people who already exist.
 * Returns rows ready for createMany, in the order they must be written.
 */
export const buildDemo = ({ now, departments, categories, actors, accounts = new Map() }) => {
  const random = randomFrom(20260401);
  const between = (a, b) => a + random() * (b - a);
  const int = (a, b) => Math.floor(between(a, b + 1));
  const pick = (list) => list[Math.floor(random() * list.length)];
  const chance = (p) => random() < p;

  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const start = new Date(today); start.setFullYear(start.getFullYear() - 1);
  const daysAgo = (days, hour = between(9, 17)) => { const d = new Date(today); d.setDate(d.getDate() - Math.round(days)); d.setTime(d.getTime() + hour * HOUR); return d; };
  const past = (d) => new Date(Math.min(d.getTime(), now.getTime() - 60_000));
  const dateOnly = (d) => new Date(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  const YEAR = Math.round((today - start) / DAY);

  const out = { people: [], assets: [], resources: [], allocations: [], allocationEvents: [], transfers: [], returns: [], repairs: [], statusHistory: [], bookings: [], audits: [], auditors: [], auditItems: [], schedules: [], services: [], kits: [], kitItems: [], offboardings: [], offboardingItems: [] };
  const extra = randomFrom(2026); // separate, so these records do not change the ones above

  let n = 0;
  for (const d of DEPARTMENTS) {
    for (let i = 0; i < d.people; i += 1) {
      const name = NAMES[n]; n += 1;
      const email = `${name.toLowerCase().replace(/[^a-z ]/g, '').replace(' ', '.')}@example.com`;
      out.people.push({ uuid: accounts.get(email) ?? demoId(email), name, email, departmentId: departments[d.code], code: d.code, isHead: i === 0 && d.code !== 'IT' });
    }
  }
  const technicians = out.people.filter((p) => p.code === 'IT');
  const peopleIn = (code) => out.people.filter((p) => p.code === code);

  const addRepair = (asset, model, at, { open = null } = {}) => {
    const priority = pick(['LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'HIGH', 'CRITICAL']);
    const createdAt = past(at);
    const done = past(new Date(createdAt.getTime() + between(1, priority === 'CRITICAL' ? 5 : 16) * DAY));
    const declined = !open && chance(0.07);
    const status = open ?? (declined ? 'REJECTED' : 'RESOLVED');
    const id = demoId(`repair ${asset.id} ${out.repairs.length}`);
    out.repairs.push({
      id, uuid: id, assetId: asset.id, raisedById: pick(peopleIn(asset.code)).uuid, priority, description: pick(model.problems), status, createdAt,
      approvedById: status === 'PENDING' ? null : actors.manager,
      technicianId: ['TECHNICIAN_ASSIGNED', 'IN_PROGRESS', 'RESOLVED'].includes(status) ? pick(technicians).uuid : null,
      completedAt: status === 'RESOLVED' ? done : null,
      // Some costs were never written down, as in real life
      repairCost: status === 'RESOLVED' && extra() < 0.75 ? Math.round(asset.acquisitionCost * (0.02 + extra() * 0.16)) : null,
      resolutionNotes: status === 'RESOLVED' ? pick(['Replaced the faulty part and tested it', 'Cleaned, adjusted and tested', 'Fixed by the vendor under warranty', 'Updated the firmware and settings']) : null,
    });
    return { createdAt, done, status };
  };
  const history = (asset, fromStatus, toStatus, at, reason) =>
    out.statusHistory.push({ id: demoId(`history ${asset.id} ${out.statusHistory.length}`), assetId: asset.id, fromStatus, toStatus, changedBy: actors.manager, reason, createdAt: past(at) });

  for (const category of CATEGORIES) {
    for (let i = 0; i < category.count; i += 1) {
      const department = category.name === 'Networking' ? DEPARTMENTS[0] : pick(DEPARTMENTS);
      const [model, maker, price] = category.models[i % category.models.length];
      const ageDays = Math.round(category.depreciationYears * 365 * between(0.05, 1.18));
      const bought = daysAgo(Math.max(20, ageDays));
      const id = demoId(`asset ${category.name} ${i}`);
      const asset = {
        id, code: department.code, name: `${maker} ${model}`, categoryId: categories[category.name], departmentId: departments[department.code],
        serialNumber: `DEMO-${id.slice(0, 8).toUpperCase()}`, acquisitionDate: dateOnly(bought), acquisitionCost: Math.round(price * between(0.9, 1.1)),
        manufacturer: maker, vendor: pick(['CDW Corporation', 'Redington', 'Ingram Micro', 'Croma Business']),
        condition: ageDays < 200 ? 'NEW' : ageDays > category.depreciationYears * 300 ? pick(['FAIR', 'FAIR', 'POOR']) : pick(['GOOD', 'GOOD', 'FAIR']),
        location: `HQ - Floor ${department.floor}`, isBookable: Boolean(category.shared),
        warrantyExpiry: dateOnly(new Date(bought.getFullYear(), bought.getMonth() + category.warrantyMonths, bought.getDate())),
        status: 'AVAILABLE', allocatedToId: null, createdBy: actors.admin, createdAt: bought,
      };
      out.assets.push(asset);
      history(asset, null, 'AVAILABLE', bought, 'Registered');

      // Walk through the year: hand it out, take it back, sometimes repair it, leave a gap.
      const idle = !category.shared && chance(0.1); // a few assets nobody wants
      // Older assets were already in use before the year began.
      let day = Math.max(-between(30, 200), YEAR - ageDays) + between(0, 25);
      const lastDay = idle ? YEAR - between(45, 200) : YEAR;
      let open = null;
      while (!category.shared && day < lastDay - 3) {
        if (!chance(category.share)) { day += between(15, 50); continue; }
        const length = pick([between(10, 40), between(60, 180), between(150, 420)]);
        const person = chance(0.9) ? pick(peopleIn(department.code)) : pick(out.people);
        const from = past(daysAgo(YEAR - day));
        const planned = chance(0.7) ? dateOnly(new Date(from.getTime() + (length + between(-6, 12)) * DAY)) : null;
        const ends = day + length < lastDay || idle;
        const back = ends ? past(daysAgo(YEAR - Math.min(day + length, lastDay))) : null;
        const allocation = {
          id: demoId(`allocation ${asset.id} ${out.allocations.length}`), assetId: asset.id, employeeId: person.uuid, departmentId: person.departmentId, allocatedById: actors.manager,
          allocatedDate: from, createdAt: from, expectedReturnDate: planned, returnedDate: back, conditionAtAllocation: asset.condition === 'NEW' ? 'NEW' : 'GOOD',
          conditionAtReturn: back ? pick(['EXCELLENT', 'GOOD', 'GOOD', 'GOOD', 'NEEDS_REPAIR']) : null, status: back ? 'RETURNED' : 'ACTIVE',
        };
        out.allocations.push(allocation);
        const event = (eventType, createdAt, actorId = actors.manager) => out.allocationEvents.push({ id: demoId(`event ${allocation.id} ${eventType}`), assetId: asset.id, allocationId: allocation.id, eventType, actorId, createdAt });
        event('ALLOCATED', from);
        history(asset, 'AVAILABLE', 'ALLOCATED', from, `Allocated to ${person.name}`);
        if (!back) {
          open = allocation;
          if (planned && planned < dateOnly(today)) {
            allocation.expectedReturnDate = dateOnly(daysAgo(-int(3, 120))); // extended
          }
          Object.assign(asset, { status: 'ALLOCATED', allocatedToId: person.uuid });
          break;
        }
        event('RETURN_APPROVED', back);
        history(asset, 'ALLOCATED', 'AVAILABLE', back, 'Returned');
        day += length + 1;
        if (allocation.conditionAtReturn === 'NEEDS_REPAIR') day += Math.ceil((addRepair(asset, category, back).done - back) / DAY);
        day += between(1, 30);
      }

      // Problems reported while it was in use. Older things break more often.
      const wear = 0.6 + ageDays / (category.depreciationYears * 365);
      const firstDay = Math.max(1, YEAR - ageDays);
      for (let expected = category.trouble * wear * ((YEAR - firstDay) / 365); expected > 0; expected -= 1) {
        if (chance(Math.min(1, expected))) addRepair(asset, category, daysAgo(YEAR - between(firstDay, YEAR - 20)));
      }

      if (!open && asset.status === 'AVAILABLE') {
        if (ageDays > category.depreciationYears * 365 && chance(0.5)) {
          const at = past(daysAgo(between(1, 25)));
          asset.status = pick(['RETIRED', 'RETIRED', 'DISPOSED']);
          history(asset, 'AVAILABLE', asset.status, at, 'Reached the end of its expected life');
        } else if (!category.shared && chance(0.16)) {
          const { createdAt } = addRepair(asset, category, daysAgo(between(1, 9)), { open: pick(['APPROVED', 'TECHNICIAN_ASSIGNED', 'IN_PROGRESS']) });
          asset.status = 'UNDER_MAINTENANCE';
          history(asset, 'AVAILABLE', 'UNDER_MAINTENANCE', createdAt, 'Sent for repair');
        }
      }
    }
  }

  // Things waiting for a decision today
  const holding = out.allocations.filter((a) => a.status === 'ACTIVE');
  holding.slice(3, 7).forEach((a, i) => {
    const asked = past(daysAgo(i + 1));
    const next = out.people.find((p) => p.departmentId === a.departmentId && p.uuid !== a.employeeId);
    a.status = 'TRANSFER_PENDING';
    out.transfers.push({ id: demoId(`transfer ${a.id}`), allocationId: a.id, assetId: a.assetId, requestedById: a.employeeId, requestedToId: next.uuid, currentHolderId: a.employeeId, newHolderId: next.uuid, reason: pick(['Moving to another project', 'They need it more than I do', 'Changing teams next week']), requestedAt: asked, createdAt: asked });
    out.allocationEvents.push({ id: demoId(`event ${a.id} transfer`), assetId: a.assetId, allocationId: a.id, eventType: 'TRANSFER_REQUESTED', actorId: a.employeeId, createdAt: asked });
  });
  // A handful are late
  holding.filter((a) => a.allocatedDate < daysAgo(40)).slice(-7).forEach((a) => {
    const due = dateOnly(daysAgo(int(2, 24)));
    Object.assign(a, { status: 'OVERDUE', expectedReturnDate: due });
    out.allocationEvents.push({ id: demoId(`event ${a.id} overdue`), assetId: a.assetId, allocationId: a.id, eventType: 'OVERDUE_FLAGGED', actorId: actors.manager, createdAt: past(new Date(due.getTime() + DAY)) });
  });
  holding.slice(20, 25).forEach((a, i) => {
    const asked = past(daysAgo(i * 0.8));
    out.returns.push({ id: demoId(`return ${a.id}`), allocationId: a.id, assetId: a.assetId, requestedById: a.employeeId, condition: pick(['GOOD', 'GOOD', 'EXCELLENT', 'DAMAGED']), notes: 'No longer needed', requestedAt: asked, createdAt: asked });
    out.allocationEvents.push({ id: demoId(`event ${a.id} return`), assetId: a.assetId, allocationId: a.id, eventType: 'RETURN_REQUESTED', actorId: a.employeeId, createdAt: asked });
  });
  for (let i = 0; i < 6; i += 1) {
    const asset = out.assets[i * 7 + 2];
    if (!['AVAILABLE', 'ALLOCATED'].includes(asset.status)) continue;
    addRepair(asset, CATEGORIES.find((k) => categories[k.name] === asset.categoryId), daysAgo(i * 0.7), { open: 'PENDING' });
  }

  // Bookings: busy mid-week and mid-morning, quiet on Mondays before ten and on Friday afternoons
  ROOMS.forEach(([name, capacity, location]) => out.resources.push({ id: demoId(`room ${name}`), uuid: demoId(`room ${name}`), name, category: 'Meeting Rooms', capacity, location: `HQ - ${location}`, departmentId: null, assetId: null }));
  out.assets.filter((a) => a.isBookable && a.status === 'AVAILABLE').forEach((a) =>
    out.resources.push({ id: demoId(`shared ${a.id}`), uuid: demoId(`shared ${a.id}`), name: a.name, category: 'Cameras & Projectors', location: a.location, departmentId: a.departmentId, assetId: a.id }));
  const SLOTS = [[9, 0.3], [10, 0.62], [11, 0.55], [12, 0.18], [13, 0.12], [14, 0.5], [15, 0.46], [16, 0.3], [17, 0.12]];
  const WEEKDAY = [0, 0.75, 1.15, 1.2, 1.1, 0.6, 0];
  for (const resource of out.resources) {
    const isRoom = !resource.assetId;
    const popularity = isRoom ? between(0.45, 0.95) : 0.1;
    for (let offset = YEAR; offset >= -14; offset -= 1) {
      const date = daysAgo(offset, 0);
      let free = 0;
      for (const [hour, weight] of SLOTS) {
        if (hour < free || !chance(weight * WEEKDAY[date.getDay()] * popularity)) continue;
        const hours = isRoom ? pick([1, 1, 1, 1.5, 2]) : pick([2, 3, 4]);
        const at = new Date(date.getTime() + hour * HOUR);
        const end = new Date(at.getTime() + hours * HOUR);
        free = hour + hours;
        const person = pick(out.people);
        const id = demoId(`booking ${resource.id} ${offset} ${hour}`);
        const title = pick(isRoom ? MEETINGS : SHOOTS);
        const createdAt = past(new Date(at.getTime() - between(1, 9) * DAY));
        out.bookings.push({
          id, uuid: id, resourceId: resource.id, employeeId: person.uuid, departmentId: person.departmentId, createdBy: person.uuid, title, purpose: title, startDateTime: at, endDateTime: end, createdAt,
          status: chance(0.07) ? 'CANCELLED' : end <= now ? 'COMPLETED' : at <= now ? 'ONGOING' : 'UPCOMING', reminderSent: at <= now,
        });
      }
    }
  }

  // One audit a quarter, and one under way
  const AUDITS = [['IT', 300, 'IT equipment check'], ['ENG', 205, 'Engineering equipment check'], [null, 110, 'Half-year stock count'], ['SAL', 4, 'Sales equipment check']];
  AUDITS.forEach(([code, ago, name], i) => {
    const running = i === AUDITS.length - 1;
    const id = demoId(`audit ${name}`);
    const opened = daysAgo(ago);
    const closedAt = running ? null : daysAgo(ago - 8);
    out.audits.push({
      id, uuid: id, name, departmentId: code && departments[code], startDate: dateOnly(opened), endDate: dateOnly(daysAgo(ago - 10)), status: running ? 'ACTIVE' : 'CLOSED',
      createdBy: actors.admin, createdAt: opened, closedAt, closedBy: running ? null : actors.admin,
    });
    const auditor = code ? peopleIn(code)[1] : out.people[2];
    out.auditors.push({ id: demoId(`auditor ${name}`), uuid: demoId(`auditor ${name}`), auditCycleId: id, auditorId: auditor.uuid, assignedBy: actors.admin, assignedAt: opened });
    out.assets.filter((a) => (!code || a.code === code) && a.createdAt < opened && !['RETIRED', 'DISPOSED'].includes(a.status)).forEach((a) => {
      const checked = !running || chance(0.4);
      const found = chance(0.96) ? 'VERIFIED' : 'DAMAGED';
      const itemId = demoId(`audit ${name} ${a.id}`);
      out.auditItems.push({ id: itemId, uuid: itemId, auditCycleId: id, assetId: a.id, status: checked ? found : 'NOT_VERIFIED', remarks: checked && found === 'DAMAGED' ? 'Scratched but working' : null, verifiedBy: checked ? auditor.uuid : null, verifiedAt: checked ? past(daysAgo(ago - between(0, 3))) : null });
    });
  });
  // One item from the stock count was never found
  const lost = out.assets.find((a) => a.status === 'AVAILABLE' && !a.isBookable && out.auditItems.some((x) => x.assetId === a.id && x.auditCycleId === out.audits[2].id));
  if (lost) {
    const at = daysAgo(102);
    const busyLater = out.allocations.some((l) => l.assetId === lost.id && (l.returnedDate ?? now) > at);
    lost.status = 'LOST';
    history(lost, 'AVAILABLE', 'LOST', busyLater ? daysAgo(1) : at, 'Not found during an audit');
    if (!busyLater) Object.assign(out.auditItems.find((x) => x.assetId === lost.id && x.auditCycleId === out.audits[2].id), { status: 'MISSING', remarks: 'Not at its desk or in the store room' });
  }

  // Planned service, with the visits already made in the past year
  const inService = (a) => !['RETIRED', 'DISPOSED', 'LOST'].includes(a.status);
  const monthsFrom = (date, months) => dateOnly(new Date(date.getFullYear(), date.getMonth() + months, date.getDate()));
  const SERVICES = [
    ['Printer cleaning and test print', 'Printers & Scanners', 3, 6, 'MEDIUM', 'Clean the rollers, check the toner and print a test page.'],
    ['Firmware and dust check', 'Networking', 6, 12, 'HIGH', 'Install the latest firmware, then clear dust from the vents.'],
    ['Lens and lamp check', 'Cameras & Projectors', 6, 38, 'LOW', 'Clean the lens and check the lamp hours.'],
    ['Chair and desk safety check', 'Office Chairs & Furniture', 12, 67, 'LOW', 'Check the gas lift, castors and bolts.'],
  ];
  SERVICES.forEach(([title, category, every, inDays, priority, instructions]) => {
    const id = demoId(`schedule ${title}`);
    const due = daysAgo(-inDays, 0);
    out.schedules.push({ id, title, instructions, assetId: null, categoryId: categories[category], intervalCount: every, intervalUnit: 'MONTH', startDate: monthsFrom(due, -12), nextDueDate: dateOnly(due), priority, isActive: true, createdById: actors.manager, createdAt: start });
    for (let back = every; back < 12; back += every) {
      const dueDate = monthsFrom(due, -back);
      out.assets.filter((a) => a.categoryId === categories[category] && inService(a) && a.createdAt < dueDate).forEach((a) => {
        const ticket = demoId(`service ${title} ${a.id} ${back}`);
        out.services.push({
          id: ticket, uuid: ticket, assetId: a.id, raisedById: actors.manager, approvedById: actors.manager, technicianId: technicians[Math.floor(extra() * technicians.length)].uuid, scheduleId: id, dueDate, priority,
          description: `Planned service: ${title}\n${instructions}`, status: 'RESOLVED', createdAt: dueDate, completedAt: past(new Date(dueDate.getTime() + (1 + extra() * 6) * DAY)), resolutionNotes: 'Serviced and tested', repairCost: Math.round(10 + extra() * 40),
        });
      });
    }
  });

  const KITS = [
    ['New developer', 'Everything an engineer needs on the first day', [['Laptops & Workstations', 1], ['Monitors & Displays', 2], ['Office Chairs & Furniture', 1]]],
    ['Sales starter', 'For people who travel to customers', [['Laptops & Workstations', 1], ['Phones & Tablets', 1]]],
  ];
  KITS.forEach(([name, description, items]) => {
    const kitId = demoId(`kit ${name}`);
    out.kits.push({ id: kitId, name, description });
    items.forEach(([category, quantity]) => out.kitItems.push({ id: demoId(`kit ${name} ${category}`), kitId, categoryId: categories[category], quantity }));
  });

  // One person is leaving, and has handed back some of what they held
  const startedAt = daysAgo(9, 10);
  const heldThen = (p) => out.allocations.filter((a) => a.employeeId === p.uuid && a.allocatedDate < startedAt && (!a.returnedDate || a.returnedDate > startedAt));
  const leaver = out.people.filter((p) => !p.isHead && p.code !== 'IT')
    .map((p) => ({ ...p, held: heldThen(p) }))
    .map((p) => ({ ...p, rank: (p.held.some((a) => a.returnedDate) ? 10 : 0) + (p.held.some((a) => !a.returnedDate) ? 10 : 0) + p.held.length }))
    .sort((a, b) => b.rank - a.rank)[0];
  const offboardingId = demoId('offboarding');
  out.offboardings.push({ id: offboardingId, employeeId: leaver.uuid, startedById: actors.manager, lastDay: dateOnly(daysAgo(-5)), createdAt: startedAt });
  leaver.held.forEach((a) => out.offboardingItems.push({ offboardingId, allocationId: a.id }));
  return out;
};
