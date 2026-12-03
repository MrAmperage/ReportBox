import test from 'node:test';
import assert from 'node:assert/strict';
import './support/typescript-imports.mjs';
const { validateNavigation, visibleNavigation, findSection, firstSection, flattenSections } = await import('../src/app/navigation/navigation.ts');

const section = (id, scope, permissions, order = 10, extra = {}) => ({ kind: 'section', id, route: id, title: id, icon: 'bank', order, scope, permissions, ...extra });
const enterprises = section('enterprises', 'global', ['enterprise.read']);
const users = section('users', 'enterprise', ['user.read'], 20);
const roles = section('roles', 'enterprise', ['role.read'], 30);
const registry = [roles, enterprises, users];
const principal = (kind, permissions, enterpriseId = kind === 'system' ? null : 'tenant-a') => ({
    user: { id: 'u', roleId: 'r', enterpriseId, isActive: true },
    role: { id: 'r', enterpriseId, kind }, permissions, sessionId: 's',
});
const ids = items => items.map(item => item.id);

test('System sees only global sections even if a tenant permission appears', () => {
    const visible = visibleNavigation(registry, principal('system', ['enterprise.read', 'user.read', 'role.read']));
    assert.deepEqual(ids(visible), ['enterprises']);
    assert.equal(firstSection(visible).route, 'enterprises');
    assert.equal(findSection(visible, 'users'), undefined);
});
test('Administrator sees ordered tenant sections, not System pages', () => {
    const visible = visibleNavigation(registry, principal('administrator', ['enterprise.read', 'role.read', 'user.read']));
    assert.deepEqual(ids(visible), ['users', 'roles']);
    assert.equal(firstSection(visible).route, 'users');
    assert.equal(findSection(visible, 'roles'), roles);
    assert.equal(findSection(visible, 'enterprises'), undefined);
});
test('Custom sees only granted sections; unknown or case-distinct paths are unavailable', () => {
    const visible = visibleNavigation(registry, principal('custom', ['role.read']));
    assert.deepEqual(ids(visible), ['roles']);
    assert.equal(findSection(visible, 'Roles'), undefined);
    assert.equal(findSection(visible, 'not-registered'), undefined);
});
test('Anonymous, inactive, invalid scope and no permissions fail closed', () => {
    const valid = principal('custom', ['role.read']);
    for (const p of [null, principal('custom', []), principal('custom', ['role.read'], null), principal('system', ['enterprise.read'], 'tenant-a'), { ...valid, user: { ...valid.user, isActive: false } }, { ...valid, role: { ...valid.role, enterpriseId: 'other' } }]) {
        const visible = visibleNavigation(registry, p);
        assert.deepEqual(visible, []);
        assert.equal(firstSection(visible), undefined);
    }
});
test('Nested groups are ordered and pruned; parent permissions cannot grant a child', () => {
    const nested = { kind: 'group', id: 'settings', title: 'Настройки', icon: 'setting', order: 10, scope: 'enterprise', permissions: [], children: [roles, users] };
    const group = { kind: 'group', id: 'admin', title: 'Администрирование', icon: 'setting', order: 10, scope: 'enterprise', permissions: ['admin.access'], children: [nested] };
    validateNavigation([group]);
    assert.deepEqual(visibleNavigation([group], principal('custom', ['admin.access'])), []);
    assert.deepEqual(visibleNavigation([group], principal('custom', ['user.read'])), []);
    const visible = visibleNavigation([group], principal('custom', ['admin.access', 'user.read']));
    assert.equal(firstSection(visible), users);
    assert.equal(findSection(visible, 'users'), users);
    assert.equal(findSection(visible, 'roles'), undefined);
    assert.deepEqual(ids(nested.children), ['roles', 'users']);
    assert.deepEqual(ids(flattenSections(visible)), ['users']);
    assert.deepEqual(ids(flattenSections(visibleNavigation([group], principal('custom', ['admin.access', 'role.read', 'user.read'])))), ['users', 'roles']);
});
test('All requested permissions are required and no feature loader runs when projecting', () => {
    let loads = 0;
    const restricted = section('restricted', 'enterprise', ['user.read', 'role.read'], 10, { loadComponent: async () => { loads++; } });
    assert.deepEqual(visibleNavigation([restricted], principal('custom', ['role.read'])), []);
    assert.equal(firstSection(visibleNavigation([restricted], principal('custom', ['user.read', 'role.read']))), restricted);
    assert.equal(loads, 0);
});
test('Registration rejects duplicate IDs/routes and invalid or unprotected sections', () => {
    validateNavigation(registry);
    for (const bad of [[users, users], [users, section('duplicate', 'enterprise', ['user.read'], 1, { route: 'users' })], [section('bad', 'global', [])], [section('bad', 'global', ['enterprise.read'], 1, { route: '../login' })]]) {
        assert.throws(() => validateNavigation(bad));
    }
});

test('System in a selected organization sees tenant sections without changing account identity', () => {
    const p = {...principal('system', ['enterprise.read','user.read','role.read']), activeEnterpriseId:'tenant-a'};
    assert.deepEqual(ids(visibleNavigation(registry,p)), ['users','roles']);
    assert.equal(p.user.enterpriseId,null);
    assert.equal(p.role.kind,'system');
    assert.deepEqual(ids(visibleNavigation(registry,{...p,activeEnterpriseId:null})), ['enterprises']);
});
