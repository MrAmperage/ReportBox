import { ChangeDetectionStrategy, Component, computed, effect, signal, untracked } from '@angular/core';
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
import { ManagementBase } from '../management/management-base';
import { SchemaRendererComponent } from './schema-renderer.component';
import { DirectoryFormComponent } from './directory-form.component';
import { RecycleViewComponent, type RecycleAction, type RowAction } from '../../shared/recycle-view/recycle-view.component';
import { validateSchema, type Block, type Column, type DirectorySchema, type DisplayField, type Draft, type Entity, type SchemaRecord, type Tab } from './schema';
import { organizationSamples, sampleAdmins } from './organization-preview';
const url = '/api/json-engine/schemas';
const copy = <T>(v: T): T => structuredClone(v);
@Component({ selector: 'app-schema-designer', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [NgTemplateOutlet, FormsModule, NzButtonModule, NzInputModule, NzSelectModule, NzSwitchModule, NzTabsModule, NzModalModule, NzAlertModule, NzSpinModule, SchemaRendererComponent, DirectoryFormComponent, RecycleViewComponent], templateUrl: './schema-designer.component.html', styleUrl: './schema-designer.component.css' })
export class SchemaDesignerComponent extends ManagementBase {
    readonly records = this.list<SchemaRecord>(() => this.has('jsonengine.manage') ? { url, events: ['jsonengine.schema.updated'], entityReads: true } : null);
    readonly selected = signal<SchemaRecord | null>(null);
    readonly draft = signal<DirectorySchema | null>(null);
    readonly baseline = signal('');
    readonly raw = signal('');
    readonly rawError = signal(false);
    readonly dirty = computed(() => this.rawError() || JSON.stringify(this.draft()) !== this.baseline());
    readonly valid = computed(() => { const r = this.selected(), d = this.draft(); return !!r && !!d && !this.rawError() && validateSchema(d, r.definition); });
    readonly conflict = computed(() => { const s = this.selected(); return !!s && this.records.rows().some(r => r.id === s.id && r.revision !== s.revision); });
    readonly lookup = signal('');
    readonly visible = computed(() => this.records.rows().filter(r => `${r.code} ${r.schema.title}`.toLocaleLowerCase('ru').includes(this.lookup().toLocaleLowerCase('ru'))));
    readonly profileTab = signal(0);
    readonly activeTab = computed(() => this.draft()?.profile.tabs[this.profileTab()] ?? this.draft()?.profile.tabs[0]);
    readonly sampleAdmins = sampleAdmins;
    readonly preview = signal(false);
    readonly previewRows = signal<Entity[]>([]);
    readonly previewSelected = signal<Entity | null>(null);
    readonly previewEditing = signal(false);
    readonly previewDraft = signal<Draft>({});
    readonly previewTarget = signal<string | null>(null);
    readonly confirmReset = signal(false);
    readonly confirmDiscard = signal(false);
    constructor() { super(); effect(() => { const rows = this.records.rows(); untracked(() => { const current = this.selected(); if (!current && rows.length)
        this.load(rows[0]);
    else if (current && !this.dirty()) {
        const latest = rows.find(r => r.id === current.id);
        if (latest && latest.revision !== current.revision)
            this.load(latest);
    } }); }); }
    load(record: SchemaRecord): void { this.selected.set(record); const d = copy(record.schema); this.draft.set(d); this.baseline.set(JSON.stringify(d)); this.raw.set(JSON.stringify(d, null, 4)); this.rawError.set(false); this.profileTab.set(0); this.formError.set(''); }
    select(record: SchemaRecord): void { if (this.saving() || this.selected()?.id === record.id)
        return; if (this.dirty()) {
        this.formError.set('Сохраните изменения или отмените их перед выбором другой схемы.');
        return;
    } this.load(record); }
    reload(): void { const current = this.records.rows().find(r => r.id === this.selected()?.id); if (current)
        this.load(current); this.records.reset(); this.confirmDiscard.set(false); }
    touch(): void { const d = this.draft(); if (!d)
        return; const next = copy(d); this.draft.set(next); this.raw.set(JSON.stringify(next, null, 4)); this.rawError.set(false); this.formError.set(''); }
    parse(value: string): void { this.raw.set(value); try {
        const next = JSON.parse(value) as DirectorySchema;
        const r = this.selected();
        if (!r || !validateSchema(next, r.definition))
            throw new Error();
        this.draft.set(next);
        this.rawError.set(false);
        this.profileTab.set(0);
    }
    catch {
        this.rawError.set(true);
    } }
    move<T>(items: T[], index: number, delta: number): void { const next = index + delta; if (next < 0 || next >= items.length)
        return; [items[index], items[next]] = [items[next], items[index]]; this.touch(); }
    remove<T>(items: T[], index: number): void { items.splice(index, 1); this.touch(); }
    usedColumn(key: string): boolean { return this.draft()?.columns.some(c => c.field === key) ?? false; }
    previousTab(): number { return Math.max(0, this.profileTab() - 1); }
    nextTab(): number { return Math.min((this.draft()?.profile.tabs.length ?? 1) - 1, this.profileTab() + 1); }
    addColumn(): void { const d = this.draft(), r = this.selected(); if (!d || !r)
        return; const f = r.definition.fields.find(v => !d.columns.some(c => c.field === v.key)); if (f) {
        d.columns.push({ field: f.key, label: f.label, width: 180, sortable: true });
        this.touch();
    } }
    changeColumn(column: Column, key: string): void { const f = this.selected()?.definition.fields.find(v => v.key === key); if (f) {
        column.field = key;
        column.label = f.label;
        this.touch();
    } }
    addField(items: DisplayField[], editable = false): void { const f = this.selected()?.definition.fields.find(v => (!editable || v.editable) && !items.some(c => c.field === v.key)); if (f) {
        items.push({ field: f.key, label: f.label });
        this.touch();
    } }
    changeField(field: DisplayField, key: string): void { const f = this.selected()?.definition.fields.find(v => v.key === key); if (f) {
        field.field = key;
        field.label = f.label;
        this.touch();
    } }
    addTab(): void { const d = this.draft(); if (!d)
        return; const tab: Tab = { id: crypto.randomUUID(), label: 'Новая вкладка', blocks: [] }; d.profile.tabs.push(tab); this.addBlock(tab); this.profileTab.set(d.profile.tabs.length - 1); }
    addBlock(tab: Tab): void { const f = this.selected()?.definition.fields[0]; if (!f)
        return; tab.blocks.push({ kind: 'fields', label: 'Основные сведения', columns: 2, fields: [{ field: f.key, label: f.label }] }); this.touch(); }
    changeBlock(block: Block, kind: 'fields' | 'relation'): void { const d = this.selected()?.definition; if (!d)
        return; block.kind = kind; if (kind === 'relation') {
        block.relation = d.relations[0]?.key;
        block.fields = [];
        block.label = d.relations[0]?.label ?? 'Связанный справочник';
    }
    else {
        delete block.relation;
        const f = d.fields[0];
        block.fields = [{ field: f.key, label: f.label }];
        block.columns = 2;
        block.label = 'Основные сведения';
    } this.touch(); }
    setValues(values: string[], next: string[]): void { values.splice(0, values.length, ...next); this.touch(); }
    save(): void { const r = this.selected(), d = this.draft(); if (!r || !d || !this.valid() || this.conflict() || this.saving())
        return; this.mutate(this.http.put<SchemaRecord>(`${url}/${r.id}`, { revision: r.revision, schema: d }), v => { const record = v as SchemaRecord; this.load(record); this.records.refreshEntity(record.id); }, 'Схема сохранена.'); }
    reset(): void { const r = this.selected(); if (!r || this.saving())
        return; this.confirmReset.set(false); this.mutate(this.http.post<SchemaRecord>(`${url}/${r.id}/reset`, { revision: r.revision }), v => { const record = v as SchemaRecord; this.load(record); this.records.refreshEntity(record.id); }, 'Исходная схема восстановлена.'); }
    showPreview(): void { if (!this.valid())
        return; this.previewRows.set(copy(organizationSamples)); this.previewSelected.set(null); this.previewEditing.set(false); this.preview.set(true); }
    previewOpen(id: string): void { this.previewSelected.set(this.previewRows().find(r => r.id === id) ?? null); }
    readonly previewRelations = () => true;
    readonly previewActions = (row: Entity): RowAction[] => { const a: RowAction[] = []; if (this.draft()?.actions.includes('edit'))
        a.push({ id: 'edit', label: 'Редактировать' }); if (this.draft()?.actions.includes('activity'))
        a.push({ id: 'activity', label: row['isActive'] === true ? 'Деактивировать' : 'Активировать' }); return a; };
    previewEdit(id: string | null): void { const row = this.previewRows().find(r => r.id === id); this.previewTarget.set(id); this.previewDraft.set(Object.fromEntries((this.selected()?.definition.fields ?? []).filter(f => f.editable).map(f => [f.key, String(row?.[f.key] ?? (f.type === 'timezone' ? 'UTC' : ''))]))); this.previewEditing.set(true); }
    previewAction(e: RecycleAction): void { if (e.action === 'edit')
        this.previewEdit(e.row); if (e.action === 'activity') {
        this.previewRows.update(rows => rows.map(r => r.id === e.row ? { ...r, isActive: !r['isActive'] } : r));
        if (this.previewSelected()?.id === e.row)
            this.previewOpen(e.row);
    } }
    previewSave(): void { const id = this.previewTarget(), d = this.previewDraft(); if (this.selected()?.definition.fields.some(f => f.editable && f.required && !d[f.key]?.trim()))
        return; this.previewRows.update(rows => id ? rows.map(r => r.id === id ? { ...r, ...d } : r) : [...rows, { ...d, id: crypto.randomUUID(), isActive: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }]); if (id && this.previewSelected()?.id === id)
        this.previewOpen(id); this.previewEditing.set(false); }
}
