import { TeamOutline, SafetyCertificateOutline } from '@ant-design/icons-angular/icons';
import type { NavigationNode } from '../../navigation/navigation';

export const authenticationNavigation = [
    { kind: 'section', id: 'users', route: 'users', title: 'Пользователи', icon: TeamOutline.name,
        order: 20, scope: 'enterprise', permissions: ['user.read'], loadComponent: () => import('../management/accounts-page.component').then(m => m.AccountsPageComponent) },
    { kind: 'section', id: 'roles', route: 'roles', title: 'Роли и полномочия', icon: SafetyCertificateOutline.name,
        order: 30, scope: 'enterprise', permissions: ['role.read'], loadComponent: () => import('../management/roles-page.component').then(m => m.RolesPageComponent) },
] as const satisfies readonly NavigationNode[];
export const authenticationNavigationIcons = [TeamOutline, SafetyCertificateOutline];
