import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AUTH_MANAGED_REQUEST } from './authentication.context';
import { AuthenticationService } from './authentication.service';

function isLocalAPI(url: string): boolean {
    try {
        const parsed = new URL(url, document.baseURI);
        return parsed.origin === location.origin && parsed.pathname.startsWith('/api/');
    } catch { return false; }
}
export const CsrfInterceptor: HttpInterceptorFn = (request, next) => {
    if (isLocalAPI(request.url) && !['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) {
        request = request.clone({ setHeaders: { 'X-ReportBox-CSRF': '1' } });
    }
    return next(request);
};
export const AuthenticationInterceptor: HttpInterceptorFn = (request, next) => {
    if (!isLocalAPI(request.url) || request.context.get(AUTH_MANAGED_REQUEST)) return next(request);
    const auth = inject(AuthenticationService);
    const epoch = auth.Epoch;
    return next(request).pipe(catchError(error => {
        if (error instanceof HttpErrorResponse && error.status === 401) auth.Unauthorized(epoch);
        return throwError(() => error);
    }));
};
