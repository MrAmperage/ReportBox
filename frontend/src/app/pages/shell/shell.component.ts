import { DataStoreRegistry } from '../../services/data-store/data-store';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { AuthenticationService } from '../../services/authentication/authentication.service';
import { findSection, firstSection, visibleNavigation } from '../../navigation/navigation';
import { NAVIGATION } from '../../navigation/navigation.registry';
import { WorkspaceHeaderComponent } from './workspace-header.component';
import { WorkspaceSidebarComponent } from './workspace-sidebar.component';
import { WorkspaceSectionComponent } from './workspace-section.component';

@Component({
    standalone: true,
    selector: 'app-session-workspace',
    providers: [DataStoreRegistry],
    imports: [NzLayoutModule, NzSpinModule, WorkspaceHeaderComponent, WorkspaceSidebarComponent, WorkspaceSectionComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './shell.component.html',
    styleUrl: './shell.component.css',
})
export class SessionWorkspaceComponent {
    readonly auth = inject(AuthenticationService);
    private readonly route = inject(ActivatedRoute);
    private readonly media = inject(DOCUMENT).defaultView?.matchMedia('(max-width: 767px)');
    readonly mobile = signal(this.media?.matches ?? false);
    readonly collapsed = signal(this.mobile());
    readonly pending = signal(false);
    private readonly header = viewChild(WorkspaceHeaderComponent);
    readonly nodes = computed(() => visibleNavigation(NAVIGATION, this.auth.Principal()));
    readonly requestedRoute = toSignal(this.route.paramMap.pipe(map(params => params.get('section'))), { initialValue: this.route.snapshot.paramMap.get('section') });
    readonly activeSection = computed(() => {
        const route = this.requestedRoute();
        const nodes = this.nodes();
        return route === null ? firstSection(nodes) : findSection(nodes, route);
    });
    readonly selectedRoute = computed(() => this.activeSection()?.route ?? null);
    readonly activeSections = computed(() => { const section = this.activeSection(); return section ? [section] : []; });
    constructor() {
        const change = (event: MediaQueryListEvent) => { this.mobile.set(event.matches); this.collapsed.set(event.matches); };
        this.media?.addEventListener('change', change);
        inject(DestroyRef).onDestroy(() => this.media?.removeEventListener('change', change));
    }
    ToggleNavigation(): void { this.collapsed.update(value => !value); }
    CloseMobileNavigation(): void {
        if (this.mobile() && !this.collapsed()) {
            this.collapsed.set(true);
            this.header()?.FocusNavigationToggle();
        }
    }
    async Logout(): Promise<void> {
        if (this.pending()) return;
        this.pending.set(true);
        try { await this.auth.Logout(); } catch { /* Login shows unconfirmed logout warning. */ }
        finally { this.pending.set(false); }
    }
}

/** The track key forces destruction even when the router stays on the same URL.
 * Tenant data services belong in SessionWorkspaceComponent.providers,
 * and async work must be canceled on SessionInvalidated$ or destruction.
 */
@Component({
    standalone: true,
    imports: [SessionWorkspaceComponent, NzSpinModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        @for (epoch of auth.ActiveScope(); track epoch) {
            <app-session-workspace />
        } @empty {
            <div class="loading" role="status" aria-label="Проверка входа"><nz-spin nzSimple /></div>
        }
    `,
    styles: [`:host{display:block;min-height:100vh;background:#f5f7fa}.loading{min-height:100vh;display:grid;place-items:center}`],
})
export class ShellComponent { readonly auth = inject(AuthenticationService); }
