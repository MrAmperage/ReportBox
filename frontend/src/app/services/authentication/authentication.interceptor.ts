import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, defer, takeUntil, throwError } from 'rxjs';
import { AUTH_MANAGED_REQUEST } from './authentication.context';
import { AuthenticationService } from './authentication.service';
import { contextKey } from './session-scope';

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
    const publicStatus = request.method === 'GET' && new URL(request.url, document.baseURI).pathname === '/api/status';
    return defer(() => {
        if (epoch !== auth.Epoch || (!publicStatus && !auth.IsAuthenticated())) {
            return throwError(() => new HttpErrorResponse({ status: 401, statusText: 'No active authentication scope' }));
        }
        const principal = auth.Principal();
        const scoped = principal ? request.clone({setHeaders: {'X-ReportBox-Context': contextKey(principal)}}) : request;
        return next(scoped).pipe(
            takeUntil(auth.SessionInvalidated$),
            catchError(error => {
                if (error instanceof HttpErrorResponse && error.status === 401) auth.Unauthorized(epoch);
                else if (error instanceof HttpErrorResponse && error.status === 409 && principal?.role.kind === 'system' && epoch === auth.Epoch) void auth.Refresh();
                return throwError(() => error);
            }),
        );
    });
};
