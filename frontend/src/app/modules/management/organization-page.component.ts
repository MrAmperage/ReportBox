import { ChangeDetectionStrategy, Component, computed, effect, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { ManagementBase } from './management-base';
import { AccountsPageComponent } from './accounts-page.component';
import { changedId, type Organization } from './management.types';
import { SchemaRendererComponent } from '../json-engine/schema-renderer.component';
import { DirectoryFormComponent } from '../json-engine/directory-form.component';
import { draftText, validateSchema, type Draft, type Entity, type SchemaRecord } from '../json-engine/schema';
import { schemaSource } from '../json-engine/schema-source';
import { directorySources } from '../json-engine/directory-sources';
import type { RecycleAction, RowAction } from '../../shared/recycle-view/recycle-view.component';
type Editor = {
    kind: 'create' | 'edit' | 'activity';
    target?: Organization;
};
@Component({ standalone: true, selector: 'app-organizations-page', imports: [NzButtonModule, NzModalModule, NzAlertModule, NzSpinModule, AccountsPageComponent, SchemaRendererComponent, DirectoryFormComponent], changeDetection: ChangeDetectionStrategy.OnPush, styleUrl: './management.css', templateUrl: './organization-page.component.html' })
export class OrganizationPageComponent extends ManagementBase {
    readonly schemas = this.list<SchemaRecord>(() => this.directorySource('organizations') ? schemaSource('organizations') : null);
    readonly record = computed(() => this.schemas.rows().find(r => r.code === 'organizations'));
    readonly usable = computed(() => { const r = this.record(); return r && directorySources.matchesDefinition('organizations', r.definition) && validateSchema(r.schema, r.definition) ? r : null; });
    readonly selected = signal<string | null>(null);
    readonly data = this.list<Organization>(() => this.usable() && !this.selected() ? this.directorySource('organizations') : null);
    readonly detail = this.list<Organization>(() => { const selected = this.selected(); return this.usable() && selected ? this.directorySource('organizations', selected) : null; });
    readonly current = computed(() => this.selected() ? this.detail.rows().find(o => o.id === this.selected()) ?? null : null);
    readonly entities = computed<Entity[]>(() => this.data.rows().map(o => ({ ...o })));
    readonly entity = computed<Entity | null>(() => { const o = this.current(); return o ? { ...o } : null; });
    readonly editor = signal<Editor | null>(null);
    readonly draft = signal<Draft>({});
    readonly canCreate = computed(() => this.has('enterprise.create') && this.allowed('create'));
    constructor() { super(); effect(() => { if (this.schemas.unavailable() || this.data.unavailable() || this.detail.unavailable()) { this.editor.set(null); this.draft.set({}); this.formError.set(''); } }); }
    readonly relationAllowed = (key: string) => {
        const item = this.current();
        return !!item && !!directorySources.relation('organizations', key, this.sourceContext(), item.id);
    };
    allowed(action: string): boolean { return this.usable()?.schema.actions.includes(action) ?? false; }
    readonly actionsFor = (item: Entity): RowAction[] => {
        const a: RowAction[] = []; if (this.selected() && !this.detail.ready()) return a; if (this.allowed('edit') && this.has('enterprise.update'))
            a.push({ id: 'edit', label: 'Редактировать' }); if (this.allowed('activity') && this.has(item['isActive'] === true ? 'enterprise.deactivate' : 'enterprise.activate'))
            a.push({ id: 'activity', label: item['isActive'] === true ? 'Деактивировать' : 'Активировать', danger: item['isActive'] === true }); return a;
    };
    openProfile(id: string): void {
        const o = this.data.rows().find(v => v.id === id); if (o)
            this.selected.set(o.id);
    }
    refresh(): void {
        if (this.selected())
            this.detail.reset();
        else
            this.data.reset();
    }
    openEditor(target?: Organization): void {
        if (target ? (!this.allowed('edit') || !this.has('enterprise.update')) : !this.canCreate())
            return; this.formError.set(''); this.success.set(''); this.draft.set({ name: target?.name ?? '', description: target?.description ?? '', timezone: target?.timezone ?? 'UTC' }); this.editor.set({ kind: target ? 'edit' : 'create', target });
    }
    action(e: RecycleAction): void {
        if (this.selected() && !this.detail.ready()) return; const target = this.selected() ? this.current() : this.data.rows().find(o => o.id === e.row); if (!target || target.id !== e.row || this.saving())
            return; if (e.action === 'edit')
            this.openEditor(target);
        else if (e.action === 'activity' && this.allowed('activity') && this.has(target.isActive ? 'enterprise.deactivate' : 'enterprise.activate')) {
            this.formError.set('');
            this.success.set('');
            this.editor.set({ kind: 'activity', target });
        }
    }
    close(): void {
        if (!this.saving()) {
            this.editor.set(null);
            this.formError.set('');
        }
    }
    submit(): void {
        const e = this.editor();
        if (!e || this.saving())
            return;
        const current = e.target ? (this.selected() ? (this.detail.ready() ? this.current() : null) : (this.data.ready() && !this.data.error() ? this.data.rows().find(o => o.id === e.target?.id) : undefined)) : null;
        if (e.target && (!current || current.id !== e.target.id || (e.kind === 'activity' && current.isActive !== e.target.isActive))) {
            this.formError.set('Запись изменилась или недоступна. Закройте форму и проверьте актуальные сведения.');
            return;
        }
        const finish = (result: unknown) => {
            this.editor.set(null); if (this.selected())
                this.detail.reset();
            else {
                const id = e.target?.id ?? changedId(result);
                if (id)
                    this.data.refreshEntity(id);
                else
                    this.data.reset();
            }
        };
        if (e.kind === 'activity' && e.target) {
            if (!this.allowed('activity') || !this.has(e.target.isActive ? 'enterprise.deactivate' : 'enterprise.activate'))
                return;
            this.mutateDirectory('organizations', 'activity', e.target.id, { isActive: !e.target.isActive }, finish, e.target.isActive ? 'Организация деактивирована.' : 'Организация активирована.');
            return;
        }
        if (e.target ? (!this.allowed('edit') || !this.has('enterprise.update')) : !this.canCreate())
            return;
        const d = this.draft(), name = draftText(d, 'name').trim(), description = draftText(d, 'description').trim(), timezone = draftText(d, 'timezone');
        if (!name || Array.from(name).length > 200 || Array.from(description).length > 2000 || !timezone || name.includes('\0') || description.includes('\0')) {
            this.formError.set('Укажите наименование до 200 символов, описание до 2000 символов и часовой пояс.');
            return;
        }
        const body = { name, description, timezone };
        this.mutateDirectory('organizations', e.kind, e.target?.id, body, finish, e.target ? 'Организация обновлена.' : 'Организация создана.');
    }
}
