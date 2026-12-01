import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { ManagementBase } from './management-base';
import { RecycleViewComponent, type RecycleAction, type RecycleRow, type RowAction } from '../../shared/recycle-view/recycle-view.component';
import { changedId, matches, organizationEvents, organizationURL, tenantURL, type Organization } from './management.types';
import { AccountsPageComponent } from './accounts-page.component';

type Editor = { kind: 'create' | 'edit' | 'activity'; target?: Organization };
const zones = ['UTC', ...Intl.supportedValuesOf('timeZone')];
@Component({
    standalone: true, selector: 'app-organizations-page',
    imports: [FormsModule, NzButtonModule, NzInputModule, NzSelectModule, NzModalModule, NzAlertModule, NzIconModule, RecycleViewComponent, AccountsPageComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    styleUrl: './management.css', templateUrl: './organization-page.component.html',
})
export class OrganizationPageComponent extends ManagementBase {
    readonly filter = signal<'all' | 'active' | 'inactive'>('all');
    readonly selected = signal<Organization | null>(null);
    readonly data = this.list<Organization>(() => this.selected() ? null : ({url: organizationURL, events: organizationEvents,entityReads:true,order:'createdAt'}));
    readonly detail = this.list<Organization>(() => {
        const selected = this.selected();
        return selected ? {url:tenantURL(selected.id),events:organizationEvents,single:true,eventId:selected.id} : null;
    });
    readonly currentOrganization = computed(() => {const selected=this.selected();return selected ? this.detail.rows().find(o=>o.id===selected.id) ?? selected : null;});
    readonly editor = signal<Editor | null>(null);
    draft = {name: '', description: '', timezone: 'UTC'};
    zoneOptions = zones.map(zone => ({label:zone,value:zone}));
    readonly rows = computed<RecycleRow[]>(() => this.data.rows().filter(o => matches(this.query(), o.name, o.description, o.timezone) && (this.filter() === 'all' || o.isActive === (this.filter() === 'active'))).map(o => {
        const actions: RowAction[] = [];
        if (this.has('enterprise.update')) actions.push({id:'edit', label:'Редактировать'});
        if (this.has('enterprise.admin.manage')) actions.push({id:'admins', label:'Администраторы'});
        if (this.has(o.isActive ? 'enterprise.deactivate' : 'enterprise.activate')) actions.push({id:'activity', label:o.isActive ? 'Деактивировать' : 'Активировать', danger:o.isActive});
        return {id:o.id, cells:[{text:o.name,secondary:o.description},{text:o.timezone},{text:o.isActive?'Активна':'Неактивна',active:o.isActive},{text:new Date(o.createdAt).toLocaleDateString('ru-RU')}], actions};
    }));
    search(value: string): void { this.query.set(value);  }
    status(value: 'all' | 'active' | 'inactive'): void { this.filter.set(value);  }
    open(target?: Organization): void {
        this.formError.set(''); this.success.set('');
        this.draft = {name:target?.name ?? '',description:target?.description ?? '',timezone:target?.timezone ?? 'UTC'};
        this.zoneOptions = (zones.includes(this.draft.timezone) ? zones : [this.draft.timezone,...zones]).map(zone => ({label:zone,value:zone}));
        this.editor.set({kind:target?'edit':'create',target});
    }
    action(event: RecycleAction): void {
        const target = this.data.rows().find(o => o.id === event.row);
        if (!target || this.saving()) return;
        if (event.action === 'admins' && this.has('enterprise.admin.manage')) this.selected.set(target);
        else if (event.action === 'edit' && this.has('enterprise.update')) this.open(target);
        else if (event.action === 'activity' && this.has(target.isActive?'enterprise.deactivate':'enterprise.activate')) {
            this.formError.set(''); this.success.set(''); this.editor.set({kind:'activity',target});
        }
    }
    close(): void { if (!this.saving()) { this.editor.set(null); this.formError.set(''); } }
    submit(): void {
        const e = this.editor(); if (!e || this.saving()) return;
        if (e.kind === 'activity' && e.target) {
            this.mutate(this.http.patch(`${tenantURL(e.target.id)}/activity`, {isActive:!e.target.isActive}), () => {this.editor.set(null);this.data.refreshEntity(e.target!.id);}, e.target.isActive?'Организация деактивирована.':'Организация активирована.'); return;
        }
        const name = this.draft.name.trim(), description = this.draft.description.trim(), timezone = this.draft.timezone;
        if (!name || Array.from(name).length > 200 || Array.from(description).length > 2000 || !timezone || name.includes('\0') || description.includes('\0')) { this.formError.set('Укажите наименование до 200 символов, описание до 2000 символов и часовой пояс.'); return; }
        const body = {name,description,timezone};
        const request = e.target ? this.http.put(tenantURL(e.target.id),body) : this.http.post(organizationURL,body);
        this.mutate(request, result => {this.editor.set(null);const id=e.target?.id??changedId(result);if(id)this.data.refreshEntity(id);else this.data.reset();}, e.target?'Организация обновлена.':'Организация создана.');
    }
}
