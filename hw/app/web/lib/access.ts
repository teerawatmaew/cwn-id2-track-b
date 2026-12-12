// G12 access rules, used by both pages (redirect /login or 403) and API routes (401/403).
//   staff    : submit + view own unit (/submit · /results · /batches/*)
//   reviewer : view every unit, override, report (/results · /batches/* · /report)
//   admin    : /telemetry only

export type Role = 'staff' | 'reviewer' | 'admin';

export interface SessionUser {
  id?: number;
  username?: string;
  role: Role;
  unit_code: string | null;
}

export type Action = 'submit' | 'viewResults' | 'override' | 'report' | 'telemetry';

const ALLOWED: Record<Action, readonly Role[]> = {
  submit: ['staff'],
  viewResults: ['staff', 'reviewer'],
  override: ['reviewer'],
  report: ['reviewer'],
  telemetry: ['admin'],
};

export function can(user: SessionUser | null | undefined, action: Action): boolean {
  return !!user && ALLOWED[action].includes(user.role);
}

/** Pages and API prefixes mapped to the action they need. Order matters: first match wins. */
const ROUTES: [prefix: string, action: Action][] = [
  ['/api/submit', 'submit'],
  ['/api/items', 'override'],
  ['/api/report', 'report'],
  ['/api/telemetry', 'telemetry'],
  ['/api/results', 'viewResults'],
  ['/api/batches', 'viewResults'],
  ['/submit', 'submit'],
  ['/results', 'viewResults'],
  ['/batches', 'viewResults'],
  ['/report', 'report'],
  ['/telemetry', 'telemetry'],
];

const PUBLIC = ['/login', '/api/auth', '/api/health', '/api/test'];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + '/');

/** Action needed for a path, 'public' for open paths, or null when the path is not governed here. */
export function actionFor(path: string): Action | 'public' | null {
  if (PUBLIC.some((p) => under(path, p))) return 'public';
  for (const [prefix, action] of ROUTES) if (under(path, prefix)) return action;
  return null;
}

/** HTTP status an API route should answer with: 200 allowed · 401 not logged in · 403 wrong role. */
export function apiAccess(user: SessionUser | null | undefined, action: Action): 200 | 401 | 403 {
  if (!user) return 401;
  return can(user, action) ? 200 : 403;
}

/** Page guard: null = render, otherwise where to send the user ('/login') or 403. */
export function pageAccess(user: SessionUser | null | undefined, path: string): null | '/login' | 403 {
  const action = actionFor(path);
  if (action === 'public' || action === null) return null;
  if (!user) return '/login';
  return can(user, action) ? null : 403;
}

/** Landing page after login. */
export function homePath(role: Role): string {
  return role === 'staff' ? '/submit' : role === 'reviewer' ? '/results' : '/telemetry';
}

/** Unit filter for result/batch queries: a unit code, null for every unit, or false for none. */
export function unitScope(user: SessionUser | null | undefined): string | null | false {
  if (!user) return false;
  if (user.role === 'reviewer') return null;
  if (user.role === 'staff' && user.unit_code) return user.unit_code;
  return false;
}

/** Whether the user may see an item or batch that belongs to `unitCode`. */
export function canSeeUnit(user: SessionUser | null | undefined, unitCode: string): boolean {
  const scope = unitScope(user);
  return scope === null || scope === unitCode;
}
