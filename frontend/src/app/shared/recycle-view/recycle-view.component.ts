import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, input, output, viewChild } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropdownModule } from 'ng-zorro-antd/dropdown';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzBadgeModule } from 'ng-zorro-antd/badge';

export interface Cell { text: string; secondary?: string; active?: boolean }
export interface RowAction { id: string; label: string; danger?: boolean }
export interface RecycleRow { id: string; cells: readonly Cell[]; actions: readonly RowAction[] }
export interface RecycleAction { row: string; action: string }
@Component({
    selector: 'app-recycle-view', standalone: true,
    imports: [ScrollingModule, NzButtonModule, NzDropdownModule, NzMenuModule, NzAlertModule, NzEmptyModule, NzSpinModule, NzBadgeModule, NzIconModule],
    changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './recycle-view.component.html',
    styleUrl: './recycle-view.component.css',
})
export class RecycleViewComponent {
    readonly label = input.required<string>();
    readonly headers = input.required<readonly string[]>();
    readonly columns = input.required<string>();
    readonly rows = input.required<readonly RecycleRow[]>();
    readonly busy = input(false);
    readonly ready = input(false);
    readonly error = input('');
    readonly empty = input('Нет данных');
    readonly showActions = input(true);
    readonly openable = input(false);
    readonly minWidth = input<number | null>(null);
    readonly opened = output<string>();
    readonly height = input<string | null>(null);
    readonly viewportHeight = computed(() => this.height() ?? (this.ready() && this.rows().length < 8 ? `${this.rows().length * 64}px` : null));
    private readonly viewport = viewChild(CdkVirtualScrollViewport);
    constructor() {
        afterRenderEffect({read: () => {
            this.viewportHeight();
            this.viewport()?.checkViewportSize();
        }});
    }
    readonly chosen = output<RecycleAction>();
    readonly retry = output<void>();
    readonly trackRow = (_: number, row: RecycleRow) => row.id;
}
