import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { auditTime, filter, map, merge, Observable, Subscription, timeout } from 'rxjs';
import { AuthenticationService } from '../authentication/authentication.service';
import { EventService } from '../events/event.service';
import type { ReportBoxEventMap } from '../events/event.types';
import { userErrorMessage } from '../user-messages/user-error-message';
import { appendPage, PAGE_SIZE, shouldLoadMore, type Identified } from './page-state';
import { StoreLeases } from './lease-registry';

export interface DataStoreSource {
    /** A canonical, scope-specific same-origin resource URL. */
    url: string;
    events: readonly (keyof ReportBoxEventMap)[];
    unpaged?: boolean;
    single?: boolean;
    eventId?: string;
}

/** A single active data source. No network activity before acquire. */
export class DataStore<T extends Identified> {
    private readonly state = signal<readonly T[]>([]);
    private readonly loading = signal(false);
    private readonly exhausted = signal(false);
    private readonly failure = signal('');
    readonly rows = this.state.asReadonly();
    readonly busy = this.loading.asReadonly();
    readonly done = this.exhausted.asReadonly();
    readonly error = this.failure.asReadonly();
    private offset = 0;
    private generation = 0;
    private requestSub?: Subscription;
    private readonly eventSub: Subscription;
    private readonly full = new Set<object>();
    private stopped = false;

    constructor(private readonly request: (offset: number, limit: number) => Observable<T[]>, changes: Observable<unknown>, private readonly unpaged: boolean) {
        this.eventSub = changes.pipe(auditTime(100)).subscribe(() => this.reset());
        this.more();
    }
    reset(): void {
        if (this.stopped) return;
        this.generation++;
        this.requestSub?.unsubscribe();
        this.offset = 0;
        this.state.set([]);
        this.exhausted.set(false);
        this.failure.set('');
        this.loading.set(false);
        this.more();
    }
    demandAll(consumer: object, value: boolean): void {
        if (value) this.full.add(consumer); else this.full.delete(consumer);
        if (value) this.more();
    }
    nearEnd(end: number): void { if (shouldLoadMore(end, this.rows().length)) this.more(); }
    retry(): void { this.failure.set(''); this.more(); }
    private more(): void {
        if (this.stopped || this.busy() || this.done() || this.error()) return;
        const generation = this.generation;
        this.loading.set(true);
        this.requestSub = this.request(this.offset, PAGE_SIZE).pipe(timeout(15000)).subscribe({
            next: page => {
                if (this.stopped || generation !== this.generation) return;
                const next = appendPage(this.rows(), this.offset, page, PAGE_SIZE);
                this.offset = next.offset;
                this.state.set(next.rows);
                this.exhausted.set(this.unpaged || next.done);
            },
            error: error => {
                if (this.stopped || generation !== this.generation) return;
                this.failure.set(userErrorMessage(error, 'read'));
                this.loading.set(false);
            },
            complete: () => {
                if (this.stopped || generation !== this.generation) return;
                this.loading.set(false);
                if (this.full.size && !this.done()) queueMicrotask(() => {
                    if (generation === this.generation && this.full.size) this.more();
                });
            },
        });
    }
    dispose(): void {
        if (this.stopped) return;
        this.stopped = true;
        this.generation++;
        this.requestSub?.unsubscribe();
        this.eventSub.unsubscribe();
        this.full.clear();
        this.state.set([]); this.loading.set(false); this.exhausted.set(false); this.failure.set('');
    }
}

/** Provide only in SessionWorkspaceComponent. Never providedIn: root. */
@Injectable()
export class DataStoreRegistry {
    private readonly http = inject(HttpClient);
    private readonly events = inject(EventService);
    private readonly auth = inject(AuthenticationService);
    private readonly epoch = this.auth.Epoch;
    private readonly leases = new StoreLeases<DataStore<Identified>>();
    constructor() {
        const invalidated = this.auth.SessionInvalidated$.subscribe(() => this.dispose());
        inject(DestroyRef).onDestroy(() => { invalidated.unsubscribe(); this.dispose(); });
    }
    acquire<T extends Identified>(source: DataStoreSource): { store: DataStore<T>; release: () => void } | null {
        if (this.epoch !== this.auth.Epoch || !this.auth.IsAuthenticated()) return null;
        const key = source.url;
        if (!key.startsWith('/api/')) throw new Error('DataStore requires a same-origin API URL');
        const contract = JSON.stringify([!!source.unpaged, !!source.single, source.eventId ?? null, [...source.events].sort()]);
        const lease = this.leases.acquire(key, contract, () => {
            const changes = merge(this.events.Ready$, this.events.ResyncRequired$, ...source.events.map(name =>
                this.events.Subscribe(name).pipe(filter(event => !source.eventId || event.id === source.eventId))));
            const unpaged = !!source.unpaged || !!source.single;
            const request = (offset: number, limit: number): Observable<Identified[]> => source.single
                ? this.http.get<Identified>(source.url).pipe(map(row => [row]))
                : this.http.get<Identified[]>(source.url, unpaged ? {} : { params: {offset, limit} });
            return new DataStore<Identified>(request, changes, unpaged);
        });
        return lease ? {store:lease.value as DataStore<T>, release:lease.release} : null;
    }
    private dispose(): void { this.leases.dispose(); }
}

/** A component lease tracks only its required source; null means no subscription/request. */
export class DataStoreConnection<T extends Identified> {
    private readonly active = signal<DataStore<T> | null>(null);
    private readonly full = signal(false);
    private readonly consumer = {};
    readonly rows = computed<readonly T[]>(() => this.active()?.rows() ?? []);
    readonly busy = computed(() => this.active()?.busy() ?? false);
    readonly done = computed(() => this.active()?.done() ?? false);
    readonly error = computed(() => this.active()?.error() ?? '');
    constructor(registry: DataStoreRegistry, source: () => DataStoreSource | null) {
        // /me can replace the principal object without changing the session or source.
        const selected = computed(source, {equal: (a, b) => JSON.stringify(a) === JSON.stringify(b)});
        effect(onCleanup => {
            const definition = selected();
            if (!definition) { this.active.set(null); return; }
            const lease = untracked(() => registry.acquire<T>(definition));
            this.active.set(lease?.store ?? null);
            if (lease) onCleanup(() => {
                lease.store.demandAll(this.consumer, false);
                lease.release();
            });
        });
        effect(() => {
            const store = this.active();
            const full = this.full();
            untracked(() => store?.demandAll(this.consumer, full));
        });
    }
    reset(): void { this.active()?.reset(); }
    setAll(value: boolean): void { this.full.set(value); }
    nearEnd(end: number): void { this.active()?.nearEnd(end); }
    retry(): void { this.active()?.retry(); }
}
