import test from 'node:test';
import assert from 'node:assert/strict';
import './support/typescript-imports.mjs';
import { formatFullName, formatRoleName } from '../src/app/modules/authentication/account-labels.ts';
import { permissionName } from '../src/app/services/authentication/permission-names.ts';
const { roleLabel, organizationLabel, fullName } = await import('../src/app/modules/authentication/profile/profile-labels.ts');

test('permission captions cover the global and tenant catalogs with safe fallback', () => {
    assert.equal(permissionName('user.read'),'Просмотр пользователей');
    assert.equal(permissionName('enterprise.read'),'Просмотр организаций');
    assert.equal(permissionName('schema.manage'),'Управление схемами справочников');
    assert.equal(permissionName('navigation.manage'),'Управление меню');
    assert.equal(permissionName('future.read','Новое право'),'Новое право');
    assert.equal(permissionName('constructor','Неизвестное право'),'Неизвестное право');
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
