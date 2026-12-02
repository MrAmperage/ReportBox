import { SettingOutline } from '@ant-design/icons-angular/icons';
import type { NavigationNode } from '../../navigation/navigation';
export const jsonEngineNavigation = [{ kind: 'section', id: 'json-engine', route: 'json-engine', title: 'Конструктор схем', icon: SettingOutline.name, order: 90, scope: 'global', permissions: ['jsonengine.manage'], loadComponent: () => import('./schema-designer.component').then(m => m.SchemaDesignerComponent) }] as const satisfies readonly NavigationNode[];
export const jsonEngineNavigationIcons = [SettingOutline];
