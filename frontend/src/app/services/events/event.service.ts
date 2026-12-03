import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { EventConnectionState, ReportBoxEventMap } from './event.types';

type Channel = { subject: Subject<unknown>; listener: EventListener; count: number };

@Injectable({ providedIn: 'root' })
export class EventService implements OnDestroy {
    private readonly state = new BehaviorSubject<EventConnectionState>('disconnected');
    private readonly ready = new Subject<void>();
    private readonly reconnected = new Subject<void>();
    private readonly resyncRequired = new Subject<void>();
    private readonly channels = new Map<string, Channel>();
    private source?: EventSource;
    private enabled = false;
    private wasReady = false;
    private destroyed = false;
    private resetting = false;
    private retryTimer?: ReturnType<typeof setTimeout>;
    private probe?: AbortController;
    private retryDelay = 3000;
    private generation = 0;
    private accessContext?: string;

    readonly ConnectionState$ = this.state.asObservable();
    /** Every stream.ready, including the first. Reload REST state. */
    readonly Ready$ = this.ready.asObservable();
    readonly Reconnected$ = this.reconnected.asObservable();
    readonly ResyncRequired$ = this.resyncRequired.asObservable();

    /** Call after successful login or restoring an authenticated session. */
    Connect(context?: string): void {
        if (this.enabled || this.destroyed || this.resetting) return;
        this.accessContext = context;
        this.enabled = true;
        this.wasReady = false;
        this.retryDelay = 3000;
        this.generation++;
        this.open();
    }

    /** Call on logout / session change. No stale source or retry can survive. */
    Disconnect(): void {
        this.enabled = false;
        this.wasReady = false;
        this.generation++;
        this.closeSource();
        if (this.retryTimer !== undefined) clearTimeout(this.retryTimer);
        this.retryTimer = undefined;
        this.probe?.abort();
        this.probe = undefined;
        this.state.next('disconnected');
    }

    /** End the entire authentication scope, including named event subscriptions. */
    ResetSession(): void {
        if (this.resetting) return;
        this.resetting = true;
        try {
            this.Disconnect();
            const channels = [...this.channels.values()];
            this.channels.clear();
            for (const channel of channels) channel.subject.complete();
        } finally {
            this.resetting = false;
        }
    }

    Subscribe<K extends keyof ReportBoxEventMap>(type: K): Observable<ReportBoxEventMap[K]>;
    Subscribe<T>(type: string): Observable<T>;
    Subscribe<T>(type: string): Observable<T> {
        if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(type) || type === 'stream.ready') {
            throw new Error('Invalid or reserved event type');
        }
        return new Observable<T>(subscriber => {
            if (this.destroyed || this.resetting) {
                subscriber.complete();
                return;
            }
            let channel = this.channels.get(type);
            if (!channel) {
                const subject = new Subject<unknown>();
                const listener: EventListener = event => {
                    if (event.currentTarget !== this.source || !this.enabled) return;
                    let data: unknown;
                    try {
                        data = JSON.parse((event as MessageEvent<string>).data);
                    } catch {
                        this.resyncRequired.next();
                        return;
                    }
                    subject.next(data);
                };
                channel = { subject, listener, count: 0 };
                this.channels.set(type, channel);
                this.source?.addEventListener(type, listener);
            }
            const current = channel;
            current.count++;
            const subscription = current.subject.subscribe({
                next: value => subscriber.next(value as T),
                error: error => subscriber.error(error),
                complete: () => subscriber.complete(),
            });
            return () => {
                subscription.unsubscribe();
                if (--current.count === 0 && this.channels.get(type) === current) {
                    this.source?.removeEventListener(type, current.listener);
                    this.channels.delete(type);
                    current.subject.complete();
                }
            };
        });
    }

    private open(): void {
        if (!this.enabled || this.source) return;
        const generation = this.generation;
        this.state.next(this.wasReady ? 'reconnecting' : 'connecting');
        if (!this.enabled || this.source || generation !== this.generation) return;
        const source = new EventSource(this.accessContext ? `/api/events?context=${encodeURIComponent(this.accessContext)}` : '/api/events');
        this.source = source;
        for (const [type, channel] of this.channels) source.addEventListener(type, channel.listener);
        source.addEventListener('stream.ready', () => {
            if (!this.enabled || this.source !== source) return;
            const reconnect = this.wasReady;
            this.wasReady = true;
            this.retryDelay = 3000;
            this.state.next('connected');
            if (!this.enabled || this.source !== source) return;
            this.ready.next();
            if (reconnect && this.enabled && this.source === source) this.reconnected.next();
        });
        source.onerror = () => {
            if (!this.enabled || this.source !== source) return;
            this.state.next('reconnecting');
            if (!this.enabled || this.source !== source) return;
            // Native retries for stream interruptions. Probe terminal HTTP errors.
            if (source.readyState === EventSource.CLOSED) {
                this.closeSource();
                void this.probeAndRetry(this.generation);
            }
        };
    }

    private closeSource(): void {
        const source = this.source;
        this.source = undefined;
        if (!source) return;
        source.onerror = null;
        for (const [type, channel] of this.channels) source.removeEventListener(type, channel.listener);
        source.close();
    }

    private async probeAndRetry(generation: number): Promise<void> {
        if (!this.enabled || generation !== this.generation || this.probe) return;
        const controller = new AbortController();
        this.probe = controller;
        const timeout = setTimeout(() => controller.abort(), 5000);
        let unauthorized = false;
        try {
            const response = await fetch('/api/auth/me', {
                credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
            });
            unauthorized = response.status === 401 || response.status === 403;
        } catch {
            // Network or temporary backend error: retry with backoff.
        } finally {
            clearTimeout(timeout);
            if (this.probe === controller) this.probe = undefined;
        }
        if (!this.enabled || generation !== this.generation) return;
        if (unauthorized) {
            this.Disconnect();
            if (!this.enabled) this.state.next('unauthorized');
            return;
        }
        const delay = this.retryDelay;
        this.retryDelay = Math.min(this.retryDelay * 2, 30000);
        this.retryTimer = setTimeout(() => {
            this.retryTimer = undefined;
            if (this.enabled && generation === this.generation) this.open();
        }, delay);
    }

    ngOnDestroy(): void {
        this.destroyed = true;
        this.Disconnect();
        for (const channel of this.channels.values()) channel.subject.complete();
        this.channels.clear();
        this.state.complete();
        this.ready.complete();
        this.reconnected.complete();
        this.resyncRequired.complete();
    }
}
