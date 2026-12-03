import { provideJsonEngineSourceRegistry, provideJsonEngineSources } from '../../modules/json-engine/registry/source.providers';
import { enterpriseSources } from '../../modules/enterprise/sources';
import { authenticationSources } from '../../modules/authentication/sources';
import { DraftProtectionService } from '../../services/drafts/draft-protection.service';
import { DataStoreConnection, DataStoreRegistry } from '../../services/data-store/data-store';
import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { NzLayoutModule } from 'ng-zorro-antd/layout';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { AuthenticationService } from '../../services/authentication/authentication.service';
import { findSection, firstSection, visibleNavigation } from '../../navigation/navigation';
import { NAVIGATION } from '../../navigation/navigation.registry';
import { componentRegistry } from '../../navigation/component.registry';
import { projectMenu, type NavigationItem } from '../../navigation/menu';
import { WorkspaceHeaderComponent } from './workspace-header.component';
import { WorkspaceSidebarComponent } from './workspace-sidebar.component';
import { WorkspaceSectionComponent } from './workspace-section.component';

const loadSchema = () => import('../../modules/json-engine/json-engine.component').then(m=>m.JsonEngineComponent);
@Component({
    standalone: true, selector: 'app-session-workspace', providers: [DataStoreRegistry, provideJsonEngineSourceRegistry(), provideJsonEngineSources(enterpriseSources), provideJsonEngineSources(authenticationSources)],
    imports: [NzLayoutModule,NzSpinModule,NzAlertModule,NzButtonModule,WorkspaceHeaderComponent,WorkspaceSidebarComponent,WorkspaceSectionComponent],
    changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './shell.component.html', styleUrl: './shell.component.css',
})
export class SessionWorkspaceComponent {
    readonly auth = inject(AuthenticationService);
    private readonly drafts = inject(DraftProtectionService);
    private readonly route = inject(ActivatedRoute);
    private readonly media = inject(DOCUMENT).defaultView?.matchMedia('(max-width: 767px)');
    readonly mobile = signal(this.media?.matches ?? false);
    readonly collapsed = signal(this.mobile());
    readonly pending = signal(false);
    private readonly header = viewChild(WorkspaceHeaderComponent);
    readonly menu = new DataStoreConnection<NavigationItem>(inject(DataStoreRegistry),()=>this.auth.Principal()?{url:'/api/navigation/items',events:['navigation.changed']}:null);
    readonly nodes = computed(() => visibleNavigation([...projectMenu(this.menu.error()?[]:this.menu.rows(),componentRegistry,loadSchema),...NAVIGATION],this.auth.Principal()));
    readonly requestedRoute = toSignal(this.route.paramMap.pipe(map(params => params.get('section'))), { initialValue: this.route.snapshot.paramMap.get('section') });
    readonly activeSection = computed(() => {
        const route = this.requestedRoute(), nodes = this.nodes();
        // Static recovery tools are reachable without waiting for the menu API. For the home page wait for the real menu.
        if (route === null && !this.menu.ready() && !this.menu.error()) return undefined;
        return route === null ? firstSection(nodes) : findSection(nodes, route);
    }, {equal:(a,b)=>a===b || (!!a && !!b && a.id===b.id && a.title===b.title && a.route===b.route && a.loadComponent===b.loadComponent && JSON.stringify(a.componentInputs)===JSON.stringify(b.componentInputs))});
    readonly selectedRoute = computed(() => this.activeSection()?.route ?? null);
    readonly activeSections = computed(() => { const section = this.activeSection(); return section ? [section] : []; });
    constructor() {
        const change = (event: MediaQueryListEvent) => { this.mobile.set(event.matches); this.collapsed.set(event.matches); };
        this.media?.addEventListener('change', change);
        inject(DestroyRef).onDestroy(() => this.media?.removeEventListener('change', change));
    }
    ToggleNavigation(): void { this.collapsed.update(value => !value); }
    CloseMobileNavigation(): void { if (this.mobile() && !this.collapsed()) { this.collapsed.set(true); this.header()?.FocusNavigationToggle(); } }
    async Logout(): Promise<void> {
        if (this.pending() || !this.drafts.confirmLeave()) return;
        this.pending.set(true);
        try { await this.auth.Logout(); } catch { /* Login shows unconfirmed logout warning. */ }
        finally { this.pending.set(false); }
    }
}
@Component({
    standalone: true, imports: [SessionWorkspaceComponent, NzSpinModule], changeDetection: ChangeDetectionStrategy.OnPush,
    template: `@for (epoch of auth.ActiveScope(); track epoch) {<app-session-workspace />} @empty {<div class="loading" role="status" aria-label="Проверка входа"><nz-spin nzSimple /></div>}`,
    styles: [`:host{display:block;min-height:100vh;background:#f5f7fa}.loading{min-height:100vh;display:grid;place-items:center}`],
})
export class ShellComponent { readonly auth = inject(AuthenticationService); }
