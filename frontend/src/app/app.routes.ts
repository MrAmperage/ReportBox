import type { Routes } from '@angular/router';
import { UnsavedChangesGuard } from './services/drafts/unsaved-changes.guard';
import { AuthenticationGuard, GuestGuard } from './services/authentication/authentication.guard';

// The session workspace obtains its allowed navigation via DataStore. Do not select a static
// route before the menu is loaded, and do not load a feature for an inaccessible direct link.
const loadShell = () => import('./pages/shell/shell.component').then(m => m.ShellComponent);
export const routes: Routes = [
    {path:'login',canActivate:[GuestGuard],loadComponent:()=>import('./pages/login/login.component').then(m=>m.LoginComponent)},
    {path:'',pathMatch:'full',canActivate:[AuthenticationGuard],canDeactivate:[UnsavedChangesGuard],loadComponent:loadShell},
    {path:'workspace/:section',canActivate:[AuthenticationGuard],canDeactivate:[UnsavedChangesGuard],loadComponent:loadShell},
    {path:'**',redirectTo:''},
];
