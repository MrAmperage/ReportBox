import type { Type } from '@angular/core';
import type { AuthenticationPrincipal } from '../services/authentication/authentication.types';
import { effectiveEnterpriseId, isGlobal } from '../services/authentication/session-scope';

export type NavigationScope = 'global' | 'enterprise';
interface NavigationBase {
    readonly id: string;
    readonly title: string;
    readonly icon: string;
    readonly order: number;
    readonly scope: NavigationScope;
    /** All listed permissions are required. */
    readonly permissions: readonly string[];
}
export interface NavigationSection extends NavigationBase {
    readonly kind: 'section';
    /** URL segment under /workspace. */
    readonly route: string;
    /** Feature component loaded inside the current session workspace. */
    readonly loadComponent?: () => Promise<Type<unknown>>;
    /** Trusted inputs for the selected component; never read directly from URL query parameters. */
    readonly componentInputs?: Readonly<Record<string, unknown>>;
}
export interface NavigationGroup extends NavigationBase {
    readonly kind: 'group';
    readonly children: readonly NavigationNode[];
}
export type NavigationNode = NavigationSection | NavigationGroup;

/** Configuration mistakes must fail visibly rather than expose ambiguous links. */
export function validateNavigation(nodes: readonly NavigationNode[]): void {
    const ids = new Set<string>();
    const routes = new Set<string>();
    const slug = /^[a-z][a-z0-9-]*$/;
    function visit(items: readonly NavigationNode[]): void {
        for (const item of items) {
            if (!slug.test(item.id) || ids.has(item.id) || !item.title.trim() || !item.icon.trim() || !Number.isFinite(item.order)) {
                throw new Error(`Invalid navigation item: ${item.id}`);
            }
            ids.add(item.id);
            if (item.kind === 'group') {
                visit(item.children);
            } else {
                if (!slug.test(item.route) || routes.has(item.route) || !item.permissions.length || item.permissions.some(code => !code.trim())) {
                    throw new Error(`Invalid navigation section: ${item.id}`);
                }
                routes.add(item.route);
            }
        }
    }
    visit(nodes);
}

/** Pure access projection. A parent can restrict children, never grant access. */
export function visibleNavigation(nodes: readonly NavigationNode[], principal: AuthenticationPrincipal | null): NavigationNode[] {
    if (!principal?.user.isActive || principal.user.enterpriseId !== principal.role.enterpriseId) return [];
    const scope: NavigationScope | null = isGlobal(principal) ? 'global' : effectiveEnterpriseId(principal) !== null ? 'enterprise' : null;
    if (!scope) return [];
    const granted = new Set(principal.permissions);
    function filter(items: readonly NavigationNode[]): NavigationNode[] {
        const result: NavigationNode[] = [];
        for (const item of items) {
            if (item.scope !== scope || !item.permissions.every(code => granted.has(code))) continue;
            if (item.kind === 'group') {
                const children = filter(item.children);
                if (children.length) result.push({ ...item, children });
            } else if (item.permissions.length) result.push(item);
        }
        return result.sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }
    return filter(nodes);
}

export function firstSection(nodes: readonly NavigationNode[]): NavigationSection | undefined {
    for (const node of nodes) {
        if (node.kind === 'section') return node;
        const child = firstSection(node.children);
        if (child) return child;
    }
    return undefined;
}

export function findSection(nodes: readonly NavigationNode[], route: string): NavigationSection | undefined {
    for (const node of nodes) {
        if (node.kind === 'section') {
            if (node.route === route) return node;
        } else {
            const child = findSection(node.children, route);
            if (child) return child;
        }
    }
    return undefined;
}

/** In the compact sidebar, show each accessible leaf as one icon. */
export function flattenSections(nodes: readonly NavigationNode[]): NavigationSection[] {
    return nodes.flatMap(node => node.kind === 'section' ? [node] : flattenSections(node.children));
}
