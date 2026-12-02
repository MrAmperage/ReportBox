import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirectorySourceRegistry, directorySources } from '../src/app/modules/json-engine/directory-sources.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ITEM = '33333333-3333-4333-8333-333333333333';
const principal = (kind, permissions, enterpriseId = kind === 'system' ? null : A) => ({
    user: { id: ITEM, enterpriseId, isActive: true },
    role: { id: ITEM, kind, enterpriseId },
    permissions,
});
const system = (...grants) => ({ principal: principal('system', grants) });
const tenant = (...grants) => ({ principal: principal('custom', grants) });

test('registry exposes four directory descriptions without acquiring any stores', () => {
    assert.deepEqual(directorySources.list().map(d => d.key), ['organizations', 'administrators', 'users', 'roles']);
    assert.equal(directorySources.get('permissions').lookupOnly, true);
    assert.equal(directorySources.get('missing'), undefined);
    assert.equal(directorySources.source('organizations', { principal: null }), null);
    assert.equal(directorySources.source('missing', system('enterprise.read')), null);
    let resolutions = 0;
    const base = directorySources.get('organizations');
    const registry = createDirectorySourceRegistry([{...base, relations: [], resource: () => { resolutions++; return '/api/enterprises'; }}]);
    registry.list(); registry.get('organizations');
    assert.equal(resolutions, 0);
    registry.source('organizations', system('jsonengine.manage'));
    assert.equal(resolutions, 0);
    registry.source('organizations', system('enterprise.read'));
    assert.equal(resolutions, 1);
});

test('global organizations preserve the existing DataStore contract', () => {
    const ctx = system('enterprise.read');
    const events = ['enterprise.created', 'enterprise.updated', 'enterprise.activity.changed'];
    assert.deepEqual(directorySources.source('organizations', ctx), { url: '/api/enterprises', events, entityReads: true, order: 'createdAt' });
    assert.deepEqual(directorySources.source('organizations', ctx, A), { url: `/api/enterprises/${A}`, events, single: true, eventId: A });
    assert.equal(directorySources.source('organizations', tenant('enterprise.read')), null);
    assert.equal(directorySources.source('organizations', system('jsonengine.manage')), null);
});

test('organization relation supplies the parent context and scoped administrator events', () => {
    const ctx = system('enterprise.read', 'enterprise.admin.manage');
    const relation = directorySources.relation('organizations', 'administrators', ctx, B);
    assert.equal(relation.key, 'administrators');
    assert.equal(relation.context.organizationId, B);
    assert.deepEqual(directorySources.source(relation.key, relation.context), { url: `/api/enterprises/${B}/users`, events: ['enterprise.admin.changed'], enterpriseId: B, entityReads: true, order: 'login' });
    assert.deepEqual(directorySources.source(relation.key, relation.context, ITEM), { url: `/api/enterprises/${B}/users/${ITEM}`, events: ['enterprise.admin.changed'], enterpriseId: B, single: true, eventId: ITEM });
    assert.equal(directorySources.source('administrators', ctx), null);
    assert.equal(directorySources.source('administrators', { ...tenant('enterprise.admin.manage'), organizationId: B }), null);
    assert.equal(directorySources.relation('organizations', 'administrators', system('enterprise.read'), A), null);
    assert.equal(directorySources.relation('organizations', 'missing', ctx, A), null);
});

test('tenant sources resolve from the authenticated tenant, never from arbitrary JSON', () => {
    const ctx = tenant('user.read', 'role.read');
    const users = directorySources.source('users', ctx);
    assert.equal(users.url, `/api/enterprises/${A}/users`);
    assert.deepEqual(users.events, ['user.created', 'user.updated', 'user.activity.changed']);
    assert.equal(users.entityReads, true);
    assert.equal(directorySources.source('users', { ...ctx, organizationId: B }), null);
    assert.equal(directorySources.source('roles', { ...ctx, organizationId: B }), null);
    assert.equal(directorySources.source('roles', ctx, '../roles'), null);
    assert.equal(directorySources.source('users', system('user.read')), null);
    assert.equal(directorySources.source('users', { principal: { ...ctx.principal, user: { ...ctx.principal.user, isActive: false } } }), null);
    assert.equal(directorySources.source('roles', { principal: { ...ctx.principal, role: { ...ctx.principal.role, enterpriseId: B } } }), null);
    assert.deepEqual(directorySources.source('roles', ctx), directorySources.source('roles', { ...ctx, organizationId: A }));
    const lookup = directorySources.source('permissions', ctx);
    assert.equal(lookup.url, `/api/enterprises/${A}/permissions`);
    assert.equal(lookup.entityReads, undefined);
    assert.equal(directorySources.source('permissions', ctx, ITEM), null);
});

test('mutation dispatch uses only registered routes and requires the appropriate grants', () => {
    const ctx = system('enterprise.read', 'enterprise.create', 'enterprise.activate');
    const body = { name: 'Организация' };
    assert.deepEqual(directorySources.request('organizations', ctx, 'create', undefined, body), { method: 'POST', url: '/api/enterprises', body });
    assert.equal(directorySources.request('organizations', ctx, 'create', ITEM, body), null);
    assert.equal(directorySources.request('organizations', ctx, 'edit', ITEM, body), null);
    assert.equal(directorySources.request('organizations', ctx, 'delete', ITEM, null), null);
    assert.equal(directorySources.request('organizations', ctx, 'activity', ITEM, { isActive: false }), null);
    assert.deepEqual(directorySources.request('organizations', ctx, 'activity', ITEM, { isActive: true }), { method: 'PATCH', url: `/api/enterprises/${ITEM}/activity`, body: { isActive: true } });
    assert.equal(directorySources.request('organizations', ctx, 'activity', ITEM, { isActive: 'yes' }), null);
    const admin = { ...system('enterprise.admin.manage'), organizationId: B };
    assert.equal(directorySources.request('administrators', admin, 'password', ITEM, { password: 'sample' }).url, `/api/enterprises/${B}/users/${ITEM}/password`);
    const user = tenant('user.read', 'user.password.reset');
    assert.equal(directorySources.request('users', user, 'password', ITEM, { password: 'sample' }).url, `/api/enterprises/${A}/users/${ITEM}/password`);
    assert.equal(directorySources.request('users', { ...user, organizationId: B }, 'password', ITEM, {}), null);
    assert.equal(directorySources.request('users', user, 'password', undefined, {}), null);
    assert.equal(directorySources.request('users', user, 'password', '../bad', {}), null);
    assert.equal(directorySources.request('roles', tenant('role.read', 'role.update'), 'edit', ITEM, {}), null);
    assert.equal(directorySources.request('roles', tenant('role.read', 'role.delete'), 'delete', ITEM, null).method, 'DELETE');
    assert.equal(directorySources.request('permissions', tenant('role.read', 'role.permissions.manage'), 'edit', ITEM, {}), null);
});

test('unknown and mismatched schema metadata cannot select a source or operation', () => {
    assert.equal(directorySources.matchesDefinition('organizations', {code:'organizations',actions:[{key:'edit'}],relations:[{key:'administrators'}]}), true);
    assert.equal(directorySources.matchesDefinition('roles', {code:'users',actions:[],relations:[]}), false);
    assert.equal(directorySources.matchesDefinition('organizations', {code:'organizations',actions:[{key:'delete'}],relations:[]}), false);
    assert.equal(directorySources.matchesDefinition('organizations', {code:'organizations',actions:[],relations:[{key:'users'}]}), false);
});

test('registration fails for ambiguous keys and missing relation targets', () => {
    const def = directorySources.get('organizations');
    const admin = directorySources.get('administrators');
    assert.throws(() => createDirectorySourceRegistry([def, def]), /Invalid directory source/);
    assert.throws(() => createDirectorySourceRegistry([def]), /Unknown related directory source/);
    assert.throws(() => createDirectorySourceRegistry([{...def, actions:[def.actions[0],def.actions[0]]},admin]), /Invalid directory action/);
    assert.throws(() => createDirectorySourceRegistry([{...def, resource:'enterprises/anything'},admin]), /Invalid directory source/);
    const unsafe = createDirectorySourceRegistry([{...def, resource:()=>'/api/enterprises/../auth'},admin]);
    assert.equal(unsafe.source('organizations', system('enterprise.read')), null);
    const custom = createDirectorySourceRegistry([{...def, relations:[], key:'other', resource:()=>'/api/some-other-module/entities'}]);
    assert.equal(custom.source('other',system('enterprise.read')).url, '/api/some-other-module/entities');
});
