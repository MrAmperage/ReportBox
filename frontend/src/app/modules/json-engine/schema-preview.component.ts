import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { SchemaRendererComponent } from './schema-renderer.component';
import { DictionaryFormComponent } from './dictionary-form.component';
import { draftList, draftText, fieldDefinition, formForMode, validateSchema, type Draft, type Entity, type FormMode, type SchemaRecord } from './schema';
import { previewFixture } from './preview-data';
import { JSON_ENGINE_SOURCE_REGISTRY } from './registry/source.providers';
import type { JsonEngineSourceRegistry } from './registry/source-registry';
import { passwordConfirmationMessage, passwordValidationMessage } from '../../services/authentication/login-validation';
import type { RecycleAction, RowAction } from '../../shared/recycle-view/recycle-view.component';

/** Each node has independent synthetic rows and editor state. No network dependencies. */
class PreviewState {
    readonly rows = signal<Entity[]>([]);
    readonly selectedId = signal<string | null>(null);
    readonly selected = computed(() => this.rows().find(r => r.id === this.selectedId()) ?? null);
    readonly editor = signal<{ id: string | null; mode: FormMode } | null>(null);
    readonly draft = signal<Draft>({});
    readonly error = signal('');
    readonly message = signal('');
    readonly fixture: ReturnType<typeof previewFixture>;
    readonly children = new Map<string, PreviewState>();
    readonly fields = computed(() => { const e = this.editor(); return e ? formForMode(this.record.schema, this.record.definition, e.mode) : []; });
    readonly relationAllowed = (key: string) => this.children.has(key);
    readonly actionsFor = (row: Entity): RowAction[] => {
        if (row['isSystem'] === true) return [];
        return this.record.schema.actions.filter(id => id !== 'create').map(id => ({ id, label: id === 'activity' ? (row['isActive'] === true ? 'Деактивировать' : 'Активировать') : this.record.definition.actions.find(a => a.key === id)?.label ?? id, danger: id === 'delete' || id === 'activity' && row['isActive'] === true }));
    };
    constructor(readonly record: SchemaRecord, records: readonly SchemaRecord[], registry: JsonEngineSourceRegistry, ancestors: ReadonlySet<string> = new Set()) {
        this.fixture = registry.get(record.schema.source, record.schema.scope)?.preview?.() ?? previewFixture(record.definition); this.rows.set(structuredClone(this.fixture.rows));
        const path = new Set([...ancestors, record.id]);
        if (path.size >= 8) return;
        for (const block of record.schema.profile.tabs.flatMap(tab => tab.blocks)) {
            if (block.kind !== 'relation' || !block.relation) continue;
            const relation = record.definition.relations.find(r=>r.key===block.relation);
            const linked = records.find(r => !!relation && r.id === block.schemaId && r.schema.source === relation.source && r.schema.scope === relation.scope);
            if (linked && !path.has(linked.id) && validateSchema(linked.schema, linked.definition)) this.children.set(block.relation, new PreviewState(linked, records, registry, path));
        }
    }
    get canCreate(): boolean { return this.record.schema.actions.includes('create'); }
    related(key: string): PreviewState | undefined { return this.children.get(key); }
    open(id: string): void { for (const child of this.children.values()) child.reset(); this.selectedId.set(id); this.message.set(''); }
    back(): void { this.selectedId.set(null); this.message.set(''); }
    reset(): void { this.rows.set(structuredClone(this.fixture.rows)); this.selectedId.set(null); this.close(); this.message.set(''); for (const child of this.children.values()) child.reset(); }
    edit(id: string | null, mode: FormMode): void {
        const row = this.rows().find(r => r.id === id);
        this.editor.set({ id, mode }); this.error.set(''); this.message.set('');
        const draft: Draft = {}; for (const f of this.record.definition.fields.filter(f => f.editable)) {
            const value = row?.[f.key];
            draft[f.key] = f.type === 'password' ? '' : f.type === 'multiselect' ? (Array.isArray(value) ? [...value] as string[] : []) : String(value ?? (f.type === 'timezone' ? 'UTC' : ''));
        }
        this.draft.set(draft);
    }
    close(): void { this.editor.set(null); this.draft.set({}); this.error.set(''); }
    action(event: RecycleAction): void {
        const row = this.rows().find(r => r.id === event.row); if (!row || !this.actionsFor(row).some(a => a.id === event.action)) return;
        if (event.action === 'edit') this.edit(row.id, 'edit');
        else if (event.action === 'password') this.edit(row.id, 'password');
        else if (event.action === 'activity') { this.rows.update(rows => rows.map(r => r.id === row.id ? { ...r, isActive: !r['isActive'] } : r)); this.message.set('Статус демонстрационной записи изменён.'); }
        else if (event.action === 'delete') { this.rows.update(rows => rows.filter(r => r.id !== row.id)); if (this.selectedId() === row.id) this.back(); this.message.set('Демонстрационная запись удалена.'); }
        else this.message.set('В предпросмотре эта операция не изменяет данные.');
    }
    save(): void {
        const e = this.editor(); if (!e) return; const d = this.draft();
        for (const f of this.fields()) {
            const m = fieldDefinition(this.record.definition, f.field); if (!m) continue;
            const text = draftText(d, f.field);
            if (m.required && !text.trim() && m.type !== 'multiselect') { this.error.set('Заполните обязательные поля.'); return; }
            if (m.type === 'password') { const message = passwordValidationMessage(text); if (message) { this.error.set(message); return; } }
            if (m.type !== 'password' && m.maxLength > 0 && Array.from(text).length > m.maxLength) { this.error.set('Проверьте длину полей.'); return; }
            if (m.type === 'reference' && !this.fixture.options[f.field]?.some(o => o.value === text)) { this.error.set('Выберите значение из списка.'); return; }
            if (m.type === 'multiselect' && draftList(d, f.field).some(v => !this.fixture.options[f.field]?.some(o => o.value === v))) { this.error.set('Проверьте выбранные значения.'); return; }
        }
        if (this.fields().some(f => f.field === 'confirmation')) { const message = passwordConfirmationMessage(draftText(d, 'password'), draftText(d, 'confirmation')); if (message) { this.error.set(message); return; } }
        if (e.mode !== 'password') {
            const values: Record<string, unknown> = {};
            for (const f of this.record.definition.fields.filter(f => f.editable && f.type !== 'password')) values[f.key] = f.type === 'multiselect' ? [...draftList(d, f.key)] : draftText(d, f.key);
            const now = new Date().toISOString();
            this.rows.update(rows => e.id ? rows.map(r => r.id === e.id ? this.fixture.project({ ...r, ...values, updatedAt: now }) : r) : [...rows, this.fixture.project({ id: crypto.randomUUID(), ...values, isActive: true, isSystem: false, createdAt: now, updatedAt: now })]);
        }
        this.close(); this.message.set('Изменения применены только к демонстрационным данным.');
    }
}
@Component({
    selector: 'app-schema-preview', standalone: true, imports: [NgTemplateOutlet, NzButtonModule, NzAlertModule, SchemaRendererComponent, DictionaryFormComponent], changeDetection: ChangeDetectionStrategy.OnPush,
    template: `<ng-container *ngTemplateOutlet="tree;context:{$implicit:root()}"/>
    <ng-template #tree let-node>
        @if(node.message()){<nz-alert class="notice" nzType="success" nzShowIcon [nzMessage]="node.message()"/>}
        @if(node.editor()){
            <div class="preview-form"><app-dictionary-form [fields]="node.fields()" [definition]="node.record.definition" [draft]="node.draft()" [options]="node.fixture.options" (changed)="node.draft.set($event)"/>
                @if(node.error()){<nz-alert nzType="error" nzShowIcon [nzMessage]="node.error()"/>}
                <div class="controls"><button nz-button (click)="node.close()">Отмена</button><button nz-button nzType="primary" (click)="node.save()">Сохранить пример</button></div>
            </div>
        }@else{
            <app-schema-renderer [schema]="node.record.schema" [definition]="node.record.definition" [rows]="node.rows()" [entity]="node.selected()" [profile]="node.selectedId() !== null" [ready]="true" [canCreate]="node.canCreate" [actionsFor]="node.actionsFor" [relationAllowed]="node.relationAllowed" [relationTemplate]="relation" (open)="node.open($event)" (back)="node.back()" (create)="node.edit(null,'create')" (action)="node.action($event)" (refresh)="node.reset()"/>
            <ng-template #relation let-key>@if(node.related(key);as linked){<ng-container *ngTemplateOutlet="tree;context:{$implicit:linked}"/>}</ng-template>
        }
    </ng-template>`, styles: [`:host{display:block;margin-top:16px;min-width:0}.preview-form{max-width:560px;display:grid;gap:16px;margin:auto}.controls{display:flex;justify-content:flex-end;gap:8px}.notice{margin-bottom:12px}`]
})
export class SchemaPreviewComponent {
    readonly record = input.required<SchemaRecord>();
    readonly records = input.required<readonly SchemaRecord[]>();
    private readonly registry = inject(JSON_ENGINE_SOURCE_REGISTRY);
    readonly root = computed(() => new PreviewState(this.record(), this.records(), this.registry));
}
