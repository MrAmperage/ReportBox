import type { JsonEngineSourceBehavior, JsonEngineSourceDefinition } from '../../json-engine/registry/source.types';
import { create, edit, allowed, text, strings, rowAction, invalid, tooLong, formDialog, readyLookup, field, dates, metadata } from '../../json-engine/registry/source-helpers';
import { tenantResource } from '../../enterprise/sources/enterprise-resource';
import { roleName, canGrantRole } from './role-access';
import { rolePreview } from './role-preview';
import { permissionName } from '../../../services/authentication/permission-names';

const roleBehavior: JsonEngineSourceBehavior = {
    lookupKeys: ['permissions'],
    activeLookups: (c, action) => allowed(c, 'role.permissions.manage') && (action === 'create' || action === 'edit') ? ['permissions'] : [],
    project: row => ({ ...row, name: roleName(row), permissionCount: strings(row['permissions']).length, permissionNames: strings(row['permissions']).map(code => permissionName(code)) }),
    canCreate: c => allowed(c, 'role.create'),
    actions: (row, c) => !canGrantRole(row, c) || row.id === c.principal?.role.id ? [] : [
        ...(allowed(c, 'role.update', 'role.permissions.manage') ? [rowAction('edit', 'Редактировать')] : []),
        ...(allowed(c, 'role.delete') ? [rowAction('delete', 'Удалить', true)] : []),
    ],
    draft: row => ({ name: text(row?.['name']), description: text(row?.['description']), permissions: strings(row?.['permissions']) }),
    dialog: (action, row, c) => !['create', 'edit', 'delete'].includes(action) ? null : action === 'delete' && row ? { title: 'Удаление роли', ok: 'Удалить', danger: true, success: 'Роль удалена.', text: `Удалить роль «${text(row['name'])}»? Если роль назначена пользователям, сервер не позволит её удалить.` }
        : { ...formDialog(action, action === 'create' ? 'Создание роли' : 'Редактирование роли', action === 'create' ? 'Роль создана.' : 'Роль обновлена.', action === 'edit' ? 'Изменение полномочий влияет на доступ пользователей этой роли.' : !allowed(c, 'role.permissions.manage') ? 'Роль будет создана без полномочий.' : undefined)!, hidden: allowed(c, 'role.permissions.manage') ? [] : ['permissions'] },
    prepare: (action, _row, d, c) => {
        if (action === 'delete') return { body: null };
        const name = text(d['name']).trim(), description = text(d['description']).trim(), permissions = [...new Set(strings(d['permissions']))];
        if (!name || tooLong(name, 100) || tooLong(description, 2000) || /^(system|administrator)$/i.test(name)) return invalid('Укажите другое наименование (до 100 символов) и описание до 2000 символов. Названия встроенных ролей использовать нельзя.');
        if (allowed(c, 'role.permissions.manage')) {
            if (!readyLookup(c, 'permissions')) return invalid('Дождитесь загрузки полномочий или повторите запрос.');
            if (permissions.length > 1000 || permissions.some(code => !c.lookups['permissions'].rows.some(p => p['code'] === code))) return invalid('Проверьте выбранные полномочия. Некоторые из них недоступны.');
        } else if (permissions.length) return invalid('У вас нет права назначать полномочия.');
        return { body: { name, description, permissions } };
    },
    options: c => ({ permissions: (c.lookups['permissions']?.rows ?? []).map(p => ({ label: permissionName(text(p['code']), text(p['name'])), value: text(p['code']) })) }),
};

const roleMetadata = metadata('roles','Роли и полномочия','Создать роль',[
    field('name','Наименование','string',true,true,100),field('description','Описание','textarea',true,false,2000),{...field('isSystem','Тип','flag'),trueLabel:'Встроенная',falseLabel:'Пользовательская'},field('permissionCount','Количество полномочий','number'),field('permissionNames','Полномочия','textlist'),...dates(),{...field('permissions','Полномочия','multiselect',true),keepInForm:true},
],['create','edit','delete']);


export const rolesSource: JsonEngineSourceDefinition = {
    key: 'roles', name: 'Роли и полномочия', scope: 'enterprise', permission: 'role.read', resource: tenantResource('roles'),
    schemaEvent: 'schema.roles.changed',
    events: ['role.created', 'role.updated', 'role.deleted', 'auth.permissions.changed'], order: 'name', entityReads: true,
    actions: [create('role.create'), edit('role.update', 'role.permissions.manage'), { key: 'delete', method: 'DELETE', target: 'item', permissions: ['role.delete'] }], relations: [], behavior: roleBehavior, metadata: roleMetadata, preview: rolePreview,
};

export const permissionsSource: JsonEngineSourceDefinition = {
    key: 'permissions', name: 'Доступные полномочия', scope: 'enterprise', permission: 'role.read', resource: tenantResource('permissions'),
    events: ['role.created', 'role.updated', 'role.deleted', 'auth.permissions.changed'], entityReads: false, actions: [], relations: [], lookupOnly: true,
};
