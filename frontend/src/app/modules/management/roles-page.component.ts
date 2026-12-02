import { ChangeDetectionStrategy, Component, computed, effect, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { ManagementBase } from './management-base';
import type { RecycleAction, RowAction } from '../../shared/recycle-view/recycle-view.component';
import { changedId, permissionName, roleEvents, roleName, tenantURL, type Role, type Permission } from './management.types';
import { SchemaRendererComponent } from '../json-engine/schema-renderer.component';
import { DirectoryFormComponent } from '../json-engine/directory-form.component';
import { draftText, draftList, formForMode, validateSchema, type Draft, type Entity, type SchemaRecord } from '../json-engine/schema';
import { schemaSource } from '../json-engine/schema-source';

type Editor = { kind: 'create' | 'edit' | 'delete'; target?: Role };
@Component({ standalone: true, selector: 'app-roles-page', imports: [NzButtonModule, NzModalModule, NzAlertModule, NzSpinModule, SchemaRendererComponent, DirectoryFormComponent], changeDetection: ChangeDetectionStrategy.OnPush, styleUrl: './management.css', templateUrl: './roles-page.component.html' })
export class RolesPageComponent extends ManagementBase {
    readonly eid = computed(() => this.principal()?.user.enterpriseId);
    readonly url = () => `${tenantURL(this.eid() ?? '')}/roles`;
    readonly schemas = this.list<SchemaRecord>(() => this.eid() && this.has('role.read') ? schemaSource('roles') : null);
    readonly usable = computed(() => { const r = this.schemas.rows()[0]; return r && validateSchema(r.schema, r.definition) ? r : null; });
    readonly selected = signal<string | null>(null);
    readonly data = this.list<Role>(() => this.usable() && this.eid() && this.has('role.read') && !this.selected() ? ({ url: this.url(), events: roleEvents, entityReads: true, order: 'name' }) : null);
    readonly detail = this.list<Role>(() => { const r = this.selected(); return this.usable() && this.eid() && this.has('role.read') && r ? ({ url: `${this.url()}/${encodeURIComponent(r)}`, events: roleEvents, single: true, eventId: r }) : null; });
    readonly current = computed(() => this.selected() ? this.detail.rows().find(r => r.id === this.selected()) ?? null : null);
    readonly editor = signal<Editor | null>(null);
    readonly draft = signal<Draft>({});
    readonly permissions = this.list<Permission>(() => { const kind = this.editor()?.kind; return this.usable() && this.eid() && this.has('role.read') && this.has('role.permissions.manage') && (kind === 'create' || kind === 'edit') ? { url: `${tenantURL(this.eid()!)}/permissions`, events: roleEvents } : null; });
    readonly permissionOptions = computed(() => ({ permissions: this.permissions.rows().map(p => ({ label: permissionName(p.code, p.name), value: p.code })) }));
    readonly entities = computed<Entity[]>(() => this.data.rows().map(r => this.project(r)));
    readonly entity = computed<Entity | null>(() => { const r = this.current(); return r ? this.project(r) : null; });
    readonly canCreate = computed(() => this.hasAction('create') && this.has('role.create'));
    readonly formFields = computed(() => { const r = this.usable(), e = this.editor(); return r && e && e.kind !== 'delete' ? formForMode(r.schema, r.definition, e.kind, this.has('role.permissions.manage') ? [] : ['permissions']) : []; });
    constructor() { super(); effect(() => { if (this.schemas.unavailable() || this.data.unavailable() || this.detail.unavailable()) { this.editor.set(null); this.draft.set({}); this.formError.set(''); } }); }
    project(r: Role): Entity { return { ...r, name: roleName(r), permissionCount: r.permissions.length, permissionNames: r.permissions.map(code => permissionName(code)) }; }
    hasAction(action: string): boolean { return this.usable()?.schema.actions.includes(action) ?? false; }
    canManage(r: Role): boolean { return r.kind === 'custom' && r.id !== this.principal()?.role.id && r.permissions.every(p => this.has(p)); }
    private readonly rowById = computed(() => new Map(this.data.rows().map(r => [r.id, r])));
    private target(id: string): Role | undefined { return this.selected() ? (this.detail.ready() ? this.detail.rows().find(r => r.id === id) : undefined) : (this.data.ready() && !this.data.error() ? this.rowById().get(id) : undefined); }
    readonly actionsFor = (item: Entity): RowAction[] => {        
const r = this.target(item.id); const a: RowAction[] = []; if (r && this.canManage(r)) {
            if (this.hasAction('edit') && this.has('role.update') && this.has('role.permissions.manage')) a.push({ id: 'edit', label: 'Редактировать' });
            if (this.hasAction('delete') && this.has('role.delete')) a.push({ id: 'delete', label: 'Удалить', danger: true });        
} return a;    
};
    openProfile(id: string): void { const r = this.data.rows().find(v => v.id === id); if (r) this.selected.set(r.id); }
    refresh(): void { if (this.selected()) this.detail.reset(); else this.data.reset(); }
    open(kind: Editor['kind'], target?: Role): void { this.formError.set(''); this.success.set(''); this.draft.set({ name: target?.name ?? '', description: target?.description ?? '', permissions: [...(target?.permissions ?? [])] }); this.editor.set({ kind, target }); }
    action(event: RecycleAction): void {        
const r = this.target(event.row); if (!r || !this.canManage(r) || this.saving() || !this.hasAction(event.action)) return;
        if (event.action === 'edit' && this.has('role.update') && this.has('role.permissions.manage')) this.open('edit', r);
        if (event.action === 'delete' && this.has('role.delete')) this.open('delete', r);    
}
    close(): void { if (!this.saving()) { this.editor.set(null); this.draft.set({}); this.formError.set(''); } }
    submit(): void {
        const e = this.editor(); if (!e || !this.eid() || this.saving()) return;
        const current = e.target ? this.target(e.target.id) : undefined;
        if (e.kind === 'create' ? !this.canCreate() : (!current || !this.canManage(current) || !this.hasAction(e.kind) || (e.kind === 'edit' ? (!this.has('role.update') || !this.has('role.permissions.manage')) : !this.has('role.delete')))) { this.formError.set('Действие сейчас недоступно. Обновите сведения и проверьте полномочия.'); return; }
        const finish = (result: unknown) => { this.editor.set(null); this.draft.set({}); if (e.kind === 'delete' && this.selected()) { this.selected.set(null); return; } if (this.selected()) this.detail.reset(); else { const id = e.target?.id ?? changedId(result); if (id) this.data.refreshEntity(id); else this.data.reset(); } };
        if (e.kind === 'delete' && e.target) { this.mutate(this.http.delete(`${this.url()}/${e.target.id}`), finish, 'Роль удалена.'); return; }
        const d = this.draft(), name = draftText(d, 'name').trim(), description = draftText(d, 'description').trim(), permissions = [...new Set(draftList(d, 'permissions'))];
        if (!name || Array.from(name).length > 100 || Array.from(description).length > 2000 || /^(system|administrator)$/i.test(name) || [name, description].some(v => v.includes('\0'))) { this.formError.set('Укажите другое наименование (до 100 символов) и описание до 2000 символов. Названия встроенных ролей использовать нельзя.'); return; }
        if (this.has('role.permissions.manage')) {
            if (!this.permissions.ready() || this.permissions.error()) { this.formError.set('Дождитесь загрузки полномочий или повторите запрос.'); return; }
            if (permissions.length > 1000 || permissions.some(code => !this.permissions.rows().some(p => p.code === code))) { this.formError.set('Проверьте выбранные полномочия. Некоторые из них недоступны.'); return; }
        } else if (permissions.length) { this.formError.set('У вас нет права назначать полномочия.'); return; }
        const body = { name, description, permissions }; const request = e.target ? this.http.put(`${this.url()}/${e.target.id}`, body) : this.http.post(this.url(), body); this.mutate(request, finish, e.target ? 'Роль обновлена.' : 'Роль создана.');
    }
}
