import { SettingOutline } from '@ant-design/icons-angular/icons';
import type { NavigationNode } from '../../navigation/navigation';
export const jsonEngineNavigation = [{ kind: 'section', id: 'schema-designer', route: 'schema-designer', title: 'Конструктор схем', icon: SettingOutline.name, order: 90, scope: 'global', permissions: ['schema.manage'], loadComponent: () => import('./schema-designer.component').then(m => m.SchemaDesignerComponent) }] as const satisfies readonly NavigationNode[];
export const jsonEngineNavigationIcons = [SettingOutline];
