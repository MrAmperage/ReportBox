import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { firstValueFrom, timeout } from 'rxjs';
import { EventService } from '../events/event.service';
import { AUTH_MANAGED_REQUEST } from './authentication.context';
import { AuthenticationPrincipal, AuthenticationState, LoginRequest } from './authentication.types';

@Injectable({ providedIn: 'root' })
export class AuthenticationService {
    private readonly http = inject(HttpClient);
    private readonly router = inject(Router);
    private readonly events = inject(EventService);
    private readonly destroy = inject(DestroyRef);
    private readonly current = signal<AuthenticationPrincipal | null>(null);
    private readonly status = signal<AuthenticationState>('initializing');
    private queue: Promise<unknown> = Promise.resolve();
    private initializing?: Promise<void>;
    private refreshing?: Promise<void>;
    private generation = 0;
    private disposed = false;
    private readonly channel = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('reportbox.authentication');
    private readonly storageKey = 'reportbox.authentication.changed';
    readonly Principal = this.current.asReadonly();
    readonly State = this.status.asReadonly();
    readonly IsAuthenticated = computed(() => this.status() === 'authenticated');
    get Epoch(): number { return this.generation; }

    constructor() {
        this.events.Ready$.pipe(takeUntilDestroyed(this.destroy)).subscribe(() => void this.Refresh());
        this.events.ConnectionState$.pipe(takeUntilDestroyed(this.destroy)).subscribe(state => {
            if (state === 'unauthorized') void this.Refresh();
        });
        const external = () => {
            if (this.disposed) return;
            this.invalidate('initializing');
            // Do not reuse an in-flight /me request from before the cookie change.
            void this.enqueue(() => this.readSession(true));
        };
        const storage = (event: StorageEvent) => { if (event.key === this.storageKey) external(); };
        const visible = () => { if (document.visibilityState === 'visible' && this.status() !== 'initializing') void this.Refresh(); };
        if (this.channel) this.channel.onmessage = external;
        else window.addEventListener('storage', storage);
        window.addEventListener('focus', visible);
        document.addEventListener('visibilitychange', visible);
        this.destroy.onDestroy(() => {
            this.disposed = true;
            this.generation++;
            this.events.Disconnect();
            this.channel?.close();
            window.removeEventListener('storage', storage);
            window.removeEventListener('focus', visible);
            document.removeEventListener('visibilitychange', visible);
        });
    }

    private context(): HttpContext { return new HttpContext().set(AUTH_MANAGED_REQUEST, true); }
    private enqueue<T>(action: () => Promise<T>): Promise<T> {
        const result = this.queue.then(action);
        this.queue = result.catch(() => undefined);
        return result;
    }
    private invalidate(state: AuthenticationState): void {
        this.generation++;
        this.events.Disconnect();
        this.current.set(null);
        this.status.set(state);
    }
    private announce(): void {
        if (this.channel) this.channel.postMessage('changed');
        else {
            // Only a change notification, never credentials or session identifiers.
            try { localStorage.setItem(this.storageKey, `${Date.now()}-${Math.random()}`); } catch { /* storage unavailable */ }
        }
    }
    private apply(principal: AuthenticationPrincipal): void {
        const previous = this.current();
        if (previous?.sessionId !== principal.sessionId) {
            this.invalidate('initializing');
        }
        this.current.set(principal);
        this.status.set('authenticated');
        this.events.Connect();
    }
    private async readSession(redirect: boolean): Promise<void> {
        const epoch = this.generation;
        try {
            const principal = await firstValueFrom(this.http.get<AuthenticationPrincipal>('/api/auth/me', { context: this.context() }).pipe(timeout(10000)));
            if (this.disposed || epoch !== this.generation) return;
            const previous = this.current();
            this.apply(principal);
            if (redirect && (previous?.sessionId !== principal.sessionId || this.router.url === '/login')) {
                // Recreate the protected component on account changes, not just its data.
                void this.router.navigateByUrl('/', { replaceUrl: true });
            }
        } catch (error) {
            if (this.disposed || epoch !== this.generation) return;
            this.invalidate(error instanceof HttpErrorResponse && error.status === 401 ? 'anonymous' : 'unavailable');
            if (redirect) void this.router.navigateByUrl('/login', { replaceUrl: true });
        }
    }
    Initialize(): Promise<void> {
        if (!this.initializing) this.initializing = this.enqueue(() => this.readSession(false));
        return this.initializing;
    }
    Refresh(): Promise<void> {
        if (!this.refreshing) {
            this.refreshing = this.enqueue(() => this.readSession(true)).finally(() => { this.refreshing = undefined; });
        }
        return this.refreshing;
    }
    Login(request: LoginRequest): Promise<void> {
        return this.enqueue(async () => {
            this.invalidate('initializing');
            const epoch = this.generation;
            try {
                const principal = await firstValueFrom(this.http.post<AuthenticationPrincipal>('/api/auth/login', request, { context: this.context() }).pipe(timeout(15000)));
                this.announce();
                if (epoch === this.generation && !this.disposed) this.apply(principal);
            } catch (error) {
                if (epoch === this.generation && !this.disposed) this.invalidate('anonymous');
                throw error;
            }
        });
    }
    Logout(): Promise<void> {
        return this.enqueue(async () => {
            this.invalidate('initializing');
            try {
                await firstValueFrom(this.http.post<void>('/api/auth/logout', {}, { context: this.context() }).pipe(timeout(10000)));
                this.invalidate('anonymous');
                this.announce();
                void this.router.navigateByUrl('/login', { replaceUrl: true });
            } catch (error) {
                // Failed logout is not a confirmed server-side revocation.
                this.invalidate('unavailable');
                void this.router.navigateByUrl('/login', { replaceUrl: true });
                throw error;
            }
        });
    }
    Unauthorized(epoch: number): void {
        if (epoch !== this.generation || this.status() !== 'authenticated') return;
        this.invalidate('initializing');
        void this.enqueue(() => this.readSession(true));
    }
    Has(permission: string): boolean { return this.current()?.permissions.includes(permission) ?? false; }
}
