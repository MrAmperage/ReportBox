import { ResourceErrorComponent } from '../../shared/resource-error/resource-error.component';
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
    imports: [ResourceErrorComponent, FormsModule, NgTemplateOutlet, NzButtonModule, NzInputModule, NzSelectModule, NzBadgeModule, NzTabsModule, NzAlertModule, NzSpinModule, RecycleViewComponent],
    templateUrl: './schema-renderer.component.html', styleUrl: './schema-renderer.component.css'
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
