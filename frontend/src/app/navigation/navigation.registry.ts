import { BankOutline, TeamOutline, SafetyCertificateOutline, SettingOutline, AppstoreOutline, FolderOutline, GlobalOutline, TableOutline } from '@ant-design/icons-angular/icons';
import { jsonEngineNavigation } from '../modules/json-engine/json-engine.navigation';
import { validateNavigation, type NavigationNode } from './navigation';

// Fixed recovery entry points remain available even with no configured menu or schemas.
export const NAVIGATION: readonly NavigationNode[] = [
    ...jsonEngineNavigation,
    {kind:'section',id:'navigation-editor',route:'navigation-editor',title:'Конструктор меню',icon:AppstoreOutline.name,order:100,scope:'global',permissions:['navigation.manage'],loadComponent:()=>import('./navigation-editor.component').then(m=>m.NavigationEditorComponent)},
];
export const NAVIGATION_ICONS = [BankOutline,TeamOutline,SafetyCertificateOutline,SettingOutline,AppstoreOutline,FolderOutline,GlobalOutline,TableOutline];
validateNavigation(NAVIGATION);
