import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { findSection, flattenSections, type NavigationGroup, type NavigationNode } from '../../navigation/navigation';

@Component({
    selector: 'app-workspace-sidebar',
    standalone: true,
    imports: [NgTemplateOutlet, RouterLink, NzButtonModule, NzIconModule, NzMenuModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <nav id="workspace-navigation" aria-label="Разделы ReportBox" class="navigation">
            @if (collapsed()) {
                <ul nz-menu nzMode="inline" nzTheme="dark" [nzInlineCollapsed]="true" class="menu menu-collapsed">
                    @for (item of leaves(); track item.id) {
                        <li nz-menu-item [nzSelected]="selectedRoute() === item.route">
                            <a [routerLink]="['/workspace', item.route]" [attr.aria-label]="item.title" [attr.title]="item.title"
                                [attr.aria-current]="selectedRoute() === item.route ? 'page' : null" (click)="selected.emit()">
                                <nz-icon [nzType]="item.icon" />
                            </a>
                        </li>
                    }
                </ul>
            } @else {
                <ul nz-menu nzMode="inline" nzTheme="dark" [nzInlineCollapsed]="false" class="menu">
                    <ng-container *ngTemplateOutlet="navigationItems; context: {$implicit: nodes(), depth: 0}"></ng-container>
                    <ng-template #navigationItems let-entries let-depth="depth">
                        @for (item of entries; track item.id) {
                            @if (item.kind === 'group') {
                                <li nz-submenu [nzTitle]="item.title" [nzIcon]="item.icon" [nzPaddingLeft]="24 + 16 * depth"
                                    [nzOpen]="IsOpen(item)" (nzOpenChange)="SetOpen(item.id, $event)">
                                    <ul><ng-container *ngTemplateOutlet="navigationItems; context: {$implicit: item.children, depth: depth + 1}"></ng-container></ul>
                                </li>
                            } @else {
                                <li nz-menu-item [nzSelected]="selectedRoute() === item.route" [nzPaddingLeft]="24 + 16 * depth">
                                    <a [routerLink]="['/workspace', item.route]" [attr.aria-label]="item.title"
                                        [attr.aria-current]="selectedRoute() === item.route ? 'page' : null" (click)="selected.emit()">
                                        <nz-icon [nzType]="item.icon" /><span>{{ item.title }}</span>
                                    </a>
                                </li>
                            }
                        }
                    </ng-template>
                </ul>
            }
            <div class="navigation-footer">
                <button nz-button nzType="text" type="button" class="collapse" (click)="toggle.emit()"
                    [attr.aria-label]="collapsed() ? 'Развернуть меню' : 'Свернуть меню'" [attr.aria-expanded]="!collapsed()"
                    aria-controls="workspace-navigation">
                    <nz-icon [nzType]="collapsed() ? 'menu-unfold' : 'menu-fold'" />
                    @if (!collapsed()) { <span>Свернуть</span> }
                </button>
            </div>
        </nav>
    `,
    styles: [`
        :host{display:block;height:100%;min-height:0;background:#18283c;border-right:1px solid #24364a}
        .navigation{height:100%;display:flex;flex-direction:column;min-height:0}
        .menu{flex:1;overflow:auto;margin-top:0;padding-top:0;border-inline-end:0;background:#18283c}
        .menu > li[nz-menu-item]:first-child{margin-top:0}
        /* NG-ZORRO renders the group title inside its own component. Scope the override to the first root group. */
        :host ::ng-deep .menu > li[nz-submenu]:first-child > .ant-menu-submenu-title{margin-top:0}
        .navigation-footer{padding:12px 8px;border-top:1px solid #3a4b60}
        .collapse{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;color:#e1e8f0}
        a{color:inherit}.collapse:hover{color:#fff;background:#263a51}
        .menu > li > a{display:flex;align-items:center;gap:8px;min-width:0}
        .menu-collapsed > li > a{justify-content:center;gap:0}
        @media(max-width:767px){.navigation-footer{display:none}}
    `],
})
export class WorkspaceSidebarComponent {
    readonly nodes = input.required<readonly NavigationNode[]>();
    readonly selectedRoute = input<string | null>(null);
    readonly leaves = computed(() => flattenSections(this.nodes()));
    readonly collapsed = input(false);
    readonly toggle = output<void>();
    readonly selected = output<void>();
    private readonly open = signal<Readonly<Record<string, boolean>>>({});
    IsOpen(group: NavigationGroup): boolean {
        const route = this.selectedRoute();
        return this.open()[group.id] ?? (route !== null && !!findSection(group.children, route));
    }
    SetOpen(id: string, value: boolean): void {
        this.open.update(state => ({ ...state, [id]: value }));
    }
}
