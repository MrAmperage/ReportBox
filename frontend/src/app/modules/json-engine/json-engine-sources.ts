import type { AuthenticationPrincipal } from '../../services/authentication/authentication.types';
import type { DataStoreSource } from '../../services/data-store/data-store';
import type { Definition, FieldDefinition, Entity, Draft, FormMode, FormOptions } from './schema';

/** A registration is only a description and a factory. It never acquires a DataStore. */
export interface JsonEngineSourceContext {
    readonly principal: AuthenticationPrincipal | null;
    /** Only for a related System directory, derived from the selected parent entity. */
    readonly organizationId?: string;
}
export interface JsonEngineAction {
    readonly key: string;
    readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    readonly target: 'collection' | 'item';
    readonly suffix?: string;
    readonly permissions: readonly string[] | ((body: unknown) => readonly string[] | null);
}
export interface JsonEngineRelation {
    readonly key: string;
    readonly source: string;
    readonly context: (parent: JsonEngineSourceContext, itemId: string) => JsonEngineSourceContext;
}
export interface JsonEngineSourceDefinition {
    readonly key: string;
    readonly name: string;
    readonly scope: 'global' | 'enterprise' | 'organization';
    readonly permission: string;
    /** Trusted code resolves the canonical same-origin collection URL, not the JSON schema. */
    readonly resource: (organizationId: string | null) => string;
    readonly events: DataStoreSource['events'];
    readonly order?: DataStoreSource['order'];
    readonly entityReads: boolean;
    readonly actions: readonly JsonEngineAction[];
    readonly relations: readonly JsonEngineRelation[];
    /** A supporting lookup is not a directory offered by the constructor. */
    readonly lookupOnly?: boolean;
    readonly behavior?: JsonEngineSourceBehavior;
    readonly metadata?: Definition;
}
export interface JsonEngineRequest {
    readonly method: JsonEngineAction['method'];
    readonly url: string;
    readonly body: unknown;
}
const keyPattern = /^[a-z][a-z0-9-]*$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = (id: string | null | undefined): id is string => !!id && uuidPattern.test(id) && id !== '00000000-0000-0000-0000-000000000000';
function permitted(context: JsonEngineSourceContext, permissions: readonly string[]): boolean {
    const p = context.principal;
    return !!p?.user.isActive && p.user.enterpriseId === p.role.enterpriseId && permissions.every(code => p.permissions.includes(code));
}
function resourceURL(def: JsonEngineSourceDefinition, context: JsonEngineSourceContext): string | null {
    if (!permitted(context, [def.permission])) return null;
    const p = context.principal!;
    const system = p.role.kind === 'system' && p.user.enterpriseId === null;
    let organizationId: string | null;
    switch (def.scope) {
        case 'global':
            if (!system || context.organizationId !== undefined) return null;
            organizationId = null;
            break;
        case 'organization':
            if (!system || !validId(context.organizationId)) return null;
            organizationId = context.organizationId;
            break;
        case 'enterprise':
            if (p.role.kind === 'system' || !validId(p.user.enterpriseId) || (context.organizationId !== undefined && context.organizationId !== p.user.enterpriseId)) return null;
            organizationId = p.user.enterpriseId;
            break;
        default: return null;
    }
    const url = def.resource(organizationId);
    // Canonical API paths only, no query strings, fragments, dot segments or alternative origins.
    return /^\/api\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(url) ? url : null;
}

/** The registry owns URL resolution, event contracts and allowlisted REST operations.
 * It has no Angular dependencies at runtime and never owns live stores or subscriptions.
 */
export function createJsonEngineSourceRegistry(definitions: readonly JsonEngineSourceDefinition[]) {
    const byKey = new Map<string, JsonEngineSourceDefinition>();
    for (const def of definitions) {
        if (!keyPattern.test(def.key) || byKey.has(def.key) || !def.name.trim() || !def.permission || typeof def.resource !== 'function' || !def.events.length || new Set(def.events).size !== def.events.length) throw new Error(`Invalid dictionary source: ${def.key}`);
        const actions = new Set<string>();
        for (const action of def.actions) {
            if (!keyPattern.test(action.key) || actions.has(action.key) || (action.suffix !== undefined && !keyPattern.test(action.suffix))) throw new Error(`Invalid dictionary action: ${def.key}/${action.key}`);
            actions.add(action.key);
        }
        const relations = new Set<string>();
        for (const relation of def.relations) {
            if (!keyPattern.test(relation.key) || relations.has(relation.key)) throw new Error(`Invalid dictionary relation: ${def.key}/${relation.key}`);
            relations.add(relation.key);
        }
        if (def.metadata && (def.lookupOnly || def.metadata.code !== def.key || def.metadata.name !== def.name ||
            new Set(def.metadata.fields.map(f=>f.key)).size !== def.metadata.fields.length ||
            def.metadata.actions.some(a=>!def.actions.some(v=>v.key===a.key)) ||
            def.metadata.relations.some(r=>!def.relations.some(v=>v.key===r.key && v.source===r.source)))) throw new Error(`Invalid source metadata: ${def.key}`);
        byKey.set(def.key, def);
    }
    for (const def of byKey.values()) for (const relation of def.relations) {
        const target = byKey.get(relation.source);
        if (!target || target.lookupOnly) throw new Error(`Unknown related dictionary source: ${relation.source}`);
    }
    const get = (key: string) => byKey.get(key);
    const source = (key: string, context: JsonEngineSourceContext, itemId?: string): DataStoreSource | null => {
        const def = get(key);
        if (!def) return null;
        const url = resourceURL(def, context);
        if (!url || (itemId !== undefined && (!def.entityReads || !validId(itemId)))) return null;
        const scope = def.scope === 'organization' ? { enterpriseId: context.organizationId } : {};
        return itemId === undefined
            ? { url, events: def.events, ...scope, ...(def.entityReads ? { entityReads: true } : {}), ...(def.order ? { order: def.order } : {}) }
            : { url: `${url}/${encodeURIComponent(itemId)}`, events: def.events, ...scope, single: true, eventId: itemId };
    };
    return {
        get,
        metadata: (key: string) => get(key)?.metadata,
        list: () => [...byKey.values()].filter(def => !def.lookupOnly),
        source,
        /** Trusted frontend field metadata is bound to the registered source.
         * Never accept a schema record for a different source or unknown action/relation. */
        matchesDefinition(key: string, metadata: Definition): boolean {
            const def = get(key);
            return !!def && !def.lookupOnly && metadata?.code === key && Array.isArray(metadata.actions) && Array.isArray(metadata.relations) &&
                metadata.actions.every(a => def.actions.some(v => v.key === a.key)) &&
                metadata.relations.every(r => def.relations.some(v => v.key === r.key && v.source === r.source));
        },
        relation(key: string, relationKey: string, context: JsonEngineSourceContext, itemId: string): { key: string; context: JsonEngineSourceContext } | null {
            if (!validId(itemId) || !source(key, context)) return null;
            const relation = get(key)?.relations.find(r => r.key === relationKey);
            if (!relation) return null;
            const relatedContext = relation.context(context, itemId);
            return source(relation.source, relatedContext) ? { key: relation.source, context: relatedContext } : null;
        },
        request(key: string, context: JsonEngineSourceContext, actionKey: string, itemId: string | undefined, body: unknown): JsonEngineRequest | null {
            const def = get(key), action = def?.actions.find(a => a.key === actionKey);
            if (!def || !action || def.lookupOnly) return null;
            const url = resourceURL(def, context);
            if (!url || (action.target === 'item' ? !validId(itemId) : itemId !== undefined)) return null;
            const required = typeof action.permissions === 'function' ? action.permissions(body) : action.permissions;
            if (!required || !permitted(context, required)) return null;
            const target = action.target === 'item' ? `${url}/${encodeURIComponent(itemId!)}` : url;
            return { method: action.method, url: action.suffix ? `${target}/${action.suffix}` : target, body };
        },
    };
}

const organizationResource = () => '/api/enterprises';
const tenantResource = (resource: string) => (organizationId: string | null) => organizationId === null ? '' : `/api/enterprises/${encodeURIComponent(organizationId)}/${resource}`;
const create = (permission: string): JsonEngineAction => ({ key: 'create', method: 'POST', target: 'collection', permissions: [permission] });
const edit = (...permissions: string[]): JsonEngineAction => ({ key: 'edit', method: 'PUT', target: 'item', permissions });
const activity = (permissions: JsonEngineAction['permissions']): JsonEngineAction => ({ key: 'activity', method: 'PATCH', target: 'item', suffix: 'activity', permissions });
const password = (permission: string): JsonEngineAction => ({ key: 'password', method: 'POST', target: 'item', suffix: 'password', permissions: [permission] });
const accountActions = (admin: boolean): JsonEngineAction[] => {
    const permission = (tenantPermission: string) => admin ? 'enterprise.admin.manage' : tenantPermission;
    return [create(permission('user.create')), edit(permission('user.update')), activity([permission('user.deactivate')]), password(permission('user.password.reset'))];
};
const organizationActivity: JsonEngineAction['permissions'] = body => {
    if (typeof body !== 'object' || body === null || !('isActive' in body) || typeof body.isActive !== 'boolean') return null;
    return [body.isActive ? 'enterprise.activate' : 'enterprise.deactivate'];
};

// Source-specific rules are trusted code. They contain no Angular components or store instances.
export interface JsonEngineLookup {
    readonly rows: readonly Entity[];
    readonly ready: boolean;
    readonly busy: boolean;
    readonly error: string;
}
export interface JsonEngineBehaviorContext extends JsonEngineSourceContext {
    readonly parent: Entity | null;
    readonly parentReady: boolean;
    readonly lookups: Readonly<Record<string, JsonEngineLookup>>;
}
export interface JsonEngineRowAction { id: string; label: string; danger?: boolean }
export interface JsonEngineDialog {
    title: string; ok: string; success: string; danger?: boolean;
    mode?: FormMode; text?: string; hint?: string; hidden?: readonly string[];
}
export type JsonEnginePrepared = { body: unknown } | { error: string };
export interface JsonEngineSourceBehavior {
    readonly lookupKeys?: readonly string[];
    readonly activeLookups?: (context: JsonEngineBehaviorContext, action: string | null) => readonly string[];
    project: (row: Entity, context: JsonEngineBehaviorContext) => Entity;
    canCreate: (context: JsonEngineBehaviorContext) => boolean;
    actions: (row: Entity, context: JsonEngineBehaviorContext) => JsonEngineRowAction[];
    draft: (row: Entity | null) => Draft;
    dialog: (action: string, row: Entity | null, context: JsonEngineBehaviorContext) => JsonEngineDialog | null;
    prepare: (action: string, row: Entity | null, draft: Draft, context: JsonEngineBehaviorContext) => JsonEnginePrepared;
    checkTarget?: (action: string, snapshot: Entity, current: Entity) => string | undefined;
    options?: (context: JsonEngineBehaviorContext) => FormOptions;
    notice?: (context: JsonEngineBehaviorContext) => string;
}
const allowed = (c: JsonEngineBehaviorContext, ...permissions: string[]) => permitted(c, permissions);
const text = (value: unknown) => typeof value === 'string' ? value : '';
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
const rowAction = (id: string, label: string, danger = false): JsonEngineRowAction => ({ id, label, danger });
const activityAction = (row: Entity) => rowAction('activity', row['isActive'] === true ? 'Деактивировать' : 'Активировать', row['isActive'] === true);
const invalid = (error: string): JsonEnginePrepared => ({ error });
const tooLong = (value: string, max: number) => Array.from(value).length > max || value.includes('\0');
const formDialog = (action: string, title: string, success: string, hint?: string): JsonEngineDialog | null => action === 'create' || action === 'edit' || action === 'password'
    ? { title, success, ok: action === 'create' ? 'Создать' : 'Сохранить', mode: action, hint } : null;
const activityDialog = (row: Entity, noun: string, text: string, success: string): JsonEngineDialog => ({
    title: `${row['isActive'] === true ? 'Деактивация' : 'Активация'} ${noun}`, ok: row['isActive'] === true ? 'Деактивировать' : 'Активировать', danger: row['isActive'] === true, text, success,
});
const checkActivity = (action: string, snapshot: Entity, current: Entity): string | undefined => action === 'activity' && snapshot['isActive'] !== current['isActive'] ? 'Статус изменился. Закройте форму и проверьте актуальные сведения.' : undefined;
const organizationBehavior: JsonEngineSourceBehavior = {
    checkTarget: checkActivity,
    project: row => row,
    canCreate: c => allowed(c, 'enterprise.create'),
    actions: (row, c) => [
        ...(allowed(c, 'enterprise.update') ? [rowAction('edit', 'Редактировать')] : []),
        ...(allowed(c, row['isActive'] === true ? 'enterprise.deactivate' : 'enterprise.activate') ? [activityAction(row)] : []),
    ],
    draft: row => ({ name: text(row?.['name']), description: text(row?.['description']), timezone: text(row?.['timezone']) || 'UTC' }),
    dialog: (action, row) => action === 'activity' && row ? activityDialog(row, 'организации',
        `${text(row['name'])}. ${row['isActive'] === true ? 'Пользователи организации потеряют доступ, а их действующие сеансы будут завершены. Данные сохранятся.' : 'Пользователи организации снова смогут войти в систему, если их учётные записи активны.'}`,
        row['isActive'] === true ? 'Организация деактивирована.' : 'Организация активирована.') : formDialog(action, action === 'create' ? 'Создание организации' : 'Редактирование организации', action === 'create' ? 'Организация создана.' : 'Организация обновлена.'),
    prepare: (action, row, d) => {
        if (action === 'activity' && row) return { body: { isActive: row['isActive'] !== true } };
        const name = text(d['name']).trim(), description = text(d['description']).trim(), timezone = text(d['timezone']);
        return !name || tooLong(name, 200) || tooLong(description, 2000) || !timezone ? invalid('Укажите наименование до 200 символов, описание до 2000 символов и часовой пояс.') : { body: { name, description, timezone } };
    },
};
const permissionNames: Readonly<Record<string, string>> = {
    'user.read': 'Просмотр пользователей', 'user.create': 'Создание пользователей', 'user.update': 'Редактирование пользователей',
    'user.deactivate': 'Изменение активности пользователей', 'user.password.reset': 'Сброс паролей пользователей',
    'role.read': 'Просмотр ролей', 'role.create': 'Создание ролей', 'role.update': 'Редактирование ролей',
    'role.delete': 'Удаление ролей', 'role.permissions.manage': 'Назначение полномочий',
};
const permissionName = (code: string, fallback = code) => Object.hasOwn(permissionNames, code) ? permissionNames[code] : fallback;
const roleName = (role: Entity) => role['kind'] === 'administrator' ? 'Администратор' : text(role['name']);
const canGrantRole = (role: Entity, c: JsonEngineBehaviorContext) => role['kind'] === 'custom' && Array.isArray(role['permissions']) && role['permissions'].every(p => typeof p === 'string' && allowed(c, p));
const readyLookup = (c: JsonEngineBehaviorContext, key: string) => c.lookups[key]?.ready === true && !c.lookups[key]?.error;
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
function accountBehavior(admin: boolean): JsonEngineSourceBehavior {
    const grant = (c: JsonEngineBehaviorContext, key: string) => allowed(c, admin ? 'enterprise.admin.manage' : key);
    const manageable = (row: Entity, c: JsonEngineBehaviorContext) => row.id !== c.principal?.user.id && (admin ? grant(c, '') : allowedRole(c, row['roleId']));
    return {
        checkTarget: checkActivity,
        lookupKeys: admin ? [] : ['roles'],
        activeLookups: c => !admin && allowed(c, 'role.read') ? ['roles'] : [],
        project: (row, c) => {
            const role = c.lookups['roles'] ? roleLookup(c.lookups['roles'].rows).get(text(row['roleId'])) : undefined;
            return { ...row, fullName: [row['lastName'], row['firstName'], row['middleName']].filter(v => typeof v === 'string' && v).join(' '), roleName: admin ? 'Администратор' : role ? roleName(role) : '' };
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
                if (Array.from(password).length < 4 || new TextEncoder().encode(password).length > 1024 || password.includes('\0')) return invalid('Введите допустимый пароль длиной не менее 4 символов.');
                if (password !== text(d['confirmation'])) return invalid('Пароли не совпадают.');
            }
            if (action === 'password') return { body: { password } };
            const login = text(d['login']).trim(), firstName = text(d['firstName']).trim(), lastName = text(d['lastName']).trim(), middleName = text(d['middleName']).trim(), roleId = text(d['roleId']);
            if (!/^[A-Za-z0-9._@-]{3,100}$/.test(login)) return invalid('Логин должен содержать от 3 до 100 латинских букв, цифр или символов . _ - @. Регистр имеет значение.');
            if ([firstName, lastName, middleName].some(v => tooLong(v, 100))) return invalid('Имя, фамилия и отчество должны содержать не более 100 символов каждое.');
            if (!admin && !allowedRole(c, roleId)) return invalid('Выберите доступную роль.');
            return { body: { login, firstName, lastName, middleName, ...(admin ? {} : { roleId }), ...(action === 'create' ? { password } : {}) } };
        },
        options: (c): FormOptions => admin ? {} : { roleId: allowedRoles(c).map(r => ({ label: text(r['name']), value: r.id })) },
        notice: c => admin ? c.parentReady && c.parent?.['isActive'] === false ? 'Организация неактивна. Создание новых администраторов недоступно.' : '' : c.lookups['roles']?.error ? 'Не удалось загрузить роли. Управление учётными записями ограничено до обновления данных.' : allowed(c, 'user.create') && !allowed(c, 'role.read') ? 'Для выбора роли требуется доступ к списку ролей. Обратитесь к администратору.' : '',
    };
}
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

// Presentation metadata belongs to the client registration, never to stored JSON.
const field = (key: string, label: string, type: FieldDefinition['type'], editable = false, required = false, maxLength = 0): FieldDefinition => ({ key, label, type, editable, required, maxLength });
const dates = () => [field('createdAt', 'Дата создания', 'datetime'), field('updatedAt', 'Последнее изменение', 'datetime')];
const actionLabels: Record<string, string> = {create:'Создать', edit:'Редактировать', activity:'Изменить активность', password:'Сбросить пароль', delete:'Удалить'};
const metadata = (code: string, name: string, createLabel: string, fields: FieldDefinition[], actions: string[], relations: Definition['relations'] = []): Definition => ({code,name,createLabel,fields,actions:actions.map(key=>({key,label:actionLabels[key]})),relations});
const organizationMetadata = metadata('organizations','Организации','Создать организацию',[
    field('name','Наименование','string',true,true,200),field('description','Описание','textarea',true,false,2000),field('timezone','Часовой пояс','timezone',true,true),
    {...field('isActive','Статус','status'),trueLabel:'Активна',falseLabel:'Неактивна'},...dates(),
],['create','edit','activity'],[{key:'administrators',label:'Администраторы',source:'administrators'}]);
function accountMetadata(admin: boolean): Definition {
    const fields = [ {...field('login','Логин','string',true,true,100),hint:'Регистр букв имеет значение'},field('lastName','Фамилия','string',true,false,100),field('firstName','Имя','string',true,false,100),field('middleName','Отчество','string',true,false,100),field('fullName','ФИО','string'),field('roleName','Роль','string'),{...field('isActive','Статус','status'),trueLabel:'Активен',falseLabel:'Неактивен'},...dates() ];
    if (!admin) fields.push(field('roleId','Роль','reference',true,true));
    fields.push({...field('password','Новый пароль','password',true,true,1024),hint:'Не менее 4 символов. Рекомендуется длинный уникальный пароль.'},field('confirmation','Повторите пароль','password',true,true,1024));
    return metadata(admin?'administrators':'users',admin?'Администраторы':'Пользователи',admin?'Создать администратора':'Создать пользователя',fields,['create','edit','activity','password']);
}
const roleMetadata = metadata('roles','Роли и полномочия','Создать роль',[
    field('name','Наименование','string',true,true,100),field('description','Описание','textarea',true,false,2000),{...field('isSystem','Тип','flag'),trueLabel:'Встроенная',falseLabel:'Пользовательская'},field('permissionCount','Количество полномочий','number'),field('permissionNames','Полномочия','textlist'),...dates(),{...field('permissions','Полномочия','multiselect',true),keepInForm:true},
],['create','edit','delete']);

// Composition of application dictionary sources. No presentation schemas are declared here.
export type JsonEngineSourceRegistry = ReturnType<typeof createJsonEngineSourceRegistry>;
export const jsonEngineSources: JsonEngineSourceRegistry = createJsonEngineSourceRegistry([
    {
        key: 'organizations', name: 'Организации', scope: 'global', permission: 'enterprise.read', resource: organizationResource,
        events: ['enterprise.created', 'enterprise.updated', 'enterprise.activity.changed'], order: 'createdAt', entityReads: true,
        actions: [create('enterprise.create'), edit('enterprise.update'), activity(organizationActivity)], behavior: organizationBehavior, metadata: organizationMetadata,
        relations: [{ key: 'administrators', source: 'administrators', context: (parent, itemId) => ({ principal: parent.principal, organizationId: itemId }) }],
    },
    {
        key: 'administrators', name: 'Администраторы', scope: 'organization', permission: 'enterprise.admin.manage', resource: tenantResource('users'),
        events: ['enterprise.admin.changed'], order: 'login', entityReads: true, actions: accountActions(true), relations: [], behavior: accountBehavior(true), metadata: accountMetadata(true),
    },
    {
        key: 'users', name: 'Пользователи', scope: 'enterprise', permission: 'user.read', resource: tenantResource('users'),
        events: ['user.created', 'user.updated', 'user.activity.changed'], order: 'login', entityReads: true, actions: accountActions(false), relations: [], behavior: accountBehavior(false), metadata: accountMetadata(false),
    },
    {
        key: 'roles', name: 'Роли и полномочия', scope: 'enterprise', permission: 'role.read', resource: tenantResource('roles'),
        events: ['role.created', 'role.updated', 'role.deleted', 'auth.permissions.changed'], order: 'name', entityReads: true,
        actions: [create('role.create'), edit('role.update', 'role.permissions.manage'), { key: 'delete', method: 'DELETE', target: 'item', permissions: ['role.delete'] }], relations: [], behavior: roleBehavior, metadata: roleMetadata,
    },
    {
        key: 'permissions', name: 'Доступные полномочия', scope: 'enterprise', permission: 'role.read', resource: tenantResource('permissions'),
        events: ['role.created', 'role.updated', 'role.deleted', 'auth.permissions.changed'], entityReads: false, actions: [], relations: [], lookupOnly: true,
    },
]);
