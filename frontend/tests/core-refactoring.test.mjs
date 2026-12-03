import test from 'node:test';
import assert from 'node:assert/strict';
import './support/typescript-imports.mjs';
import { moveItem, removeItem } from '../src/app/shared/collections/ordered-collection.ts';
import { formatFullName, formatRoleName } from '../src/app/modules/authentication/account-labels.ts';
const { roleLabel, organizationLabel, fullName } = await import('../src/app/modules/authentication/profile/profile-labels.ts');

test('ordered collection moves only valid items, preserving identity and boundary order', () => {
    const a = {id: 'a'}, b = {id: 'b'}, c = {id: 'c'};
    const rows = [a, b, c];
    assert.equal(moveItem(rows, 0, -1), false);
    assert.equal(moveItem(rows, 3, -1), false);
    assert.equal(moveItem(rows, 1, 0), false);
    assert.equal(moveItem(rows, 0.5, 1), false);
    assert.deepEqual(rows, [a, b, c]);
    assert.equal(moveItem(rows, 1, -1), true);
    assert.equal(rows[0], b);
    assert.deepEqual(rows, [b, a, c]);
    assert.equal(removeItem(rows, -1), false);
    assert.equal(removeItem(rows, 3), false);
    assert.equal(removeItem(rows, 1), true);
    assert.deepEqual(rows, [b, c]);
});

test('profile labels distinguish identity and active organization', () => {
    const system = {user: {enterpriseId: null, firstName:'Иван', lastName:'Иванов', middleName:''}, role: {enterpriseId:null, kind:'system'}, activeEnterpriseName:''};
    assert.equal(roleLabel(system), 'Системный администратор');
    assert.equal(organizationLabel(system), 'Системная область');
    const selected = {...system, activeEnterpriseName:'Карьер'};
    assert.equal(roleLabel(selected), roleLabel(system));
    assert.equal(organizationLabel(selected), 'Карьер');
    const tenant = {...selected, user:{...system.user, enterpriseId:'a'}, role:{enterpriseId:'a',kind:'administrator'}};
    assert.equal(roleLabel(tenant), 'Администратор организации');
    assert.equal(organizationLabel(tenant), 'Карьер');
    assert.equal(roleLabel({...tenant,role:{...tenant.role,kind:'custom',name:'Диспетчер'}}), 'Диспетчер');
    assert.equal(organizationLabel({...tenant,activeEnterpriseName:''}), 'Не указано');
    assert.equal(fullName(system.user), 'Иванов Иван');
    assert.equal(formatFullName('Иванов', null, 123), 'Иванов');
    assert.equal(formatFullName(undefined, '', 'Сергеевич'), 'Сергеевич');
    assert.equal(formatRoleName('custom', null), '');
    assert.equal(formatRoleName('administrator'), roleLabel(tenant));
});
