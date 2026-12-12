// Unit tests of lib/access.ts: G12 for the 4 test accounts (TEST-DATA.md section 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './_ts-hook.test.mts';

const A = await import('./access.ts');

const staff1 = { username: 'staff1', role: 'staff', unit_code: 'U1' } as const;
const staff2 = { username: 'staff2', role: 'staff', unit_code: 'U2' } as const;
const reviewer1 = { username: 'reviewer1', role: 'reviewer', unit_code: null } as const;
const admin1 = { username: 'admin1', role: 'admin', unit_code: null } as const;

const PAGES = ['/submit', '/results', '/batches/abc', '/report', '/telemetry'];

test('G12 page access matrix', () => {
  const want: Record<string, (null | 403)[]> = {
    staff1: [null, null, null, 403, 403],
    reviewer1: [403, null, null, null, 403],
    admin1: [403, 403, 403, 403, null],
  };
  for (const [user, row] of [[staff1, want.staff1], [reviewer1, want.reviewer1], [admin1, want.admin1]] as const)
    PAGES.forEach((p, i) => assert.equal(A.pageAccess(user, p), row[i], `${user.username} ${p}`));
  for (const p of PAGES) assert.equal(A.pageAccess(null, p), '/login', p);
  assert.equal(A.pageAccess(null, '/login'), null);
  assert.equal(A.pageAccess(null, '/api/health'), null);
  assert.equal(A.pageAccess(staff1, '/reports'), null); // not a prefix match of /report
});

test('G12 API: submit and override', () => {
  assert.equal(A.apiAccess(staff1, 'submit'), 200);
  assert.equal(A.apiAccess(admin1, 'submit'), 403);
  assert.equal(A.apiAccess(reviewer1, 'submit'), 403);
  assert.equal(A.apiAccess(reviewer1, 'override'), 200);
  assert.equal(A.apiAccess(staff1, 'override'), 403);
  assert.equal(A.apiAccess(admin1, 'override'), 403);
  assert.equal(A.apiAccess(null, 'submit'), 401);
  assert.equal(A.apiAccess(reviewer1, 'report'), 200);
  assert.equal(A.apiAccess(staff1, 'report'), 403);
  assert.equal(A.apiAccess(admin1, 'telemetry'), 200);
  assert.equal(A.apiAccess(reviewer1, 'telemetry'), 403);
  assert.equal(A.actionFor('/api/items/123/override'), 'override');
  assert.equal(A.actionFor('/api/report/csv'), 'report');
  assert.equal(A.actionFor('/api/submit'), 'submit');
  assert.equal(A.actionFor('/api/test/reset'), 'public');
});

test('G12 unit visibility', () => {
  assert.equal(A.canSeeUnit(staff2, 'U1'), false);
  assert.equal(A.canSeeUnit(staff2, 'U2'), true);
  assert.equal(A.canSeeUnit(staff1, 'U1'), true);
  assert.equal(A.canSeeUnit(reviewer1, 'U1'), true);
  assert.equal(A.canSeeUnit(reviewer1, 'U2'), true);
  assert.equal(A.canSeeUnit(admin1, 'U1'), false);
  assert.equal(A.canSeeUnit(null, 'U1'), false);
  assert.equal(A.unitScope(staff1), 'U1');
  assert.equal(A.unitScope(reviewer1), null);
  assert.equal(A.unitScope(admin1), false);
});

test('home page per role', () => {
  assert.equal(A.homePath('staff'), '/submit');
  assert.equal(A.homePath('reviewer'), '/results');
  assert.equal(A.homePath('admin'), '/telemetry');
});
