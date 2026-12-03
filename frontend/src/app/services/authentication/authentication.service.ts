import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Subject, firstValueFrom, timeout } from 'rxjs';
import { EventService } from '../events/event.service';
import { AUTH_MANAGED_REQUEST } from './authentication.context';
import { canRefreshSessionAutomatically, contextKey, isSystemAccount, sameAccessScope } from './session-scope';
import type { SessionWarning } from '../user-messages/api-error-message';
import { AuthenticationPrincipal, AuthenticationState, LoginRequest } from './authentication.types';

@Injectable({ providedIn: 'root' })
export class AuthenticationService {
    private readonly http = inject(HttpClient);
    private readonly router = inject(Router);
    private readonly events = inject(EventService);
    private readonly destroy = inject(DestroyRef);
    private readonly current = signal<AuthenticationPrincipal | null>(null);
    private readonly status = signal<AuthenticationState>('initializing');
    private readonly warning = signal<SessionWarning>(null);
    private queue: Promise<unknown> = Promise.resolve();
    private initializing?: Promise<void>;
    private refreshing?: Promise<void>;
    private refreshRequired = false;
    private readonly generation = signal(0);
    private readonly invalidated = new Subject<void>();
    private disposed = false;
    private readonly channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('reportbox.authentication');
    private readonly storageKey = 'reportbox.authentication.changed';
    readonly Principal = this.current.asReadonly();
    readonly State = this.status.asReadonly();
    readonly Warning = this.warning.asReadonly();
    readonly IsAuthenticated = computed(() => this.status() === 'authenticated');
    readonly SessionInvalidated$ = this.invalidated.asObservable();
    readonly ActiveScope = computed<readonly number[]>(() => this.IsAuthenticated() ? [this.generation()] : []);
    get Epoch(): number { return this.generation(); }

    constructor() {
        this.events.Ready$.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => void this.Refresh());
        this.events.ConnectionState$.pipe(takeUntilDestroyed(this.destroy)).subscribe(state => {
            if (state === 'unauthorized' || (state === 'reconnecting' && this.current()?.role.kind === 'system')) void this.Refresh();
        });
        const external = () => {
            if (this.disposed) return;
            this.invalidate('initializing');
            // Do not reuse an in-flight /me request from before the cookie change.
            void this.enqueue(() => this.readSession(true));
        };
        const storage = (event: StorageEvent) => { if (event.key === this.storageKey) external(); };
        const automaticRefresh = (trigger: 'focus' | 'online') => {
            const epoch = this.Epoch;
            const allowed = () => !this.disposed && epoch === this.Epoch && canRefreshSessionAutomatically(this.status(), this.warning(), trigger);
            if (allowed()) void this.refreshWhen(allowed);
        };
        const visible = () => { if (document.visibilityState === 'visible') automaticRefresh('focus'); };
        const online = () => automaticRefresh('online');
        if (this.channel) this.channel.onmessage = external;
        else window.addEventListener('storage', storage);
        window.addEventListener('focus', visible);
        window.addEventListener('online', online);
        document.addEventListener('visibilitychange', visible);
        this.destroy.onDestroy(() => {
            this.disposed = true;
            this.invalidate('anonymous');
            this.invalidated.complete();
            this.channel?.close();
            window.removeEventListener('storage', storage);
            window.removeEventListener('focus', visible);
            window.removeEventListener('online', online);
            document.removeEventListener('visibilitychange', visible);
        });
    }

    private context(): HttpContext { return new HttpContext().set(AUTH_MANAGED_REQUEST, true); }
    private enqueue<T>(action: () => Promise<T>): Promise<T> {
        const result = this.queue.then(action);
        this.queue = result.catch(() => undefined);
        return result;
    }
    private invalidate(state: AuthenticationState, warning: SessionWarning = null): void {
        this.generation.update(value => value + 1);
        this.current.set(null);
        this.warning.set(state === 'unavailable' ? warning : null);
        this.status.set(state);
        this.invalidated.next();
        this.events.ResetSession();
    }
    private announce(): void {
        if (this.disposed) return;
        if (this.channel) this.channel.postMessage('changed');
        else {
            // Only a change notification, never credentials or session identifiers.
            try { localStorage.setItem(this.storageKey, `${Date.now()}-${Math.random()}`); } catch { /* storage unavailable */ }
        }
    }
    private apply(principal: AuthenticationPrincipal): void {
        const previous = this.current();
        if (!sameAccessScope(previous, principal)) {
            this.invalidate('initializing');
        }
        this.current.set(principal);
        this.warning.set(null);
        this.status.set('authenticated');
        this.events.Connect(contextKey(principal));
    }
    private async readSession(redirect: boolean): Promise<void> {
        const epoch = this.generation();
        try {
            const principal = await firstValueFrom(this.http.get<AuthenticationPrincipal>('/api/auth/me', { context: this.context() }).pipe(timeout(10000)));
            if (this.disposed || epoch !== this.generation()) return;
            const previous = this.current();
            this.apply(principal);
            if (redirect && (!sameAccessScope(previous, principal) || this.router.url === '/login')) {
                // The keyed Shell workspace also recreates on same-URL navigation.
                void this.router.navigateByUrl('/', { replaceUrl: true });
            }
        } catch (error) {
            if (this.disposed || epoch !== this.generation()) return;
            const unauthorized = error instanceof HttpErrorResponse && error.status === 401;
            this.invalidate(unauthorized ? 'anonymous' : 'unavailable', unauthorized ? null : 'session_check_failed');
            if (redirect) void this.router.navigateByUrl('/login', { replaceUrl: true });
        }
    }
    Initialize(): Promise<void> {
        if (!this.initializing) this.initializing = this.enqueue(() => this.readSession(false));
        return this.initializing;
    }
    private refreshWhen(allowed?: () => boolean): Promise<void> {
        // Explicit revalidation may join an already queued automatic refresh.
        if (!allowed) this.refreshRequired = true;
        if (!this.refreshing) {
            this.refreshing = this.enqueue(async () => {
                // Recheck after queued login/logout/context changes, not only at event delivery.
                if (!this.disposed && (this.refreshRequired || allowed?.())) await this.readSession(true);
            }).finally(() => { this.refreshing = undefined; this.refreshRequired = false; });
        }
        return this.refreshing;
    }
    Refresh(): Promise<void> { return this.refreshWhen(); }
    Login(request: LoginRequest): Promise<void> {
        return this.enqueue(async () => {
            this.invalidate('initializing');
            const epoch = this.generation();
            try {
                const principal = await firstValueFrom(this.http.post<AuthenticationPrincipal>('/api/auth/login', request, { context: this.context() }).pipe(timeout(15000)));
                this.announce();
                if (epoch === this.generation() && !this.disposed) this.apply(principal);
            } catch (error) {
                if (epoch === this.generation() && !this.disposed) this.invalidate('anonymous');
                throw error;
            }
        });
    }
    Logout(): Promise<void> {
        const requestedEpoch = this.Epoch;
        return this.enqueue(async () => {
            if (this.disposed || requestedEpoch !== this.Epoch || !this.IsAuthenticated()) {
                throw new Error('Authentication scope changed');
            }
            this.invalidate('initializing');
            const epoch = this.Epoch;
            try {
                await firstValueFrom(this.http.post<void>('/api/auth/logout', {}, { context: this.context() }).pipe(timeout(10000)));
                this.announce();
                if (epoch === this.Epoch && !this.disposed) {
                    this.invalidate('anonymous');
                    void this.router.navigateByUrl('/login', { replaceUrl: true });
                }
            } catch (error) {
                // Failed logout is not a confirmed server-side revocation.
                if (epoch === this.Epoch && !this.disposed) {
                    this.invalidate('unavailable', 'logout_unconfirmed');
                    void this.router.navigateByUrl('/login', { replaceUrl: true });
                }
                throw error;
            }
        });
    }
    /** The password endpoint can return 401 for a wrong old password as well as an expired session.
     * Serialize cookie mutations; do not let the generic interceptor misclassify that response.
     */
    ChangePassword(oldPassword: string, newPassword: string): Promise<void> {
        const requestedEpoch = this.Epoch;
        return this.enqueue(async () => {
            if (this.disposed || requestedEpoch !== this.Epoch || !this.IsAuthenticated()) throw new Error('Authentication scope changed');
            try {
                await firstValueFrom(this.http.post<void>('/api/auth/change-password', {oldPassword, newPassword}, {context: this.context()}).pipe(timeout(15000)));
                if (requestedEpoch === this.Epoch && !this.disposed) {
                    this.invalidate('anonymous');
                    this.announce();
                    void this.router.navigateByUrl('/login', {replaceUrl:true});
                }
            } catch (error) {
                if (requestedEpoch === this.Epoch && !this.disposed && error instanceof HttpErrorResponse && error.status === 401) await this.readSession(true);
                throw error;
            }
        });
    }
    /** The server saves both this session's context and the preference for later logins. */
    SetOrganizationContext(enterpriseId: string | null): Promise<void> {
        const requestedEpoch = this.Epoch;
        return this.enqueue(async () => {
            const previous = this.current();
            if (this.disposed || requestedEpoch !== this.Epoch || !this.IsAuthenticated() || !previous || !isSystemAccount(previous)) throw new Error('Authentication scope changed');
            try {
                const next = await firstValueFrom(this.http.put<AuthenticationPrincipal>('/api/auth/organization-context', {enterpriseId}, {
                    context: this.context(), headers: {'X-ReportBox-Context': contextKey(previous)},
                }).pipe(timeout(15000)));
                if (requestedEpoch !== this.Epoch || this.disposed) return;
                const changed = !sameAccessScope(previous, next);
                this.apply(next);
                this.announce();
                if (changed) void this.router.navigateByUrl('/', {replaceUrl:true});
            } catch (error) {
                // A timeout may happen after a committed save. Reconcile with the server; never replay.
                if (requestedEpoch === this.Epoch && !this.disposed) await this.readSession(true);
                throw error;
            }
        });
    }
    Unauthorized(epoch: number): void {
        if (epoch !== this.generation() || this.status() !== 'authenticated') return;
        this.invalidate('initializing');
        void this.enqueue(() => this.readSession(true));
    }
    Has(permission: string): boolean { return this.current()?.permissions.includes(permission) ?? false; }
}
