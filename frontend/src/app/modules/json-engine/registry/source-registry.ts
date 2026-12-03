import type { DataStoreSource } from '../../../services/data-store/data-store';
import type { JsonEngineSourceDefinition, JsonEngineSourceContext, JsonEngineRequest } from './source.types';

const keyPattern = /^[a-z][a-z0-9-]*$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = (id: string | null | undefined): id is string => !!id && uuidPattern.test(id) && id !== '00000000-0000-0000-0000-000000000000';
export function permitted(context: JsonEngineSourceContext, permissions: readonly string[]): boolean {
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
        if (def.schemaEvent && def.schemaEvent !== `schema.${def.key}.changed`) throw new Error(`Invalid schema event: ${def.key}`);
        if (def.metadata && (!def.schemaEvent || def.lookupOnly || def.metadata.code !== def.key || def.metadata.name !== def.name ||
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
        schemaEvents: (): DataStoreSource['events'] => [...new Set([...byKey.values()].flatMap(def => def.schemaEvent ? [def.schemaEvent] : []))],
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

export type JsonEngineSourceRegistry = ReturnType<typeof createJsonEngineSourceRegistry>;
