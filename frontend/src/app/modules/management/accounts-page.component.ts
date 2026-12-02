import { ChangeDetectionStrategy, Component, computed, effect, input, signal } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { ManagementBase } from './management-base';
import type { RecycleAction, RowAction } from '../../shared/recycle-view/recycle-view.component';
import { changedId, accountEvents, roleEvents, loginValid, passwordValid, personName, roleName, tenantURL, type Account, type Organization, type Role } from './management.types';
import { SchemaRendererComponent } from '../json-engine/schema-renderer.component';
import { DirectoryFormComponent } from '../json-engine/directory-form.component';
import { draftText, formForMode, validateSchema, type Draft, type Entity, type SchemaRecord } from '../json-engine/schema';
import { schemaSource } from '../json-engine/schema-source';

type Editor = { kind: 'create' | 'edit' | 'activity' | 'password'; target?: Account };
@Component({ standalone: true, selector: 'app-accounts-page', imports: [NzButtonModule, NzModalModule, NzAlertModule, NzSpinModule, SchemaRendererComponent, DirectoryFormComponent], changeDetection: ChangeDetectionStrategy.OnPush, styleUrl: './management.css', templateUrl: './accounts-page.component.html' })
export class AccountsPageComponent extends ManagementBase {
    readonly organization = input<Organization>();
    readonly embedded = input(false);
    readonly organizationConfirmed = input(false);
    readonly system = computed(() => this.principal()?.role.kind === 'system');
    readonly eid = computed(() => this.system() ? this.organization()?.id : this.principal()?.user.enterpriseId);
    readonly url = () => tenantURL(this.eid() ?? '');
    readonly canRead = computed(() => !!this.eid() && (this.system() ? this.has('enterprise.admin.manage') : this.has('user.read')));
    readonly schemas = this.list<SchemaRecord>(() => this.canRead() ? schemaSource(this.system() ? 'administrators' : 'users') : null);
    readonly usable = computed(() => { const r = this.schemas.rows()[0]; return r && validateSchema(r.schema, r.definition) ? r : null; });
    readonly selected = signal<string | null>(null);
    readonly data = this.list<Account>(() => this.usable() && this.canRead() && !this.selected() ? ({ url: `${this.url()}/users`, events: this.system() ? ['enterprise.admin.changed'] : accountEvents, entityReads: true, order: 'login', enterpriseId: this.system() ? this.eid() ?? undefined : undefined }) : null);
    readonly detail = this.list<Account>(() => { const u = this.selected(); return this.usable() && this.canRead() && u ? ({ url: `${this.url()}/users/${encodeURIComponent(u)}`, events: this.system() ? ['enterprise.admin.changed'] : accountEvents, single: true, eventId: u, enterpriseId: this.system() ? this.eid() ?? undefined : undefined }) : null; });
    readonly current = computed(() => this.selected() ? this.detail.rows().find(u => u.id === this.selected()) ?? null : null);
    readonly roles = this.list<Role>(() => this.usable() && this.eid() && !this.system() && this.has('role.read') ? ({ url: `${this.url()}/roles`, events: roleEvents, entityReads: true, order: 'name' }) : null);
    readonly editor = signal<Editor | null>(null);
    readonly draft = signal<Draft>({});
    readonly allowedRoles = computed(() => this.roles.rows().filter(r => this.canManageRole(r)));
    readonly roleOptions = computed(() => ({ roleId: this.allowedRoles().map(r => ({ label: r.name, value: r.id })) }));
    readonly roleMap = computed(() => new Map(this.roles.rows().map(role => [role.id, role])));
    readonly canCreate = computed(() => this.hasAction('create') && !!this.eid() && (this.system() ? this.has('enterprise.admin.manage') && this.organizationConfirmed() && this.organization()?.isActive === true : this.has('user.create') && this.has('role.read') && this.roles.ready() && this.allowedRoles().length > 0));
    readonly entities = computed<Entity[]>(() => this.data.rows().map(u => this.project(u)));
    readonly entity = computed<Entity | null>(() => { const u = this.current(); return u ? this.project(u) : null; });
    readonly formFields = computed(() => { const r = this.usable(), e = this.editor(); return r && e && e.kind !== 'activity' ? formForMode(r.schema, r.definition, e.kind) : []; });
    constructor() { super(); this.owner.onDestroy(() => this.draft.set({})); effect(() => { if (this.schemas.unavailable() || this.data.unavailable() || this.detail.unavailable()) { this.editor.set(null); this.draft.set({}); this.formError.set(''); } }); }
    project(u: Account): Entity { const role = this.roleMap().get(u.roleId); return { ...u, fullName: personName(u), roleName: this.system() ? 'Администратор' : role ? roleName(role) : '' }; }
    hasAction(action: string): boolean { return this.usable()?.schema.actions.includes(action) ?? false; }
    allowed(code: string): boolean { return this.system() ? this.has('enterprise.admin.manage') : this.has(code); }
    canManageRole(role: Role): boolean { return role.kind === 'custom' && role.permissions.every(p => this.has(p)); }
    canManage(u: Account): boolean {
        if (u.id === this.principal()?.user.id) return false;
        if (this.system()) return this.has('enterprise.admin.manage');
        const role = this.roleMap().get(u.roleId); return this.roles.ready() && !!role && this.canManageRole(role);
    }
    private readonly rowById = computed(() => new Map(this.data.rows().map(u => [u.id, u])));
    private target(id: string): Account | undefined { return this.selected() ? (this.detail.ready() ? this.detail.rows().find(u => u.id === id) : undefined) : (this.data.ready() && !this.data.error() ? this.rowById().get(id) : undefined); }
    readonly actionsFor = (item: Entity): RowAction[] => {        
const u = this.target(item.id); const a: RowAction[] = []; if (!u || !this.canManage(u)) return a;
        if (this.hasAction('edit') && this.allowed('user.update')) a.push({ id: 'edit', label: 'Редактировать' });
        if (this.hasAction('password') && this.allowed('user.password.reset')) a.push({ id: 'password', label: 'Сбросить пароль' });
        if (this.hasAction('activity') && this.allowed('user.deactivate')) a.push({ id: 'activity', label: u.isActive ? 'Деактивировать' : 'Активировать', danger: u.isActive }); return a;    
};
    openProfile(id: string): void { const u = this.data.rows().find(v => v.id === id); if (u) this.selected.set(u.id); }
    refresh(): void { if (this.selected()) this.detail.reset(); else this.data.reset(); this.roles.reset(); }
    open(kind: Editor['kind'], target?: Account): void {
        this.formError.set(''); this.success.set('');
        this.draft.set({ login: target?.login ?? '', firstName: target?.firstName ?? '', lastName: target?.lastName ?? '', middleName: target?.middleName ?? '', roleId: target?.roleId ?? '', password: '', confirmation: '' }); this.editor.set({ kind, target });
    }
    action(event: RecycleAction): void {        
const target = this.target(event.row); if (!target || !this.canManage(target) || this.saving() || !this.hasAction(event.action)) return;
        if (event.action === 'edit' && this.allowed('user.update')) this.open('edit', target);
        if (event.action === 'activity' && this.allowed('user.deactivate')) this.open('activity', target);
        if (event.action === 'password' && this.allowed('user.password.reset')) this.open('password', target);
    }
    close(): void { if (!this.saving()) { this.editor.set(null); this.draft.set({}); this.formError.set(''); } }
    submit(): void {
        const e = this.editor(); if (!e || !this.eid() || this.saving()) return;
        const current = e.target ? this.target(e.target.id) : undefined;
        const permission = e.kind === 'edit' ? 'user.update' : e.kind === 'password' ? 'user.password.reset' : 'user.deactivate';
        if (e.kind === 'create' ? !this.canCreate() : (!current || !this.canManage(current) || !this.hasAction(e.kind) || !this.allowed(permission))) { this.formError.set('Действие сейчас недоступно. Обновите сведения и проверьте полномочия.'); return; }
        if (e.kind === 'activity' && e.target && current?.isActive !== e.target.isActive) {
            this.formError.set('Статус изменился. Закройте форму и проверьте актуальные сведения.');
            return;
        }
        const path = `${this.url()}/users`;
        const finish = (result: unknown) => { this.editor.set(null); this.draft.set({}); if (this.selected()) this.detail.reset(); else { const id = e.target?.id ?? changedId(result); if (id) this.data.refreshEntity(id); else this.data.reset(); } };
        if (e.kind === 'activity' && e.target) { this.mutate(this.http.patch(`${path}/${e.target.id}/activity`, { isActive: !e.target.isActive }), finish, e.target.isActive ? 'Учётная запись деактивирована.' : 'Учётная запись активирована.'); return; }
        const d = this.draft(), password = draftText(d, 'password');
        if (e.kind === 'create' || e.kind === 'password') {
            if (!passwordValid(password)) { this.formError.set('Введите допустимый пароль длиной не менее 4 символов.'); return; }
            if (password !== draftText(d, 'confirmation')) { this.formError.set('Пароли не совпадают.'); return; }
        }
        if (e.kind === 'password' && e.target) { this.mutate(this.http.post(`${path}/${e.target.id}/password`, { password }), finish, 'Пароль изменён.'); return; }
        const login = draftText(d, 'login'), firstName = draftText(d, 'firstName'), lastName = draftText(d, 'lastName'), middleName = draftText(d, 'middleName'), roleId = draftText(d, 'roleId');
        if (!loginValid(login)) { this.formError.set('Логин должен содержать от 3 до 100 латинских букв, цифр или символов . _ - @. Регистр имеет значение.'); return; }
        if ([firstName, lastName, middleName].some(v => Array.from(v.trim()).length > 100 || v.includes('\0'))) { this.formError.set('Имя, фамилия и отчество должны содержать не более 100 символов каждое.'); return; }
        if (!this.system() && (!this.roles.ready() || !this.allowedRoles().some(r => r.id === roleId))) { this.formError.set('Выберите доступную роль.'); return; }
        const body = { login: login.trim(), firstName: firstName.trim(), lastName: lastName.trim(), middleName: middleName.trim(), ...(this.system() ? {} : { roleId }) };
        const request = e.target ? this.http.put(`${path}/${e.target.id}`, body) : this.http.post(path, { ...body, password }); this.mutate(request, finish, e.target ? 'Учётная запись обновлена.' : 'Учётная запись создана.');
    }
}
