import { Routes } from '@angular/router';
import { AuthenticationGuard, GuestGuard } from './services/authentication/authentication.guard';
export const routes: Routes = [
    { path: 'login', canActivate: [GuestGuard], loadComponent: () => import('./pages/login/login.component').then(m => m.LoginComponent) },
    { path: '', pathMatch: 'full', canActivate: [AuthenticationGuard], loadComponent: () => import('./pages/shell/shell.component').then(m => m.ShellComponent) },
    { path: '**', redirectTo: '' },
];
