import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, timeout, takeUntil } from 'rxjs';
import { AuthenticationService } from '../../services/authentication/authentication.service';
import { userErrorMessage } from '../../services/user-messages/user-error-message';
import { DataStoreConnection, DataStoreRegistry, type DataStoreSource } from '../../services/data-store/data-store';
import type { Identified } from '../../services/data-store/entity-state';
import type { JsonEngineSourceContext } from '../json-engine/registry/source.types';

import { JSON_ENGINE_SOURCE_REGISTRY } from '../json-engine/registry/source.providers';

/** Page-specific editing state; entity lists live in session DataStore. */
export class ManagementBase {
    protected readonly sourceRegistry = inject(JSON_ENGINE_SOURCE_REGISTRY);
    protected readonly http = inject(HttpClient);
    protected readonly owner = inject(DestroyRef);
    protected readonly auth = inject(AuthenticationService);
    private readonly registry = inject(DataStoreRegistry);
    readonly principal = this.auth.Principal;
    readonly saving = signal(false);
    readonly formError = signal('');
    readonly success = signal('');
    has(code: string): boolean { return this.principal()?.permissions.includes(code) ?? false; }
    list<T extends Identified>(source: () => DataStoreSource | null): DataStoreConnection<T> {
        return new DataStoreConnection<T>(this.registry, source);
    }
    protected sourceContext(organizationId?: string): JsonEngineSourceContext {
        return { principal: this.principal(), organizationId };
    }
    protected engineSource(key: string, itemId?: string, organizationId?: string): DataStoreSource | null {
        return this.sourceRegistry.source(key, this.sourceContext(organizationId), itemId);
    }
    /** The trusted registry resolves all application directory REST operations. */
    protected mutateSource(key: string, action: string, itemId: string | undefined, body: unknown, onSuccess: (result: unknown) => void, message: string, organizationId?: string): void {
        if (this.saving()) return;
        const request = this.sourceRegistry.request(key, this.sourceContext(organizationId), action, itemId, body);
        if (!request) {
            this.formError.set('Действие сейчас недоступно. Обновите сведения и проверьте полномочия.');
            return;
        }
        this.mutate(this.http.request(request.method, request.url, { body: request.body }), onSuccess, message);
    }
    mutate(request: Observable<unknown>, onSuccess: (result: unknown) => void, message: string): void {
        if (this.saving()) return;
        this.saving.set(true); this.formError.set(''); this.success.set('');
        const epoch = this.auth.Epoch;
        request.pipe(timeout(15000), takeUntil(this.auth.SessionInvalidated$), takeUntilDestroyed(this.owner)).subscribe({
            next: result => { if (epoch === this.auth.Epoch) { this.success.set(message); onSuccess(result); } },
            error: error => { this.saving.set(false); this.formError.set(userErrorMessage(error, 'mutation')); },
            complete: () => this.saving.set(false),
        });
    }
}
