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
    templateUrl: './workspace-sidebar.component.html',
    styleUrl: './workspace-sidebar.component.css',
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
