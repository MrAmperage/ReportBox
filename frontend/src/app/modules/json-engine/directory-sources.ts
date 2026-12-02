import type { AuthenticationPrincipal } from '../../services/authentication/authentication.types';
import type { DataStoreSource } from '../../services/data-store/data-store';
import type { Definition } from './schema';

/** A registration is only a description and a factory. It never acquires a DataStore. */
export interface DirectorySourceContext {
    readonly principal: AuthenticationPrincipal | null;
    /** Only for a related System directory, derived from the selected parent entity. */
    readonly organizationId?: string;
}
export interface DirectoryAction {
    readonly key: string;
    readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    readonly target: 'collection' | 'item';
    readonly suffix?: string;
    readonly permissions: readonly string[] | ((body: unknown) => readonly string[] | null);
}
export interface DirectoryRelation {
    readonly key: string;
    readonly source: string;
    readonly context: (parent: DirectorySourceContext, itemId: string) => DirectorySourceContext;
}
export interface DirectorySourceDefinition {
    readonly key: string;
    readonly name: string;
    readonly scope: 'global' | 'enterprise' | 'organization';
    readonly permission: string;
    /** Trusted code resolves the canonical same-origin collection URL, not the JSON schema. */
    readonly resource: (organizationId: string | null) => string;
    readonly events: DataStoreSource['events'];
    readonly order?: DataStoreSource['order'];
    readonly entityReads: boolean;
    readonly actions: readonly DirectoryAction[];
    readonly relations: readonly DirectoryRelation[];
    /** A supporting lookup is not a directory offered by the constructor. */
    readonly lookupOnly?: boolean;
}
export interface DirectoryRequest {
    readonly method: DirectoryAction['method'];
    readonly url: string;
    readonly body: unknown;
}
const keyPattern = /^[a-z][a-z0-9-]*$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = (id: string | null | undefined): id is string => !!id && uuidPattern.test(id) && id !== '00000000-0000-0000-0000-000000000000';
function permitted(context: DirectorySourceContext, permissions: readonly string[]): boolean {
    const p = context.principal;
    return !!p?.user.isActive && p.user.enterpriseId === p.role.enterpriseId && permissions.every(code => p.permissions.includes(code));
}
function resourceURL(def: DirectorySourceDefinition, context: DirectorySourceContext): string | null {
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
export function createDirectorySourceRegistry(definitions: readonly DirectorySourceDefinition[]) {
    const byKey = new Map<string, DirectorySourceDefinition>();
    for (const def of definitions) {
        if (!keyPattern.test(def.key) || byKey.has(def.key) || !def.name.trim() || !def.permission || typeof def.resource !== 'function' || !def.events.length || new Set(def.events).size !== def.events.length) throw new Error(`Invalid directory source: ${def.key}`);
        const actions = new Set<string>();
        for (const action of def.actions) {
            if (!keyPattern.test(action.key) || actions.has(action.key) || (action.suffix !== undefined && !keyPattern.test(action.suffix))) throw new Error(`Invalid directory action: ${def.key}/${action.key}`);
            actions.add(action.key);
        }
        const relations = new Set<string>();
        for (const relation of def.relations) {
            if (!keyPattern.test(relation.key) || relations.has(relation.key)) throw new Error(`Invalid directory relation: ${def.key}/${relation.key}`);
            relations.add(relation.key);
        }
        byKey.set(def.key, def);
    }
    for (const def of byKey.values()) for (const relation of def.relations) {
        const target = byKey.get(relation.source);
        if (!target || target.lookupOnly) throw new Error(`Unknown related directory source: ${relation.source}`);
    }
    const get = (key: string) => byKey.get(key);
    const source = (key: string, context: DirectorySourceContext, itemId?: string): DataStoreSource | null => {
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
        list: () => [...byKey.values()].filter(def => !def.lookupOnly),
        source,
        /** During the compatible transition the server supplies trusted field metadata.
         * Never accept a schema record for a different source or unknown action/relation. */
        matchesDefinition(key: string, metadata: Definition): boolean {
            const def = get(key);
            return !!def && !def.lookupOnly && metadata?.code === key && Array.isArray(metadata.actions) && Array.isArray(metadata.relations) &&
                metadata.actions.every(a => def.actions.some(v => v.key === a.key)) &&
                metadata.relations.every(r => def.relations.some(v => v.key === r.key));
        },
        relation(key: string, relationKey: string, context: DirectorySourceContext, itemId: string): { key: string; context: DirectorySourceContext } | null {
            if (!validId(itemId) || !source(key, context)) return null;
            const relation = get(key)?.relations.find(r => r.key === relationKey);
            if (!relation) return null;
            const relatedContext = relation.context(context, itemId);
            return source(relation.source, relatedContext) ? { key: relation.source, context: relatedContext } : null;
        },
        request(key: string, context: DirectorySourceContext, actionKey: string, itemId: string | undefined, body: unknown): DirectoryRequest | null {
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
const create = (permission: string): DirectoryAction => ({ key: 'create', method: 'POST', target: 'collection', permissions: [permission] });
const edit = (...permissions: string[]): DirectoryAction => ({ key: 'edit', method: 'PUT', target: 'item', permissions });
const activity = (permissions: DirectoryAction['permissions']): DirectoryAction => ({ key: 'activity', method: 'PATCH', target: 'item', suffix: 'activity', permissions });
const password = (permission: string): DirectoryAction => ({ key: 'password', method: 'POST', target: 'item', suffix: 'password', permissions: [permission] });
const accountActions = (admin: boolean): DirectoryAction[] => {
    const permission = (tenantPermission: string) => admin ? 'enterprise.admin.manage' : tenantPermission;
    return [create(permission('user.create')), edit(permission('user.update')), activity([permission('user.deactivate')]), password(permission('user.password.reset'))];
};
const organizationActivity: DirectoryAction['permissions'] = body => {
    if (typeof body !== 'object' || body === null || !('isActive' in body) || typeof body.isActive !== 'boolean') return null;
    return [body.isActive ? 'enterprise.activate' : 'enterprise.deactivate'];
};

// Composition of application directory sources. No presentation schemas are declared here.
export const directorySources = createDirectorySourceRegistry([
    {
        key: 'organizations', name: 'Организации', scope: 'global', permission: 'enterprise.read', resource: organizationResource,
        events: ['enterprise.created', 'enterprise.updated', 'enterprise.activity.changed'], order: 'createdAt', entityReads: true,
        actions: [create('enterprise.create'), edit('enterprise.update'), activity(organizationActivity)],
        relations: [{ key: 'administrators', source: 'administrators', context: (parent, itemId) => ({ principal: parent.principal, organizationId: itemId }) }],
    },
    {
        key: 'administrators', name: 'Администраторы', scope: 'organization', permission: 'enterprise.admin.manage', resource: tenantResource('users'),
        events: ['enterprise.admin.changed'], order: 'login', entityReads: true, actions: accountActions(true), relations: [],
    },
    {
        key: 'users', name: 'Пользователи', scope: 'enterprise', permission: 'user.read', resource: tenantResource('users'),
        events: ['user.created', 'user.updated', 'user.activity.changed'], order: 'login', entityReads: true, actions: accountActions(false), relations: [],
    },
    {
        key: 'roles', name: 'Роли и полномочия', scope: 'enterprise', permission: 'role.read', resource: tenantResource('roles'),
        events: ['role.created', 'role.updated', 'role.deleted', 'auth.permissions.changed'], order: 'name', entityReads: true,
        actions: [create('role.create'), edit('role.update', 'role.permissions.manage'), { key: 'delete', method: 'DELETE', target: 'item', permissions: ['role.delete'] }], relations: [],
    },
    {
        key: 'permissions', name: 'Доступные полномочия', scope: 'enterprise', permission: 'role.read', resource: tenantResource('permissions'),
        events: ['role.created', 'role.updated', 'role.deleted', 'auth.permissions.changed'], entityReads: false, actions: [], relations: [], lookupOnly: true,
    },
]);
