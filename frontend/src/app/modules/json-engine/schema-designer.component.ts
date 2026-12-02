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
import { SchemaPreviewComponent } from './schema-preview.component';
import { displayable, validateSchema, type Block, type Column, type DirectorySchema, type DisplayField, type SchemaRecord, type Tab } from './schema';
const url = '/api/json-engine/schemas';
const copy = <T>(v: T): T => structuredClone(v);
@Component({ selector: 'app-schema-designer', standalone: true, changeDetection: ChangeDetectionStrategy.OnPush, imports: [NgTemplateOutlet, FormsModule, NzButtonModule, NzInputModule, NzSelectModule, NzSwitchModule, NzTabsModule, NzModalModule, NzAlertModule, NzSpinModule, SchemaPreviewComponent], templateUrl: './schema-designer.component.html', styleUrl: './schema-designer.component.css' })
export class SchemaDesignerComponent extends ManagementBase {
    readonly records = this.list<SchemaRecord>(() => this.has('jsonengine.manage') ? { url, events: ['jsonengine.schema.updated'], entityReads: true } : null);
    readonly selected = signal<SchemaRecord | null>(null);
    readonly draft = signal<DirectorySchema | null>(null);
    readonly baseline = signal('');
    readonly raw = signal('');
    readonly rawError = signal(false);
    readonly dirty = computed(() => this.rawError() || JSON.stringify(this.draft()) !== this.baseline());
    readonly valid = computed(() => { const r = this.selected(), d = this.draft(); return !!r && !!d && !this.rawError() && validateSchema(d, r.definition); });
    readonly conflict = computed(() => { const s = this.selected(); return !!s && this.records.rows().some(r => r.id === s.id && r.revision > s.revision); });
    readonly lookup = signal('');
    readonly visible = computed(() => this.records.rows().filter(r => `${r.code} ${r.schema.title}`.toLocaleLowerCase('ru').includes(this.lookup().toLocaleLowerCase('ru'))));
    readonly profileTab = signal(0);
    readonly activeTab = computed(() => this.draft()?.profile.tabs[this.profileTab()] ?? this.draft()?.profile.tabs[0]);
    readonly canDisplay = displayable;
    readonly preview = signal<SchemaRecord | null>(null);
    readonly previewRecords = signal<SchemaRecord[]>([]);
    readonly confirmReset = signal(false);
    readonly confirmDiscard = signal(false);
    constructor() {
        super(); effect(() => {
            const rows = this.records.rows(); untracked(() => {
                const current = this.selected(); if (!current && rows.length)
                    this.load(rows[0]);
                else if (current && !this.dirty()) {
                    const latest = rows.find(r => r.id === current.id);
                    if (latest && latest.revision > current.revision)
                        this.load(latest);
                }
            });
        });
    }
    load(record: SchemaRecord): void { this.selected.set(record); const d = copy(record.schema); this.draft.set(d); this.baseline.set(JSON.stringify(d)); this.raw.set(JSON.stringify(d, null, 4)); this.rawError.set(false); this.profileTab.set(0); this.formError.set(''); }
    select(record: SchemaRecord): void {
        if (this.saving() || this.selected()?.id === record.id)
            return; if (this.dirty()) {
                this.formError.set('Сохраните изменения или отмените их перед выбором другой схемы.');
                return;
            } this.load(record);
    }
    reload(): void {
        if (this.saving()) return;
        const current = this.records.rows().find(r => r.id === this.selected()?.id); if (current)
            this.load(current); this.records.reset(); this.confirmDiscard.set(false);
    }
    touch(): void {
        const d = this.draft(); if (!d)
            return; const next = copy(d); this.draft.set(next); this.raw.set(JSON.stringify(next, null, 4)); this.rawError.set(false); this.formError.set('');
    }
    parse(value: string): void {
        if (this.saving()) return;
        this.raw.set(value); try {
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
            }
    }
    move<T>(items: T[], index: number, delta: number): void {
        const next = index + delta; if (next < 0 || next >= items.length)
            return;[items[index], items[next]] = [items[next], items[index]]; this.touch();
    }
    remove<T>(items: T[], index: number): void { items.splice(index, 1); this.touch(); }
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
                block.fields = [];
                block.label = d.relations[0]?.label ?? 'Связанный справочник';
            }
        else {
            delete block.relation;
            const f = d.fields.find(displayable);
            if (!f) return;
            block.fields = [{ field: f.key, label: f.label }];
            block.columns = 2;
            block.label = 'Основные сведения';
        } this.touch();
    }
    setValues(values: string[], next: string[]): void { values.splice(0, values.length, ...next); this.touch(); }
    save(): void {
        const r = this.selected(), d = this.draft(); if (!r || !d || !this.valid() || this.conflict() || this.saving())
            return; {
            const submitted = copy(d);
            const raw = this.raw();
            this.mutate(this.http.put<SchemaRecord>(`${url}/${r.id}`, { revision: r.revision, schema: submitted }), v => {
                const record = v as SchemaRecord;
                const latest = this.draft();
                if (JSON.stringify(latest) === JSON.stringify(submitted) && this.raw() === raw) {
                    this.load(record);
                } else {
                    this.selected.set(record);
                    this.baseline.set(JSON.stringify(record.schema));
                }
                this.records.refreshEntity(record.id);
            }, 'Схема сохранена.');
        }
    }
    reset(): void {
        const r = this.selected(); if (!r || this.saving() || this.conflict())
            return; this.confirmReset.set(false); this.mutate(this.http.post<SchemaRecord>(`${url}/${r.id}/reset`, { revision: r.revision }), v => { const record = v as SchemaRecord; this.load(record); this.records.refreshEntity(record.id); }, 'Исходная схема восстановлена.');
    }
    showPreview(): void {
        const record = this.selected(), schema = this.draft(); if (!record || !schema || !this.valid()) return;
        const current = copy({ ...record, schema });
        this.previewRecords.set(copy(this.records.rows().map(r => r.code === current.code ? current : r)));
        this.preview.set(current);
    }
}
