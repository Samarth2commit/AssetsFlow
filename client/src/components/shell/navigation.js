import { ArrowLeftRight, Bell, CalendarDays, ChartNoAxesColumn, ClipboardCheck, History, House, MessageCircleQuestion, Network, Package, ScanLine, UserPlus, Wrench } from 'lucide-react';

const PAGES = [
  { label: 'Home', path: '/dashboard', icon: House },
  { label: 'Assets', path: '/assets', icon: Package },
  { label: 'Scan', path: '/scan', icon: ScanLine },
  { label: 'Allocations', path: '/allocations', icon: ArrowLeftRight },
  { label: 'Bookings', path: '/resource-booking', icon: CalendarDays },
  { label: 'Maintenance', path: '/maintenance', icon: Wrench },
  { label: 'Audits', path: '/audits', icon: ClipboardCheck },
  { label: 'Onboarding', path: '/onboarding', icon: UserPlus, roles: ['ADMIN', 'ASSET_MANAGER'], notInDemo: true },
  { label: 'Reports', path: '/reports', icon: ChartNoAxesColumn, roles: ['ADMIN', 'ASSET_MANAGER', 'DEPARTMENT_HEAD'] },
  { label: 'Assistant', path: '/assistant', icon: MessageCircleQuestion, mark: 'Demo' },
  { label: 'Organization', path: '/organization-setup', icon: Network, roles: ['ADMIN'] },
  { label: 'Activity log', path: '/activity-logs', icon: History, roles: ['ADMIN'] },
];

const MANAGERS = ['ADMIN', 'ASSET_MANAGER'];

// Found by searching, not shown in the sidebar
const SUBPAGES = [
  { label: 'Notifications', path: '/notifications', icon: Bell },
  { label: 'Transfer requests', path: '/allocations/transfers', icon: ArrowLeftRight },
  { label: 'Return requests', path: '/allocations/returns', icon: ArrowLeftRight },
  { label: 'Planned service', path: '/maintenance/schedules', icon: Wrench, roles: MANAGERS },
  { label: 'Allocation history', path: '/allocations/history', icon: History },
];

const ACTIONS = [
  { label: 'Register an asset', path: '/assets?new=1', icon: Package, roles: [...MANAGERS, 'DEPARTMENT_HEAD'], notInDemo: true },
  { label: 'Book a room or shared item', path: '/resource-booking?new=1', icon: CalendarDays },
  { label: 'Report a problem', path: '/maintenance?new=1', icon: Wrench },
  { label: 'Offboard someone', path: '/onboarding?tab=offboard', icon: UserPlus, roles: MANAGERS, notInDemo: true },
  { label: 'Allocate an asset', path: '/assets?status=AVAILABLE&isBookable=false', icon: ArrowLeftRight, roles: [...MANAGERS, 'DEPARTMENT_HEAD'] },
];

// This only tidies the interface. The server checks permissions on every request.
const allowed = (items, user) => items.filter((item) => (!item.roles || item.roles.includes(user?.role)) && !(item.notInDemo && user?.demo));

export const pagesFor = (user) => allowed(PAGES, user);
export const searchablePagesFor = (user) => allowed([...PAGES, ...SUBPAGES], user);
export const actionsFor = (user) => allowed(ACTIONS, user);
