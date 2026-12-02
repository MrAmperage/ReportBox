import { TeamOutline, SafetyCertificateOutline } from '@ant-design/icons-angular/icons';
import type { NavigationNode } from '../../navigation/navigation';

export const authenticationNavigation = [
    { kind: 'section', id: 'users', route: 'users', title: 'Пользователи', icon: TeamOutline.name,
        order: 20, scope: 'enterprise', permissions: ['user.read'], loadComponent: () => import('../json-engine/json-engine.component').then(m => m.JsonEngineComponent), componentInputs: { legacySource: 'users' } },
    { kind: 'section', id: 'roles', route: 'roles', title: 'Роли и полномочия', icon: SafetyCertificateOutline.name,
        order: 30, scope: 'enterprise', permissions: ['role.read'], loadComponent: () => import('../json-engine/json-engine.component').then(m => m.JsonEngineComponent), componentInputs: { legacySource: 'roles' } },
] as const satisfies readonly NavigationNode[];
export const authenticationNavigationIcons = [TeamOutline, SafetyCertificateOutline];
