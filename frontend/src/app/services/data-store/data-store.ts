import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from "@angular/core";
import {
  catchError,
  filter,
  map,
  merge,
  Observable,
  of,
  Subscription,
  take,
  throwError,
  timeout,
} from "rxjs";
import { AuthenticationService } from "../authentication/authentication.service";
import { EventService } from "../events/event.service";
import type { ReportBoxEventMap } from "../events/event.types";
import { userErrorMessage } from "../user-messages/user-error-message";
import {
  mergeEntity,
  ReadQueue,
  uniqueEntities,
  type Identified,
  type EntityComparator,
} from "./entity-state";
import { StoreLeases } from "./lease-registry";

const collectionCollator = new Intl.Collator("ru");

export interface DataStoreSource {
  /** Canonical scope-specific same-origin resource URL. GET returns a complete array. */
  url: string;
  events: readonly (keyof ReportBoxEventMap)[];
  single?: boolean;
  /** List supports GET /{id}; otherwise changes require a snapshot. */
  entityReads?: boolean;
  eventId?: string;
  enterpriseId?: string;
  order?: "createdAt" | "login" | "name";
}

/** A leased source with one serialized read queue. Events are invalidations, not patches. */
export class DataStore<T extends Identified> {
  private readonly state = signal<readonly T[]>([]);
  private readonly loading = signal(false);
  private readonly initialized = signal(false);
  private readonly failure = signal("");
  private readonly unavailableState = signal(false);
  readonly rows = this.state.asReadonly();
  readonly busy = this.loading.asReadonly();
  readonly ready = this.initialized.asReadonly();
  readonly error = this.failure.asReadonly();
  readonly unavailable = this.unavailableState.asReadonly();
  private readonly pending = new ReadQueue();
  private requestSub?: Subscription;
  private readonly eventSub: Subscription;
  private stopped = false;
  private scheduled = false;

  constructor(
    private readonly snapshot: () => Observable<T[]>,
    private readonly entity: ((id: string) => Observable<T | null>) | undefined,
    changes: Observable<string | null>,
    private readonly compare?: EntityComparator<T>,
  ) {
    this.eventSub = changes.subscribe((id) =>
      id ? this.refreshEntity(id) : this.reset(),
    );
    this.reset();
  }
  reset(): void {
    if (this.stopped) return;
    this.pending.all();
    this.failure.set("");
    this.initialized.set(false);
    this.schedule();
  }
  refreshEntity(id: string): void {
    if (this.stopped) return;
    if (!this.entity) {
      this.reset();
      return;
    }
    this.pending.entity(id);
    this.schedule();
  }
  retry(): void {
    this.reset();
  }
  private schedule(): void {
    if (this.stopped || this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      this.read();
    });
  }
  private read(): void {
    if (this.stopped || this.busy() || this.error()) return;
    const task = this.pending.take();
    if (!task) return;
    this.loading.set(true);
    // A point read can only follow a snapshot (including after a failed read).
    const request: Observable<T[]> =
      task.kind === "snapshot"
        ? this.snapshot().pipe(map((rows) => {
            const unique = uniqueEntities(rows);
            return this.compare ? unique.sort(this.compare) : unique;
          }))
        : this.entity!(task.id).pipe(
            map((value) => mergeEntity(this.rows(), task.id, value, this.compare)),
          );
    this.requestSub = request.pipe(timeout(15000), take(1)).subscribe({
      next: (rows) => {
        if (this.stopped) return;
        this.state.set(rows);
        this.unavailableState.set(false);
        // A later queued snapshot invalidation will be processed immediately.
        if (task.kind === "snapshot" && !this.pending.needsSnapshot)
          this.initialized.set(true);
      },
      error: (error) => {
        if (this.stopped) return;
        this.initialized.set(false);
        if (
          error instanceof HttpErrorResponse &&
          (error.status === 401 || error.status === 403 || error.status === 404)
        ) {
          this.state.set([]);
          this.unavailableState.set(true);
        }
        this.failure.set(userErrorMessage(error, "read"));
        this.loading.set(false);
        this.pending.all();
      },
      complete: () => {
        if (this.stopped) return;
        this.loading.set(false);
        this.schedule();
      },
    });
  }
  dispose(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.requestSub?.unsubscribe();
    this.eventSub.unsubscribe();
    this.pending.clear();
    this.state.set([]);
    this.loading.set(false);
    this.initialized.set(false);
    this.failure.set("");
    this.unavailableState.set(false);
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
    const invalidated = this.auth.SessionInvalidated$.subscribe(() =>
      this.dispose(),
    );
    inject(DestroyRef).onDestroy(() => {
      invalidated.unsubscribe();
      this.dispose();
    });
  }
  acquire<T extends Identified>(
    source: DataStoreSource,
  ): { store: DataStore<T>; release: () => void } | null {
    if (this.epoch !== this.auth.Epoch || !this.auth.IsAuthenticated())
      return null;
    const key = source.url;
    if (!key.startsWith("/api/"))
      throw new Error("DataStore requires a same-origin API URL");
    const contract = JSON.stringify([
      !!source.single,
      !!source.entityReads,
      source.eventId ?? null,
      source.enterpriseId ?? null,
      source.order ?? null,
      [...source.events].sort(),
    ]);
    const lease = this.leases.acquire(key, contract, () => {
      const malformed = (
        event: { id: string; enterpriseId?: string } | null | undefined,
      ): boolean =>
        !event ||
        typeof event.id !== "string" ||
        !event.id ||
        (!!source.enterpriseId && typeof event.enterpriseId !== "string");
      const changes: Observable<string | null> = merge(
        this.events.Ready$.pipe(map(() => null)),
        this.events.ResyncRequired$.pipe(map(() => null)),
        ...source.events.map((name) =>
          this.events.Subscribe(name).pipe(
            filter(
              (event) =>
                malformed(event) ||
                ((!source.eventId || event.id === source.eventId) &&
                  (!source.enterpriseId ||
                    event.enterpriseId === source.enterpriseId)),
            ),
            map((event) =>
              source.entityReads && !malformed(event) ? event.id : null,
            ),
          ),
        ),
      );
      const snapshot = (): Observable<Identified[]> =>
        source.single
          ? this.http.get<Identified>(key).pipe(map((row) => [row]))
          : this.http.get<Identified[]>(key);
      const entity =
        source.entityReads && !source.single
          ? (id: string) =>
              this.http
                .get<Identified>(`${key}/${encodeURIComponent(id)}`)
                .pipe(
                  catchError((error) =>
                    error instanceof HttpErrorResponse && error.status === 404
                      ? of(null)
                      : throwError(() => error),
                  ),
                )
          : undefined;
      const order = source.order;
      const compare: EntityComparator<Identified> | undefined = order
        ? (a, b) => {
            const value = (row: Identified) => String((row as unknown as Record<string, unknown>)[order] ?? "");
            return collectionCollator.compare(value(a), value(b)) || a.id.localeCompare(b.id);
          }
        : undefined;
      return new DataStore<Identified>(snapshot, entity, changes, compare);
    });
    return lease
      ? {
          store: lease.value as unknown as DataStore<T>,
          release: lease.release,
        }
      : null;
  }
  private dispose(): void {
    this.leases.dispose();
  }
}

/** A component lease tracks only its required source; null means no subscription/request. */
export class DataStoreConnection<T extends Identified> {
  private readonly active = signal<DataStore<T> | null>(null);
  readonly rows = computed<readonly T[]>(() => this.active()?.rows() ?? []);
  readonly busy = computed(() => this.active()?.busy() ?? false);
  readonly ready = computed(() => this.active()?.ready() ?? false);
  readonly error = computed(() => this.active()?.error() ?? "");
  readonly unavailable = computed(() => this.active()?.unavailable() ?? false);
  constructor(
    registry: DataStoreRegistry,
    source: () => DataStoreSource | null,
  ) {
    const selected = computed(source, {
      equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    });
    effect((onCleanup) => {
      const definition = selected();
      if (!definition) {
        this.active.set(null);
        return;
      }
      const lease = untracked(() => registry.acquire<T>(definition));
      this.active.set(lease?.store ?? null);
      if (lease) onCleanup(lease.release);
    });
  }
  reset(): void {
    this.active()?.reset();
  }
  refreshEntity(id: string): void {
    this.active()?.refreshEntity(id);
  }
  retry(): void {
    this.active()?.retry();
  }
}
