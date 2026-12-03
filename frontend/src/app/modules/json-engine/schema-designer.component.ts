import { moveItem, removeItem } from '../../shared/collections/ordered-collection';
import { ResourceErrorComponent } from '../../shared/resource-error/resource-error.component';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { DraftProtectionService } from '../../services/drafts/draft-protection.service';
import { ManagementBase } from '../management/management-base';

import { SchemaPreviewComponent } from './schema-preview.component';
import { displayable, validateSchema, attachDefinition, type Block, type Column, type DictionarySchema, type DisplayField, type SchemaRecord, type StoredSchemaRecord, type Tab } from './schema';
const url = '/api/schemas';
const copy = <T>(v: T): T => structuredClone(v);
@Component({ selector: 'app-schema-designer', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [ResourceErrorComponent, NgTemplateOutlet, FormsModule, NzButtonModule, NzInputModule, NzSelectModule, NzSwitchModule, NzTabsModule, NzModalModule, NzAlertModule, NzSpinModule, SchemaPreviewComponent], templateUrl: './schema-designer.component.html', styleUrl: './schema-designer.component.css' })
export class SchemaDesignerComponent extends ManagementBase {
    readonly records = this.list<StoredSchemaRecord>(() => this.has('schema.manage') ? { url, events: ['schema.changed'], entityReads: true } : null);
    readonly sources = computed(() => this.sourceRegistry.list().flatMap(d => d.metadata ? [d.metadata] : []));
    readonly schemaRecords = computed(() => this.records.rows().flatMap(r => {const view = attachDefinition(r,this.sourceRegistry.metadata,true);return view ? [view] : [];}));
    readonly newSource = signal('');
    readonly newScope = signal<'default' | 'organization'>('default');
    readonly hasOrganizationContext = computed(() => this.sourceRegistry.contexts(this.newSource()).length > 1);
    selectSource(key: string): void { this.newSource.set(key); this.newScope.set('default'); }
    readonly nameDraft = signal('');
    readonly selected = signal<SchemaRecord | null>(null);
    readonly draft = signal<DictionarySchema | null>(null);
    readonly baseline = signal('');
    readonly baselineRaw = signal('');
    readonly raw = signal('');
    readonly rawError = signal(false);
    readonly dirty = computed(() => !!this.selected() && (this.rawError() && this.raw() !== this.baselineRaw() || JSON.stringify([this.nameDraft(), this.draft()]) !== this.baseline()));
    readonly valid = computed(() => { const r = this.selected(), d = this.draft(); return !!r && !!d && !!this.nameDraft().trim() && Array.from(this.nameDraft().trim()).length <= 200 && !this.nameDraft().includes('\0') && !this.rawError() && validateSchema(d, r.definition) && d.profile.tabs.every(t => t.blocks.every(b => b.kind !== 'relation' || this.relatedSchemas(b.relation).some(v => v.id === b.schemaId))); });
    readonly lookup = signal('');
    readonly visible = computed(() => this.schemaRecords().filter(r => `${r.name} ${r.schema.title}`.toLocaleLowerCase('ru').includes(this.lookup().toLocaleLowerCase('ru'))));
    readonly profileTab = signal(0);
    readonly activeTab = computed<Tab | undefined>(() => this.draft()?.profile.tabs[this.profileTab()] ?? this.draft()?.profile.tabs[0]);
    readonly canDisplay = displayable;
    readonly preview = signal<SchemaRecord | null>(null);
    readonly previewRecords = signal<SchemaRecord[]>([]);
    readonly confirmDelete = signal(false);
    readonly confirmDiscard = signal(false);
    constructor() {
        super();
        inject(DraftProtectionService).register(() => this.dirty() || this.saving(), this.owner);
        effect(() => {
            const rows = this.schemaRecords(); untracked(() => {
                const current = this.selected();
                if (current?.id && !this.dirty() && !this.saving()) {
                    const latest = rows.find(r => r.id === current.id);
                    if (latest && latest.updatedAt > current.updatedAt) this.load(latest);
                }
            });
        });
    }
    load(record: SchemaRecord): void { this.selected.set(record); this.nameDraft.set(record.name); const d = copy(record.schema); this.draft.set(d); this.baseline.set(JSON.stringify([record.name, d])); this.raw.set(JSON.stringify(record.invalidDocument ?? d, null, 4)); this.baselineRaw.set(this.raw()); this.rawError.set(record.invalidDocument !== undefined); this.profileTab.set(0); this.formError.set(''); }
    beginCreate(): void {
        if (this.saving() || this.dirty()) { this.formError.set('Сохраните изменения или отмените их перед созданием новой схемы.'); return; }
        const definition = this.sourceRegistry.metadata(this.newSource(), this.newScope() === 'organization' ? 'organization' : undefined);
        if (!definition) return;
        const schema: DictionarySchema = {type:'dictionary', source:definition.code, ...(definition.scope ? {scope:definition.scope} : {}), title:'', columns:[], search:[], filters:[], profile:{titleField:'',tabs:[]}, form:[], actions:[]};
        this.load({id:'', name:'', schema, definition, createdAt:'', updatedAt:''});
        this.baseline.set(''); this.success.set('');
    }
    relatedSchemas(key: string | undefined): readonly SchemaRecord[] {
        const relation = this.selected()?.definition.relations.find(r=>r.key===key);
        return this.schemaRecords().filter(r => !!relation && r.invalidDocument === undefined && r.schema.source === relation.source && r.schema.scope === relation.scope && r.id !== this.selected()?.id);
    }
    changeRelation(block: Block, key: string): void { block.relation = key; delete block.schemaId; this.touch(); }
    select(record: SchemaRecord): void {
        if (this.saving() || this.selected()?.id === record.id)
            return; if (this.dirty()) {
                this.formError.set('Сохраните изменения или отмените их перед выбором другой схемы.');
                return;
            } this.load(record);
    }
    reload(): void {
        if (this.saving()) return;
        const current = this.schemaRecords().find(r => r.id === this.selected()?.id); if (current) this.load(current);
        else { this.selected.set(null); this.draft.set(null); this.nameDraft.set(''); this.raw.set(''); this.rawError.set(false); this.baseline.set(''); this.formError.set(''); }
        this.records.reset(); this.confirmDiscard.set(false);
    }
    touch(): void {
        const d = this.draft(); if (!d)
            return; const next = copy(d); this.draft.set(next); this.raw.set(JSON.stringify(next, null, 4)); this.rawError.set(false); this.formError.set('');
    }
    parse(value: string): void {
        if (this.saving()) return;
        this.raw.set(value); try {
            const next = JSON.parse(value) as DictionarySchema;
            const r = this.selected();
            if (!r || !validateSchema(next, r.definition))
                throw new Error();
            this.draft.set(next);
            this.rawError.set(false);
            this.profileTab.set(0);
        }
            catch {
                this.rawError.set(true);
            }
    }
    move<T>(items: T[], index: number, delta: number): void {
        if (moveItem(items, index, delta)) this.touch();
    }
    remove<T>(items: T[], index: number): void {
        if (removeItem(items, index)) this.touch();
    }
    usedColumn(key: string): boolean { return this.draft()?.columns.some(c => c.field === key) ?? false; }
    previousTab(): number { return Math.max(0, this.profileTab() - 1); }
    nextTab(): number { return Math.min((this.draft()?.profile.tabs.length ?? 1) - 1, this.profileTab() + 1); }
    addColumn(): void {
        const d = this.draft(), r = this.selected(); if (!d || !r)
            return; const f = r.definition.fields.find(v => displayable(v) && !d.columns.some(c => c.field === v.key)); if (f) {
                d.columns.push({ field: f.key, label: f.label, width: 180, sortable: true });
                this.touch();
            }
    }
    changeColumn(column: Column, key: string): void {
        const f = this.selected()?.definition.fields.find(v => v.key === key); if (f) {
            column.field = key;
            column.label = f.label;
            this.touch();
        }
    }
    addField(items: DisplayField[], editable = false): void {
        const f = this.selected()?.definition.fields.find(v => (editable ? v.editable : displayable(v)) && !items.some(c => c.field === v.key)); if (f) {
            items.push({ field: f.key, label: f.label });
            this.touch();
        }
    }
    changeField(field: DisplayField, key: string): void {
        const f = this.selected()?.definition.fields.find(v => v.key === key); if (f) {
            field.field = key;
            field.label = f.label;
            this.touch();
        }
    }
    addTab(): void {
        const d = this.draft(); if (!d)
            return; const tab: Tab = { id: crypto.randomUUID(), label: 'Новая вкладка', blocks: [] }; d.profile.tabs.push(tab); this.addBlock(tab); this.profileTab.set(d.profile.tabs.length - 1);
    }
    addBlock(tab: Tab): void {
        const f = this.selected()?.definition.fields.find(displayable); if (!f)
            return; tab.blocks.push({ kind: 'fields', label: 'Основные сведения', columns: 2, fields: [{ field: f.key, label: f.label }] }); this.touch();
    }
    changeBlock(block: Block, kind: 'fields' | 'relation'): void {
        const d = this.selected()?.definition; if (!d)
            return; if (kind === 'relation' && !d.relations.length) return; block.kind = kind; if (kind === 'relation') {
                block.relation = d.relations[0]?.key;
                delete block.schemaId;
                block.fields = [];
                block.label = d.relations[0]?.label ?? 'Связанный справочник';
            }
        else {
            delete block.relation; delete block.schemaId;
            const f = d.fields.find(displayable);
            if (!f) return;
            block.fields = [{ field: f.key, label: f.label }];
            block.columns = 2;
            block.label = 'Основные сведения';
        } this.touch();
    }
    setValues(values: string[], next: string[]): void { values.splice(0, values.length, ...next); this.touch(); }
    save(): void {
        const r = this.selected(), d = this.draft(); if (!r || !d || !this.valid() || this.saving()) return;
        const name = this.nameDraft().trim(), schema = copy(d), raw = this.raw();
        const request = r.id ? this.http.put<StoredSchemaRecord>(`${url}/${r.id}`, {name,schema}) : this.http.post<StoredSchemaRecord>(url, {name,schema});
        this.mutate(request, v => {
            const record = attachDefinition(v as StoredSchemaRecord,this.sourceRegistry.metadata);
            if (!record) {this.records.reset();return;}
            if (JSON.stringify(this.draft()) === JSON.stringify(schema) && this.nameDraft().trim() === name && this.raw() === raw) this.load(record);
            else {this.selected.set(record);this.baseline.set(JSON.stringify([record.name,record.schema]));this.baselineRaw.set(JSON.stringify(record.schema,null,4));}
            this.records.refreshEntity(record.id);
        }, 'Схема сохранена.');
    }
    removeSchema(): void {
        const r = this.selected(); if (!r?.id || this.saving()) return;
        this.confirmDelete.set(false);
        this.mutate(this.http.delete(`${url}/${r.id}`), () => {
            this.selected.set(null); this.draft.set(null); this.nameDraft.set(''); this.raw.set(''); this.rawError.set(false); this.baseline.set(''); this.records.refreshEntity(r.id);
        }, 'Схема удалена.');
    }
    showPreview(): void {
        const record = this.selected(), schema = this.draft(); if (!record || !schema || !this.valid()) return;
        const current = copy({ ...record, id: record.id || crypto.randomUUID(), name: this.nameDraft(), schema });
        this.previewRecords.set(copy(this.schemaRecords().filter(r=>r.invalidDocument===undefined || r.id===current.id).map(r => r.id === current.id ? current : r)));
        this.preview.set(current);
    }
}
