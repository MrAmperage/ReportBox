import type { Type } from '@angular/core';
import type { NavigationNode, NavigationScope } from './navigation';

export type NavigationItemType = 'group' | 'schema' | 'component';
export interface NavigationItem {
    id: string; parentId: string | null; type: NavigationItemType; title: string; icon: string;
    order: number; scope: NavigationScope; permissions: string[];
    route?: string; schemaId?: string; componentKey?: string;
}
export interface ComponentDefinition {
    readonly key: string; readonly name: string; readonly scope: NavigationScope;
    readonly permissions: readonly string[];
    readonly loadComponent: () => Promise<Type<unknown>>;
}
export const menuIcons = ['bank','team','safety-certificate','setting','appstore','folder','global','table'] as const;
export const reservedRoutes = ['schema-designer','navigation-editor'] as const;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const slug = /^[a-z][a-z0-9-]{0,79}$/;
const validId = (id: string | undefined | null): id is string => !!id && uuid.test(id) && id !== '00000000-0000-0000-0000-000000000000';
export function createComponentRegistry(defs: readonly ComponentDefinition[]) {
    const entries = new Map<string, ComponentDefinition>();
    for (const d of defs) {
        if (!slug.test(d.key) || entries.has(d.key) || !d.name.trim() || !d.permissions.length || d.permissions.some(p => !p.trim()) || !['global','enterprise'].includes(d.scope) || typeof d.loadComponent !== 'function') throw new Error(`Invalid component registration: ${d.key}`);
        entries.set(d.key,d);
    }
    return {get:(key: string) => entries.get(key), list:()=>[...entries.values()]};
}
export type ComponentRegistry = ReturnType<typeof createComponentRegistry>;

/** Convert a server-filtered configuration to trusted lazy loaders. Never import a path from JSON. */
export function projectMenu(items: readonly NavigationItem[], registry: ComponentRegistry, loadSchema: () => Promise<Type<unknown>>): NavigationNode[] {
    const children = new Map<string | null, NavigationItem[]>(), ids = new Set<string>(), routes = new Set<string>(reservedRoutes);
    for (const item of items) {
        if (!validId(item.id) || ids.has(item.id) || !item.title.trim() || !Number.isInteger(item.order) || !menuIcons.includes(item.icon as typeof menuIcons[number]) || !['global','enterprise'].includes(item.scope) || !Array.isArray(item.permissions)) continue;
        ids.add(item.id); const siblings = children.get(item.parentId) ?? []; siblings.push(item); children.set(item.parentId,siblings);
    }
    function walk(parent: string | null, scope: NavigationScope | null, depth: number, ancestors: ReadonlySet<string>): NavigationNode[] {
        if (depth >= 8) return [];
        const nodes: NavigationNode[] = [];
        for (const item of children.get(parent) ?? []) {
            if (ancestors.has(item.id) || (scope && item.scope !== scope)) continue;
            const base = {id:`menu-${item.id}`, title:item.title,icon:item.icon,order:item.order,scope:item.scope,permissions:item.permissions};
            if (item.type === 'group') {
                const descendants = walk(item.id,item.scope,depth+1,new Set([...ancestors,item.id]));
                if (descendants.length) nodes.push({...base,kind:'group',children:descendants});
                continue;
            }
            const route = item.route;
            if (!route || !slug.test(route) || routes.has(route) || !item.permissions.length) continue;
            if (item.type === 'schema' && validId(item.schemaId) && !item.componentKey) {
                nodes.push({...base,kind:'section',route,loadComponent:loadSchema,componentInputs:{schemaId:item.schemaId}}); routes.add(route);
            } else if (item.type === 'component' && !item.schemaId) {
                const component = registry.get(item.componentKey ?? '');
                if (!component || component.scope !== item.scope || !component.permissions.every(p => item.permissions.includes(p))) continue;
                nodes.push({...base,kind:'section',route,loadComponent:component.loadComponent}); routes.add(route);
            }
        }
        return nodes;
    }
    return walk(null,null,0,new Set());
}

export interface SchemaMenuTarget { id: string; scope: NavigationScope; permission: string }
export interface MenuPermission { id: string; name: string; global: boolean }
/** Validate the entire configuration, including parent cycles and registered component requirements. */
export function validMenu(items: readonly NavigationItem[], registry: ComponentRegistry, schemas: readonly SchemaMenuTarget[], permissions: readonly MenuPermission[]): boolean {
    if (items.length > 256) return false;
    const byId = new Map<string,NavigationItem>(), routes = new Set<string>(reservedRoutes), grants = new Map(permissions.map(p=>[p.id,p.global]));
    const targets = new Map(schemas.map(s=>[s.id,s]));
    for (const i of items) {
        if (!validId(i.id) || byId.has(i.id) || !i.title.trim() || i.title!==i.title.trim() || Array.from(i.title).length>200 || i.title.includes('\0') || !menuIcons.includes(i.icon as typeof menuIcons[number]) || !['global','enterprise'].includes(i.scope) || !Number.isInteger(i.order) || i.order<0 || i.order>100000 || !Array.isArray(i.permissions) || i.permissions.length>64 || new Set(i.permissions).size!==i.permissions.length || i.permissions.some(p=>grants.get(p)!==(i.scope==='global'))) return false;
        byId.set(i.id,i);
        if (i.type==='group') { if (i.route || i.schemaId || i.componentKey) return false; continue; }
        if (!i.route || !slug.test(i.route) || routes.has(i.route) || !i.permissions.length) return false;
        routes.add(i.route);
        if (i.type==='schema') {
            const s=targets.get(i.schemaId??''); if (!s || s.scope!==i.scope || !i.permissions.includes(s.permission) || i.componentKey) return false;
        } else if (i.type==='component') {
            const c=registry.get(i.componentKey??''); if (!c || c.scope!==i.scope || !c.permissions.every(p=>i.permissions.includes(p)) || i.schemaId) return false;
        } else return false;
    }
    for (const i of items) {
        const seen=new Set([i.id]); let parent=i.parentId, depth=1;
        while(parent!==null){const p=byId.get(parent);if(!p||seen.has(parent)||p.type!=='group'||p.scope!==i.scope||depth++>=8)return false;seen.add(parent);parent=p.parentId;}
    }
    return true;
}
