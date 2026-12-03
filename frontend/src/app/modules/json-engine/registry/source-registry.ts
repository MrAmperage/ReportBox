import type { DataStoreSource } from '../../../services/data-store/data-store';
import { effectiveEnterpriseId, isGlobal } from '../../../services/authentication/session-scope';
import type { JsonEngineSourceDefinition, JsonEngineSourceContext, JsonEngineRequest } from './source.types';

import { isEntityUUID } from '../../../shared/validation/uuid';
import { isPublicEventName } from '../../../services/events/event.types';

const keyPattern = /^[a-z][a-z0-9-]*$/;
export function permitted(context: JsonEngineSourceContext, permissions: readonly string[]): boolean {
    const p = context.principal;
    return !!p?.user.isActive && p.user.enterpriseId === p.role.enterpriseId && permissions.every(code => p.permissions.includes(code));
}
function accessOrganization(def: JsonEngineSourceDefinition, context: JsonEngineSourceContext): string | null | undefined {
    if (!permitted(context, [def.permission])) return undefined;
    const p = context.principal!;
    const system = isGlobal(p);
    let organizationId: string | null;
    switch (def.scope) {
        case 'global':
            if (!system || context.organizationId !== undefined) return undefined;
            organizationId = null;
            break;
        case 'organization':
            if (!system || !isEntityUUID(context.organizationId)) return undefined;
            organizationId = context.organizationId;
            break;
        case 'enterprise': {
            const eid = effectiveEnterpriseId(p);
            if (!isEntityUUID(eid) || (context.organizationId !== undefined && context.organizationId !== eid)) return undefined;
            organizationId = eid;
            break;
        }
        default: return undefined;
    }
    return organizationId;
}
function resourceURL(def: JsonEngineSourceDefinition, context: JsonEngineSourceContext): string | null {
    const organizationId = accessOrganization(def, context);
    if (organizationId === undefined) return null;
    const url = def.resource(organizationId);
    // Canonical API paths only, no query strings, fragments, dot segments or alternative origins.
    return /^\/api\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(url) ? url : null;
}

/** The registry owns URL resolution, event contracts and allowlisted REST operations.
 * It has no Angular dependencies at runtime and never owns live stores or subscriptions.
 */
export function createJsonEngineSourceRegistry(definitions: readonly JsonEngineSourceDefinition[]) {
    const byKey = new Map<string, JsonEngineSourceDefinition>();
    const validate = (def: JsonEngineSourceDefinition, alternate = false) => {
        if (!keyPattern.test(def.key) || !def.name.trim() || !def.permission || typeof def.resource !== 'function' || !def.events.length || !def.events.every(isPublicEventName) || new Set(def.events).size !== def.events.length || !['global', 'enterprise', 'organization'].includes(def.scope) || (alternate && (def.scope !== 'organization' || !!def.organization))) throw new Error(`Invalid dictionary source: ${def.key}`);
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
        if (def.schemaEvent !== undefined && (!/^[a-z][a-z0-9]*$/.test(def.key) || !isPublicEventName(def.schemaEvent) || def.schemaEvent !== `schema.${def.key}${alternate ? '.organization' : ''}.changed`)) throw new Error(`Invalid schema event: ${def.key}`);
        if (def.metadata && (!def.schemaEvent || def.lookupOnly || def.metadata.code !== def.key || def.metadata.name !== def.name || def.metadata.scope !== (alternate ? 'organization' : undefined) ||
            new Set(def.metadata.fields.map(f=>f.key)).size !== def.metadata.fields.length ||
            def.metadata.actions.some(a=>!def.actions.some(v=>v.key===a.key)) ||
            def.metadata.relations.some(r=>!def.relations.some(v=>v.key===r.key && v.source===r.source && v.scope===r.scope)))) throw new Error(`Invalid source metadata: ${def.key}`);
    };
    for (const def of definitions) {
        if (byKey.has(def.key)) throw new Error(`Invalid dictionary source: ${def.key}`);
        validate(def);
        if (def.organization) {
            if (def.scope !== 'enterprise' || def.lookupOnly || !def.metadata || def.organization.key !== def.key || def.organization.name !== def.name || def.organization.resource !== def.resource || !def.organization.metadata) throw new Error(`Invalid organization context: ${def.key}`);
            validate(def.organization, true);
        }
        byKey.set(def.key, def);
    }
    const get = (key: string, scope?: 'organization'): JsonEngineSourceDefinition | undefined => scope === 'organization' ? byKey.get(key)?.organization : byKey.get(key);
    const contexts = (key: string): JsonEngineSourceDefinition[] => {
        const def = get(key);
        return def ? [def, ...(def.organization ? [def.organization] : [])] : [];
    };
    const allContexts = () => [...byKey.keys()].flatMap(contexts);
    for (const def of allContexts()) for (const relation of def.relations) {
        const target = get(relation.source, relation.scope);
        if (!target || target.lookupOnly || (relation.scope !== target.metadata?.scope)) throw new Error(`Unknown related dictionary source: ${relation.source}`);
    }
    const resolve = (key: string, context: JsonEngineSourceContext): JsonEngineSourceDefinition | undefined => {
        const system = !!context.principal && isGlobal(context.principal);
        const def = get(key);
        const candidate = system && def?.organization ? def.organization : def;
        return candidate && accessOrganization(candidate, context) !== undefined ? candidate : undefined;
    };
    const source = (key: string, context: JsonEngineSourceContext, itemId?: string): DataStoreSource | null => {
        const def = resolve(key, context);
        if (!def) return null;
        const url = resourceURL(def, context);
        if (!url || (itemId !== undefined && (!def.entityReads || !isEntityUUID(itemId)))) return null;
        const scope = def.scope === 'organization' ? { enterpriseId: context.organizationId } : {};
        return itemId === undefined
            ? { url, events: def.events, ...scope, ...(def.entityReads ? { entityReads: true } : {}), ...(def.order ? { order: def.order } : {}) }
            : { url: `${url}/${encodeURIComponent(itemId)}`, events: def.events, ...scope, single: true, eventId: itemId };
    };
    return {
        get,
        resolve,
        contexts,
        metadata: (key: string, scope?: 'organization') => get(key, scope)?.metadata,
        list: () => [...byKey.values()].filter(def => !def.lookupOnly),
        source,
        schemaEvents: (): DataStoreSource['events'] => [...new Set(allContexts().flatMap(def => def.schemaEvent ? [def.schemaEvent] : []))],
        relation(key: string, relationKey: string, context: JsonEngineSourceContext, itemId: string): { key: string; context: JsonEngineSourceContext } | null {
            if (!isEntityUUID(itemId) || !source(key, context)) return null;
            const relation = resolve(key, context)?.relations.find(r => r.key === relationKey);
            if (!relation) return null;
            const relatedContext = relation.context(context, itemId);
            const target = resolve(relation.source, relatedContext);
            return target && target.metadata?.scope === relation.scope && !!source(relation.source, relatedContext) ? { key: relation.source, context: relatedContext } : null;
        },
        request(key: string, context: JsonEngineSourceContext, actionKey: string, itemId: string | undefined, body: unknown): JsonEngineRequest | null {
            const def = resolve(key, context), action = def?.actions.find(a => a.key === actionKey);
            if (!def || !action || def.lookupOnly) return null;
            const url = resourceURL(def, context);
            if (!url || (action.target === 'item' ? !isEntityUUID(itemId) : itemId !== undefined)) return null;
            const required = typeof action.permissions === 'function' ? action.permissions(body) : action.permissions;
            if (!required || !permitted(context, required)) return null;
            const target = action.target === 'item' ? `${url}/${encodeURIComponent(itemId!)}` : url;
            return { method: action.method, url: action.suffix ? `${target}/${action.suffix}` : target, body };
        },
    };
}

export type JsonEngineSourceRegistry = ReturnType<typeof createJsonEngineSourceRegistry>;
