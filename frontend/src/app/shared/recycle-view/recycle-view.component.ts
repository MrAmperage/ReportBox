import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { afterRenderEffect, ChangeDetectionStrategy, Component, computed, effect, input, output, signal, viewChild, untracked } from '@angular/core';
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
    template: `
      <div class="surface">
        <div class="table-scroll">
          <div class="table" [class.single-column]="!showActions()" role="table" [attr.aria-label]="label()" [attr.aria-rowcount]="done() ? rows().length + 1 : -1">
            <div class="heading line" role="row" [style.grid-template-columns]="columns()">
              @for (title of headers(); track $index) { <div role="columnheader">{{title}}</div> }
              @if (showActions()) { <div role="columnheader" class="actions-heading">Действия</div> }
            </div>
            @if (rows().length) { <cdk-virtual-scroll-viewport class="viewport" [style.height]="viewportHeight()" [itemSize]="64" [minBufferPx]="256" [maxBufferPx]="512" role="rowgroup" tabindex="0" [attr.aria-label]="'Список: ' + label()">
              <div *cdkVirtualFor="let row of rows(); let i = index; trackBy: trackRow; templateCacheSize: 24" class="line data-row" role="row"
                  [attr.aria-rowindex]="i + 2" [style.grid-template-columns]="columns()">
                @for (cell of row.cells; track $index) {
                  <div class="cell" role="cell">
                    @if (cell.active !== undefined) { <nz-badge [nzStatus]="cell.active ? 'success' : 'default'" [nzText]="cell.text" /> }
                    @else { <span class="value" [title]="cell.text">{{cell.text}}</span> }
                    @if (cell.secondary) { <span class="secondary" [title]="cell.secondary">{{cell.secondary}}</span> }
                  </div>
                }
                @if (showActions()) { <div role="cell" class="actions">
                  @if (row.actions.length) {
                    <button nz-button nzType="text" nz-dropdown [nzDropdownMenu]="menu" nzTrigger="click" nzPlacement="bottomRight"
                      [attr.aria-label]="'Действия: ' + row.cells[0].text"><nz-icon nzType="ellipsis" /></button>
                    <nz-dropdown-menu #menu="nzDropdownMenu"><ul nz-menu [nzSelectable]="false">
                      @for (action of row.actions; track action.id) {
                        <li nz-menu-item [nzDanger]="action.danger ?? false" (click)="chosen.emit({row: row.id, action: action.id})">{{action.label}}</li>
                      }
                    </ul></nz-dropdown-menu>
                  } @else { <span class="secondary">—</span> }
                </div> }
              </div>
            </cdk-virtual-scroll-viewport> }
          </div>
        </div>
        @if (!rows().length && done() && !busy() && !error()) { <nz-empty [nzNotFoundContent]="empty()" /> }
        @if (error()) { <div class="notice"><nz-alert nzType="error" nzShowIcon [nzMessage]="error()" /><button nz-button (click)="retry.emit()">Повторить</button></div> }
        <div class="footer">
          <span>{{done() ? 'Показано: ' : 'Показано из загруженных: '}}{{rows().length}}</span>
          @if (busy()) { <nz-spin nzSimple nzSize="small" /><span>Загрузка…</span> }
          @else if (!done() && !error()) { <button nz-button nzType="link" (click)="near.emit(rows().length)">Загрузить ещё</button> }
        </div>
      </div>
    `,
    styles: [`
      :host{display:block;min-width:0}.surface{background:white;border:1px solid #e6e9ed;border-radius:8px;overflow:hidden}
      .table-scroll{overflow-x:auto}.table{min-width:720px}.table.single-column{min-width:0}.line{display:grid;align-items:center;gap:12px;padding:0 16px}.heading{height:44px;background:#f5f7fa;border-bottom:1px solid #e6e9ed;font-weight:500;color:#202c40;overflow-y:hidden;scrollbar-gutter:stable}.viewport{height:clamp(192px,calc(100dvh - 260px),850px);width:100%;outline-offset:-2px;scrollbar-gutter:stable}.data-row{height:64px;box-sizing:border-box;border-bottom:1px solid #edf0f3}.data-row:hover{background:#f8faff}.cell{display:flex;flex-direction:column;justify-content:center;min-width:0;gap:3px}.value,.secondary{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.value{font-weight:500}.secondary{font-size:12px;color:#626d7a}.actions,.actions-heading{text-align:right}.footer{display:flex;align-items:center;justify-content:flex-end;gap:12px;min-height:44px;padding:8px 16px;border-top:1px solid #e6e9ed;color:#626d7a;font-size:13px}.notice{display:flex;align-items:center;gap:8px;padding:12px}.notice nz-alert{flex:1}nz-empty{margin:16px}.viewport:focus-visible{outline:2px solid #1677ff}
    `],
})
export class RecycleViewComponent {
    readonly label = input.required<string>();
    readonly headers = input.required<readonly string[]>();
    readonly columns = input.required<string>();
    readonly rows = input.required<readonly RecycleRow[]>();
    readonly busy = input(false);
    readonly done = input(false);
    readonly error = input('');
    readonly empty = input('Нет данных');
    readonly showActions = input(true);
    readonly height = input<string | null>(null);
    readonly viewportHeight = computed(() => this.height() ?? (this.done() && this.rows().length < 8 ? `${this.rows().length * 64}px` : null));
    private readonly viewport = viewChild(CdkVirtualScrollViewport);
    private readonly renderedEnd = signal(0);
    constructor() {
        afterRenderEffect({read: () => {
            this.viewportHeight();
            this.viewport()?.checkViewportSize();
        }});
        effect(onCleanup => {
            const viewport = this.viewport();
            if (!viewport) {this.renderedEnd.set(0);return;}
            this.renderedEnd.set(viewport.getRenderedRange().end);
            const subscription = viewport.renderedRangeStream.subscribe(range => this.renderedEnd.set(range.end));
            onCleanup(() => subscription.unsubscribe());
        });
        effect(() => {
            const count = this.rows().length;
            const end = this.renderedEnd();
            if (!this.busy() && !this.done() && !this.error() && end >= Math.max(0, count - 12)) {
                // Demand is checked again after each page and rendered-range change.
                untracked(() => this.near.emit(end));
            }
        });
    }
    readonly chosen = output<RecycleAction>();
    readonly near = output<number>();
    readonly retry = output<void>();
    readonly trackRow = (_: number, row: RecycleRow) => row.id;
}
