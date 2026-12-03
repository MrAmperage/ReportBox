import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthenticationService } from './authentication.service';

export const AuthenticationGuard: CanActivateFn = async () => {
    const auth = inject(AuthenticationService);
    const router = inject(Router);
    await auth.Initialize();
    return auth.IsAuthenticated() || router.createUrlTree(['/login']);
};
export const GuestGuard: CanActivateFn = async () => {
    const auth = inject(AuthenticationService);
    const router = inject(Router);
    await auth.Initialize();
    return !auth.IsAuthenticated() || router.createUrlTree(['/']);
};
