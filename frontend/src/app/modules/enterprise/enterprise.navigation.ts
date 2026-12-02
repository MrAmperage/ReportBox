import { BankOutline } from '@ant-design/icons-angular/icons';
import type { NavigationNode } from '../../navigation/navigation';

export const enterpriseNavigation = [{
    kind: 'section', id: 'enterprises', route: 'enterprises', title: 'Организации',
    icon: BankOutline.name, order: 10, scope: 'global', permissions: ['enterprise.read'],
    loadComponent: () => import('../json-engine/json-engine.component').then(m => m.JsonEngineComponent),
    componentInputs: { legacySource: 'organizations' },
}] as const satisfies readonly NavigationNode[];
export const enterpriseNavigationIcons = [BankOutline];
