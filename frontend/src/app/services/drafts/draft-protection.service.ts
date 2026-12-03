import { DOCUMENT } from '@angular/common';
import { DestroyRef, effect, inject, Injectable } from '@angular/core';
import { AuthenticationService } from '../authentication/authentication.service';
import { DraftRegistry } from './draft-registry';

@Injectable({ providedIn: 'root' })
export class DraftProtectionService {
    private readonly browser = inject(DOCUMENT).defaultView;
    private readonly auth = inject(AuthenticationService);
    private readonly registry = new DraftRegistry();

    /** Call during editor construction. Both the registration and the listener die with the editor. */
    register(check: () => boolean, owner: DestroyRef): void {
        const epoch = this.auth.Epoch;
        const activeCheck = () => this.auth.Epoch === epoch && this.auth.IsAuthenticated() && check();
        const unregister = this.registry.register(activeCheck);
        owner.onDestroy(unregister);
        effect(onCleanup => {
            // Avoid installing beforeunload for clean editors (important for browser back/forward caching).
            if (!activeCheck()) return;
            const browser = this.browser;
            const handler = (event: BeforeUnloadEvent) => {
                if (!activeCheck()) return;
                event.preventDefault();
                event.returnValue = '';
            };
            browser?.addEventListener('beforeunload', handler);
            onCleanup(() => browser?.removeEventListener('beforeunload', handler));
        });
    }
    confirmLeave(): boolean {
        // Never block forced session invalidation or hold a previous tenant's editor alive.
        if (!this.auth.IsAuthenticated()) return true;
        return this.registry.confirmLeave(() => this.browser?.confirm('Есть несохранённые изменения или незавершённое сохранение. Покинуть раздел?') ?? false);
    }
}
