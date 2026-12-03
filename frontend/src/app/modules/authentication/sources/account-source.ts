import type { Definition, Entity, FormOptions } from '../../json-engine/schema';
import type { JsonEngineAction, JsonEngineBehaviorContext, JsonEngineSourceBehavior } from '../../json-engine/registry/source.types';
import { create, edit, activity, password, allowed, text, rowAction, activityAction, invalid, tooLong, formDialog, activityDialog, checkActivity, readyLookup, field, dates, metadata } from '../../json-engine/registry/source-helpers';
import { roleName, canGrantRole } from './role-access';
import { formatFullName, formatRoleName } from '../account-labels';
import { loginValid, newPasswordValidationMessage } from '../../../services/authentication/login-validation';

export const accountActions = (admin: boolean): JsonEngineAction[] => {
    const permission = (tenantPermission: string) => admin ? 'enterprise.admin.manage' : tenantPermission;
    return [create(permission('user.create')), edit(permission('user.update')), activity([permission('user.deactivate')]), password(permission('user.password.reset'))];
};
const roleLookupCache = new WeakMap<readonly Entity[], ReadonlyMap<string, Entity>>();
function roleLookup(rows: readonly Entity[]): ReadonlyMap<string, Entity> {
    let indexed = roleLookupCache.get(rows);
    if (!indexed) { indexed = new Map(rows.map(row => [row.id, row])); roleLookupCache.set(rows, indexed); }
    return indexed;
}
const allowedRoles = (c: JsonEngineBehaviorContext) => readyLookup(c, 'roles') ? c.lookups['roles'].rows.filter(r => canGrantRole(r, c)) : [];
const allowedRole = (c: JsonEngineBehaviorContext, id: unknown) => {
    if (!readyLookup(c, 'roles') || typeof id !== 'string') return false;
    const role = roleLookup(c.lookups['roles'].rows).get(id);
    return !!role && canGrantRole(role, c);
};
export function accountBehavior(admin: boolean): JsonEngineSourceBehavior {
    const grant = (c: JsonEngineBehaviorContext, key: string) => allowed(c, admin ? 'enterprise.admin.manage' : key);
    const manageable = (row: Entity, c: JsonEngineBehaviorContext) => row.id !== c.principal?.user.id && (admin ? grant(c, '') : allowedRole(c, row['roleId']));
    return {
        checkTarget: checkActivity,
        lookupKeys: admin ? [] : ['roles'],
        activeLookups: c => !admin && allowed(c, 'role.read') ? ['roles'] : [],
        project: (row, c) => {
            const role = c.lookups['roles'] ? roleLookup(c.lookups['roles'].rows).get(text(row['roleId'])) : undefined;
            return { ...row, fullName: formatFullName(row['lastName'], row['firstName'], row['middleName']), roleName: admin ? formatRoleName('administrator') : role ? roleName(role) : '' };
        },
        canCreate: c => grant(c, 'user.create') && (admin ? c.parentReady && c.parent?.id === c.organizationId && c.parent?.['isActive'] === true : allowedRoles(c).length > 0),
        actions: (row, c) => !manageable(row, c) ? [] : [
            ...(grant(c, 'user.update') ? [rowAction('edit', 'Редактировать')] : []),
            ...(grant(c, 'user.password.reset') ? [rowAction('password', 'Сбросить пароль')] : []),
            ...(grant(c, 'user.deactivate') ? [activityAction(row)] : []),
        ],
        draft: row => ({ login: text(row?.['login']), firstName: text(row?.['firstName']), lastName: text(row?.['lastName']), middleName: text(row?.['middleName']), roleId: text(row?.['roleId']), password: '', confirmation: '' }),
        dialog: (action, row) => action === 'activity' && row ? activityDialog(row, 'учётной записи',
            `${text(row['login'])}. ${row['isActive'] === true ? 'Пользователь потеряет доступ к системе, его сеансы будут завершены.' : 'Пользователь сможет войти, если организация активна.'}`,
            row['isActive'] === true ? 'Учётная запись деактивирована.' : 'Учётная запись активирована.') : formDialog(action,
            action === 'password' ? 'Сброс пароля' : action === 'create' ? admin ? 'Создание администратора' : 'Создание пользователя' : 'Редактирование учётной записи',
            action === 'password' ? 'Пароль изменён.' : action === 'create' ? 'Учётная запись создана.' : 'Учётная запись обновлена.',
            action === 'password' || action === 'edit' ? 'После сохранения действующие сеансы этой учётной записи будут завершены.' : undefined),
        prepare: (action, row, d, c) => {
            if (action === 'activity' && row) return { body: { isActive: row['isActive'] !== true } };
            const password = text(d['password']);
            if (action === 'create' || action === 'password') {
                const error = newPasswordValidationMessage(password, text(d['confirmation']));
                if (error) return invalid(error);
            }
            if (action === 'password') return { body: { password } };
            const login = text(d['login']).trim(), firstName = text(d['firstName']).trim(), lastName = text(d['lastName']).trim(), middleName = text(d['middleName']).trim(), roleId = text(d['roleId']);
            if (!loginValid(login)) return invalid('Логин должен содержать от 3 до 100 латинских букв, цифр или символов . _ - @. Регистр имеет значение.');
            if ([firstName, lastName, middleName].some(v => tooLong(v, 100))) return invalid('Имя, фамилия и отчество должны содержать не более 100 символов каждое.');
            if (!admin && !allowedRole(c, roleId)) return invalid('Выберите доступную роль.');
            return { body: { login, firstName, lastName, middleName, ...(admin ? {} : { roleId }), ...(action === 'create' ? { password } : {}) } };
        },
        options: (c): FormOptions => admin ? {} : { roleId: allowedRoles(c).map(r => ({ label: text(r['name']), value: r.id })) },
        notice: c => admin ? c.parentReady && c.parent?.['isActive'] === false ? 'Организация неактивна. Создание новых администраторов недоступно.' : '' : c.lookups['roles']?.error ? 'Не удалось загрузить роли. Управление учётными записями ограничено до обновления данных.' : allowed(c, 'user.create') && !allowed(c, 'role.read') ? 'Для выбора роли требуется доступ к списку ролей. Обратитесь к администратору.' : '',
    };
}
export function accountMetadata(admin: boolean): Definition {
    const fields = [ {...field('login','Логин','string',true,true,100),hint:'Регистр букв имеет значение'},field('lastName','Фамилия','string',true,false,100),field('firstName','Имя','string',true,false,100),field('middleName','Отчество','string',true,false,100),field('fullName','ФИО','string'),field('roleName','Роль','string'),{...field('isActive','Статус','status'),trueLabel:'Активен',falseLabel:'Неактивен'},...dates() ];
    if (!admin) fields.push(field('roleId','Роль','reference',true,true));
    fields.push({...field('password','Новый пароль','password',true,true,1024),hint:'Не менее 4 символов. Рекомендуется длинный уникальный пароль.'},field('confirmation','Повторите пароль','password',true,true,1024));
    return {...metadata('users','Пользователи',admin?'Создать администратора':'Создать пользователя',fields,['create','edit','activity','password']), ...(admin ? {scope:'organization' as const} : {})};
}
