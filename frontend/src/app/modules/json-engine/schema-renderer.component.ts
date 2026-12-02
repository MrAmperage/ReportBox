import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, TemplateRef, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { RecycleViewComponent, type RecycleRow, type RowAction, type RecycleAction } from '../../shared/recycle-view/recycle-view.component';
import { fieldDefinition, filterEntities, formatField, normalizeDictionaryState, type DictionarySchema, type Definition, type Entity, type Tab } from './schema';
@Component({
    selector: 'app-schema-renderer', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [FormsModule, NgTemplateOutlet, NzButtonModule, NzInputModule, NzSelectModule, NzBadgeModule, NzTabsModule, NzAlertModule, NzSpinModule, RecycleViewComponent],
    template: `
@if (profile() && !entity()) {
  <div class="head"><button nz-button nzType="link" (click)="back.emit()">← {{schema().title}}</button></div>
  @if(error()){<nz-alert nzType="warning" nzShowIcon [nzMessage]="error()"/><button nz-button (click)="refresh.emit()">Повторить</button>}
  @else if(!ready()){<nz-spin nzSimple/>}
  @else{<nz-alert nzType="warning" nzShowIcon nzMessage="Запись недоступна. Вернитесь к списку."/>}
}@else if (entity(); as item) {
  <div class="head"><div><button nz-button nzType="link" (click)="back.emit()">← {{schema().title}}</button><h1>{{value(item,schema().profile.titleField)}}</h1></div><div class="actions">@for(a of actionsFor()(item);track a.id){<button nz-button [nzDanger]="a.danger??false" (click)="action.emit({row:item.id,action:a.id})">{{a.label}}</button>}</div></div>
  @if(error()){<nz-alert nzType="warning" nzShowIcon [nzMessage]="error()"/><button nz-button (click)="refresh.emit()">Повторить</button>}
  @if(busy()&&!ready()){<nz-spin nzSimple/>}
    <nz-tabs [nzSelectedIndex]="tabIndex()" (nzSelectedIndexChange)="selectedTab.set($event)">
      @for(tab of tabs();track tab.id){<nz-tab [nzTitle]="tab.label">
        @if(tab.id===activeTab()?.id){
          @for(block of tab.blocks;track $index){
            @if(block.kind==='fields'){
              <section class="panel"><h3>{{block.label}}</h3><div class="details" [style.grid-template-columns]="'repeat('+block.columns+',minmax(0,1fr))'">
                @for(f of block.fields;track f.field){<div><div class="muted">{{f.label}}</div>@if(type(f.field)==='status'){<nz-badge [nzStatus]="item[f.field]===true?'success':'default'" [nzText]="value(item,f.field)"/>}@else{<div class="field-value">{{value(item,f.field)}}</div>}</div>}
              </div></section>
            }@else if(relationTemplate();as relation){<section class="panel"><h3>{{block.label}}</h3><ng-container *ngTemplateOutlet="relation;context:{$implicit:block.relation??'',entity:item}"/></section>}
          }
        }
      </nz-tab>}
    </nz-tabs>
}@else{
  <div class="head"><h1>{{schema().title}}</h1>@if(canCreate()){<button nz-button nzType="primary" (click)="create.emit()">{{definition().createLabel??'Создать'}}</button>}</div>
  <div class="toolbar">
    @if(schema().search.length){<input nz-input placeholder="Поиск" aria-label="Поиск" [ngModel]="query()" (ngModelChange)="query.set($event)"/>}
    @for(key of schema().filters;track key){<nz-select [ngModel]="filterValue(key)" (ngModelChange)="setFilter(key,$event)" [attr.aria-label]="label(key)"><nz-option nzValue="all" [nzLabel]="label(key)+': все'"/><nz-option nzValue="active" [nzLabel]="filterLabel(key,true)"/><nz-option nzValue="inactive" [nzLabel]="filterLabel(key,false)"/></nz-select>}
    @if(sortable().length){<nz-select [ngModel]="sort()" (ngModelChange)="sort.set($event)" aria-label="Сортировка"><nz-option nzValue="" nzLabel="Без сортировки"/>@for(c of sortable();track c.field){<nz-option [nzValue]="c.field" [nzLabel]="c.label"/>}</nz-select>@if(sort()){<button nz-button (click)="direction.update(reverse)" aria-label="Направление сортировки">{{direction()===1?'↑':'↓'}}</button>}}
    <span class="spacer"></span><button nz-button (click)="refresh.emit()">Обновить</button>
  </div>
  <app-recycle-view [label]="schema().title" [headers]="headers()" [columns]="columns()" [rows]="projected()" [ready]="ready()" [busy]="busy()" [error]="error()" [openable]="true" [minWidth]="minWidth()" (opened)="open.emit($event)" (retry)="refresh.emit()" (chosen)="action.emit($event)"/>
}
`, styles: [`:host{display:block;min-width:0}.head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}h1{font-size:24px;line-height:32px;color:var(--reportbox-ink);font-weight:600;margin:0}.toolbar,.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px}.toolbar input{flex:1;max-width:420px;min-width:160px}.toolbar nz-select{min-width:150px}.spacer{flex:1}.panel{padding:16px;border:1px solid #e6e9ed;border-radius:8px;background:#fff;margin-bottom:12px}h3{font-size:16px;font-weight:500;margin:0 0 16px}.details{display:grid;gap:20px}.muted{color:#626d7a;font-size:12px;margin-bottom:4px}.field-value{white-space:pre-wrap;overflow-wrap:anywhere}@media(max-width:767px){.details{grid-template-columns:1fr!important}}`]
})
export class SchemaRendererComponent {
    readonly schema = input.required<DictionarySchema>();
    readonly definition = input.required<Definition>();
    readonly rows = input<readonly Entity[]>([]);
    readonly entity = input<Entity | null>(null);
    readonly profile = input(false);
    readonly ready = input(false);
    readonly busy = input(false);
    readonly error = input('');
    readonly canCreate = input(false);
    readonly actionsFor = input<(row: Entity) => readonly RowAction[]>(() => []);
    readonly relationAllowed = input<(key: string) => boolean>(() => false);
    readonly relationTemplate = input<TemplateRef<{
        $implicit: string;
        entity: Entity;
    }> | null>(null);
    readonly open = output<string>();
    readonly back = output<void>();
    readonly create = output<void>();
    readonly action = output<RecycleAction>();
    readonly refresh = output<void>();
    readonly query = signal('');
    readonly filterValues = signal<Record<string, string>>({});
    readonly sort = signal('');
    readonly direction = signal(1);
    readonly reverse = (n: number) => -n;
    readonly selectedTab = signal(0);
    private readonly entityId = computed(() => this.entity()?.id ?? null);
    constructor() {
        effect(() => { this.entityId(); this.selectedTab.set(0); });
        effect(() => {
            const schema = this.schema();
            untracked(() => {
                const next = normalizeDictionaryState(schema, this.query(), this.filterValues(), this.sort());
                this.query.set(next.query);
                this.filterValues.set(next.filters);
                if (this.sort() !== next.sort) this.direction.set(1);
                this.sort.set(next.sort);
            });
        });
    }
    readonly tabs = computed(() => this.schema().profile.tabs.map(t => ({ ...t, blocks: t.blocks.filter(b => b.kind === 'fields' || this.relationAllowed()(b.relation ?? '')) })).filter(t => t.blocks.length));
    readonly tabIndex = computed(() => Math.min(this.selectedTab(), Math.max(0, this.tabs().length - 1)));
    readonly activeTab = computed<Tab | undefined>(() => this.tabs()[this.tabIndex()]);
    readonly headers = computed(() => this.schema().columns.map(c => c.label));
    readonly columns = computed(() => this.schema().columns.map(c => `minmax(${c.width}px,1fr)`).join(' ') + ' 76px');
    readonly minWidth = computed(() => this.schema().columns.reduce((n, c) => n + c.width, 0) + 76 + 32 + 12 * this.schema().columns.length);
    readonly sortable = computed(() => this.schema().columns.filter(c => c.sortable));
    readonly projected = computed<RecycleRow[]>(() => filterEntities(this.rows(), this.schema(), this.query(), this.filterValues(), this.sort(), this.direction()).map(row => ({ id: row.id, cells: this.schema().columns.map(c => ({ text: this.value(row, c.field), ...(this.type(c.field) === 'status' ? { active: row[c.field] === true } : {}) })), actions: this.actionsFor()(row) })));
    filterValue(key: string): string { return this.filterValues()[key] ?? 'all'; }
    setFilter(key: string, value: string): void { this.filterValues.update(v => ({ ...v, [key]: value })); }
    type(key: string): string { return fieldDefinition(this.definition(), key)?.type ?? ''; }
    filterLabel(key: string, value: boolean): string {
        const f = fieldDefinition(this.definition(), key);
        return value ? (f?.trueLabel ?? 'Да') : (f?.falseLabel ?? 'Нет');
    }
    label(key: string): string { return fieldDefinition(this.definition(), key)?.label ?? key; }
    value(row: Entity, key: string): string { return formatField(row[key], fieldDefinition(this.definition(), key)); }
}
