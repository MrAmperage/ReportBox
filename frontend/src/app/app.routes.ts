import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { AuthenticationGuard, GuestGuard } from './services/authentication/authentication.guard';
import { AuthenticationService } from './services/authentication/authentication.service';
import { firstSection, visibleNavigation } from './navigation/navigation';
import { NAVIGATION } from './navigation/navigation.registry';

const WorkspaceHomeGuard: CanActivateFn = async () => {
    const auth = inject(AuthenticationService);
    const router = inject(Router);
    await auth.Initialize();
    if (!auth.IsAuthenticated()) return router.createUrlTree(['/login']);
    const first = firstSection(visibleNavigation(NAVIGATION, auth.Principal()));
    return first ? router.createUrlTree(['/workspace', first.route]) : true;
};
const loadShell = () => import('./pages/shell/shell.component').then(m => m.ShellComponent);
export const routes: Routes = [
    { path: 'login', canActivate: [GuestGuard], loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent) },
    { path: '', pathMatch: 'full', canActivate: [WorkspaceHomeGuard], loadComponent: loadShell },
    // The workspace itself projects allowed sections and refuses all other IDs,
    // including direct links. No feature component is loaded for a denied section.
    { path: 'workspace/:section', canActivate: [AuthenticationGuard], loadComponent: loadShell },
    { path: '**', redirectTo: '' },
];
