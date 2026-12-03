import { ResourceErrorComponent } from '../../shared/resource-error/resource-error.component';
import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { DraftProtectionService } from '../../services/drafts/draft-protection.service';
import { ManagementBase } from '../management/management-base';
import { SchemaRendererComponent } from './schema-renderer.component';
import { DictionaryFormComponent } from './dictionary-form.component';
import { formForMode, attachDefinition, type Draft, type Entity, type StoredSchemaRecord } from './schema';
import { schemaSourceById } from './schema-source';
import { type JsonEngineBehaviorContext, type JsonEngineLookup } from './registry/source.types';
import type { RecycleAction, RowAction } from '../../shared/recycle-view/recycle-view.component';

type Editor = { action: string; target: Entity | null; schemaId: string; schema: string; baseline: string };
const unavailable = 'Действие сейчас недоступно. Обновите сведения и проверьте полномочия.';

/** One owner for list, profile, form, mutations and related views. Domain rules live in the source registration. */
@Component({ standalone: true, selector: 'app-json-engine', imports: [ResourceErrorComponent, NgComponentOutlet, NzModalModule, NzAlertModule, NzSpinModule, SchemaRendererComponent, DictionaryFormComponent], changeDetection: ChangeDetectionStrategy.OnPush, templateUrl: './json-engine.component.html', styleUrl: './json-engine.component.css' })
export class JsonEngineComponent extends ManagementBase {
    readonly schemaId = input.required<string>();
    readonly expectedSource = input<string>();
    readonly organizationId = input<string>();
    readonly parent = input<Entity | null>(null);
    readonly parentReady = input(false);
    readonly embedded = input(false);
    readonly ancestors = input<readonly string[]>([]);
    readonly self = JsonEngineComponent;
    readonly selected = signal<string | null>(null);
    readonly editor = signal<Editor | null>(null);
    readonly draft = signal<Draft>({});
    private readonly schemaRequest = computed(() => {
        return this.principal() ? schemaSourceById(this.schemaId(), this.sourceRegistry.schemaEvents()) : null;
    });
    readonly schemas = this.list<StoredSchemaRecord>(() => this.schemaRequest());
    private readonly record = computed(() => { const r = this.schemas.rows()[0]; return r ? attachDefinition(r, this.sourceRegistry.metadata) : null; });
    private readonly sourceKey = computed(() => this.record()?.schema.source ?? '');
    private readonly definition = computed(() => this.sourceRegistry.resolve(this.sourceKey(), this.context()));
    private readonly behavior = computed(() => this.definition()?.behavior);
    private readonly context = computed(() => this.sourceContext(this.organizationId()));
    readonly definitionAvailable = computed(() => !!this.schemaRequest() && (!this.schemas.ready() || !!this.record() && !!this.definition() && this.record()?.definition.scope === this.definition()?.metadata?.scope && !!this.engineSource(this.sourceKey(), undefined, this.organizationId())));
    readonly usable = computed(() => {
        const r = this.record();
        return r && r.id === this.schemaId().toLowerCase() && (!this.expectedSource() || r.schema.source === this.expectedSource()) && this.definition() && r.definition.scope === this.definition()?.metadata?.scope && this.engineSource(this.sourceKey(), undefined, this.organizationId()) && this.behavior() ? r : null;
    });
    readonly data = this.list<Entity>(() => this.usable() && !this.selected() ? this.engineSource(this.sourceKey(), undefined, this.organizationId()) : null);
    readonly detail = this.list<Entity>(() => { const id = this.selected(); return this.usable() && id ? this.engineSource(this.sourceKey(), id, this.organizationId()) : null; });
    readonly current = computed(() => this.selected() ? this.detail.rows().find(row => row.id === this.selected()) ?? null : null);
    private readonly baseContext = computed<JsonEngineBehaviorContext>(() => ({ ...this.context(), parent: this.parent(), parentReady: this.parentReady(), lookups: {} }));
    private readonly activeLookups = computed(() => this.usable() ? this.behavior()?.activeLookups?.(this.baseContext(), this.editor()?.action ?? null) ?? [] : []);
    // Registration creates only inactive connections; each lease is acquired on demand.
    private readonly lookupConnections = new Map([...new Set(this.sourceRegistry.list().flatMap(d => this.sourceRegistry.contexts(d.key).flatMap(c => c.behavior?.lookupKeys ?? [])))].map(key => [key, this.list<Entity>(() => this.activeLookups().includes(key) ? this.engineSource(key) : null)]));
    private readonly behaviorContext = computed<JsonEngineBehaviorContext>(() => {
        const lookups: Record<string, JsonEngineLookup> = {};
        for (const [key, store] of this.lookupConnections) if (this.activeLookups().includes(key)) lookups[key] = { rows: store.rows(), ready: store.ready(), busy: store.busy(), error: store.error() };
        return { ...this.baseContext(), lookups };
    });
    readonly lookupErrors = computed(() => Object.entries(this.behaviorContext().lookups).filter(([, store]) => !!store.error).map(([key, store]) => ({ key, error: store.error })));
    readonly optionsBusy = computed(() => Object.values(this.behaviorContext().lookups).some(s => s.busy || !s.ready));
    readonly options = computed(() => this.behavior()?.options?.(this.behaviorContext()) ?? {});
    readonly notice = computed(() => this.behavior()?.notice?.(this.behaviorContext()) ?? '');
    readonly entities = computed(() => this.data.rows().map(row => this.behavior()?.project(row, this.behaviorContext()) ?? row));
    readonly entity = computed(() => { const row = this.current(); return row ? this.behavior()?.project(row, this.behaviorContext()) ?? row : null; });
    readonly canCreate = computed(() => !!this.usable() && this.allowed('create') && !!this.behavior()?.canCreate(this.behaviorContext()));
    readonly dialog = computed(() => { const e = this.editor(); return e ? this.behavior()?.dialog(e.action, e.target, this.behaviorContext()) ?? null : null; });
    readonly formFields = computed(() => { const r = this.usable(), d = this.dialog(); return r && d?.mode ? formForMode(r.schema, r.definition, d.mode, d.hidden) : []; });
    private readonly rowById = computed(() => new Map(this.data.rows().map(row => [row.id, row])));
    constructor() {
        super();
        inject(DraftProtectionService).register(() => this.saving() || (!!this.editor() && JSON.stringify(this.draft()) !== this.editor()?.baseline), this.owner);
        this.owner.onDestroy(() => this.draft.set({}));
        effect(() => {
            this.schemaId(); this.organizationId(); this.expectedSource();
            untracked(() => { this.selected.set(null); this.editor.set(null); this.draft.set({}); this.success.set(''); this.formError.set(''); });
        });
        effect(() => {
            const r = this.usable();
            if (!r || this.schemas.unavailable() || this.data.unavailable() || this.detail.unavailable()) {
                this.editor.set(null); this.draft.set({}); this.formError.set('');
            }
        });
    }
    private allowed(action: string): boolean { return this.usable()?.schema.actions.includes(action) ?? false; }
    private target(id: string): Entity | undefined {
        if (this.selected()) return this.detail.ready() && !this.detail.error() ? this.detail.rows().find(row => row.id === id) : undefined;
        return this.data.ready() && !this.data.error() ? this.rowById().get(id) : undefined;
    }
    private availableActions(row: Entity): RowAction[] {
        return (this.behavior()?.actions(row, this.behaviorContext()) ?? []).filter(a => this.allowed(a.id));
    }
    readonly actionsFor = (item: Entity): RowAction[] => { const row = this.target(item.id); return row ? this.availableActions(row) : []; };
    readonly relationAllowed = (key: string) => {
        const parent = this.current();
        if (!parent || !this.usable()) return false;
        const relation = this.sourceRegistry.relation(this.sourceKey(), key, this.context(), parent.id);
        const linked = this.relationSchemaId(key);
        return !!relation && !!linked && ![...this.ancestors(), this.schemaId()].includes(linked);
    };
    private relationSchemaId(key: string): string | undefined {
        return this.usable()?.schema.profile.tabs.flatMap(tab => tab.blocks).find(block => block.kind === 'relation' && block.relation === key)?.schemaId;
    }
    relatedInputs(key: string): Record<string, unknown> | null {
        const parent = this.current();
        if (!parent || !this.relationAllowed(key)) return null;
        const related = this.sourceRegistry.relation(this.sourceKey(), key, this.context(), parent.id);
        return related ? { schemaId: this.relationSchemaId(key), expectedSource: related.key, organizationId: related.context.organizationId, parent, parentReady: this.detail.ready() && !this.detail.error(), embedded: true, ancestors: [...this.ancestors(), this.schemaId()] } : null;
    }
    openProfile(id: string): void { if (this.rowById().has(id) && !this.saving()) this.selected.set(id); }
    back(): void { if (!this.saving()) { this.close(); this.selected.set(null); } }
    refresh(): void { if (this.selected()) this.detail.reset(); else this.data.reset(); for (const key of this.activeLookups()) this.lookupConnections.get(key)?.reset(); }
    retryLookup(key: string): void { this.lookupConnections.get(key)?.retry(); }
    open(action: string, row: Entity | null = null): void {
        const r = this.usable(), behavior = this.behavior();
        if (this.saving() || !r || !behavior || (row ? !this.availableActions(row).some(a => a.id === action) : action !== 'create' || !this.canCreate())) return;
        if (!behavior.dialog(action, row, this.behaviorContext())) return;
        this.formError.set(''); this.success.set('');
        const draft = behavior.draft(row);
        this.draft.set(draft); this.editor.set({ action, target: row, schemaId: r.id, schema: JSON.stringify(r.schema), baseline: JSON.stringify(draft) });
    }
    action(event: RecycleAction): void { const row = this.target(event.row); if (row) this.open(event.action, row); }
    close(): void { if (!this.saving()) { this.editor.set(null); this.draft.set({}); this.formError.set(''); } }
    submit(): void {
        const e = this.editor(), r = this.usable(), behavior = this.behavior(), dialog = this.dialog();
        if (!e || !r || !behavior || !dialog || this.saving()) return;
        const row = e.target ? this.target(e.target.id) : null;
        if (r.id !== e.schemaId || JSON.stringify(r.schema) !== e.schema) { this.formError.set('Настройки формы изменились. Закройте её и откройте снова.'); return; }
        if (e.target ? !row || !this.availableActions(row).some(a => a.id === e.action) : !this.canCreate()) { this.formError.set(unavailable); return; }
        if (e.target && row) { const changed = behavior.checkTarget?.(e.action, e.target, row); if (changed) { this.formError.set(changed); return; } }
        const prepared = behavior.prepare(e.action, row ?? null, this.draft(), this.behaviorContext());
        if ('error' in prepared) { this.formError.set(prepared.error); return; }
        const source = this.sourceKey(), organizationId = this.organizationId(), schemaId = this.schemaId();
        this.mutateSource(source, e.action, e.target?.id, prepared.body, result => {
            if (source !== this.sourceKey() || organizationId !== this.organizationId() || schemaId !== this.schemaId()) return;
            this.editor.set(null); this.draft.set({});
            if (e.action === 'delete' && this.selected()) { this.selected.set(null); return; }
            if (this.selected()) this.detail.reset(); else {
                const id = e.target?.id ?? (result && typeof result === 'object' && 'id' in result && typeof result.id === 'string' ? result.id : undefined);
                if (id) this.data.refreshEntity(id); else this.data.reset();
            }
        }, dialog.success, organizationId);
    }
}
