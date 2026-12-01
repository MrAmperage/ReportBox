import test from 'node:test';
import assert from 'node:assert/strict';
import { sameAccessScope } from '../src/app/services/authentication/session-scope.ts';

const principal = {
    sessionId: 'session-a',
    user: { id: 'user-a', enterpriseId: 'enterprise-a', roleId: 'role-a', isActive: true, login: 'user' },
    role: { id: 'role-a', enterpriseId: 'enterprise-a', kind: 'custom', isSystem: false },
    permissions: ['user.read', 'role.read'],
};

test('same security scope survives ordinary profile refresh or reordered permissions', () => {
    assert.equal(sameAccessScope(principal, { ...principal, user: { ...principal.user, login: 'renamed' }, permissions: ['role.read', 'user.read'] }), true);
});
test('initial authentication or a different session invalidates scope', () => {
    assert.equal(sameAccessScope(null, principal), false);
    assert.equal(sameAccessScope(principal, { ...principal, sessionId: 'session-b' }), false);
});
test('changes in identity, tenant, role, activity or permissions invalidate scope', () => {
    for (const user of [{ id: 'user-b' }, { enterpriseId: 'enterprise-b' }, { roleId: 'role-b' }, { isActive: false }]) {
        assert.equal(sameAccessScope(principal, { ...principal, user: { ...principal.user, ...user } }), false);
    }
    for (const role of [{ kind: 'administrator' }, { id: 'role-b' }, { enterpriseId: null }, { isSystem: true }]) {
        assert.equal(sameAccessScope(principal, { ...principal, role: { ...principal.role, ...role } }), false);
    }
    assert.equal(sameAccessScope(principal, { ...principal, permissions: ['user.read'] }), false);
    assert.equal(sameAccessScope(principal, { ...principal, permissions: ['user.read', 'role.update'] }), false);
});
