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
import { changedId, matches, permissionName, roleEvents, roleName, tenantURL, type Role, type Permission } from './management.types';

type Editor = {kind: 'create' | 'edit' | 'view' | 'delete'; target?: Role};
@Component({
    standalone:true, selector:'app-roles-page',
    imports:[FormsModule,NzButtonModule,NzInputModule,NzSelectModule,NzModalModule,NzAlertModule,NzIconModule,RecycleViewComponent],
    changeDetection:ChangeDetectionStrategy.OnPush, styleUrl:'./management.css', templateUrl:'./roles-page.component.html',
})
export class RolesPageComponent extends ManagementBase {
    readonly eid = computed(() => this.principal()?.user.enterpriseId);
    readonly url = () => `${tenantURL(this.eid() ?? '')}/roles`;
    readonly data = this.list<Role>(() => this.eid() && this.has('role.read') ? ({url:this.url(),events:roleEvents,entityReads:true,order:'name'}) : null);
    readonly editor = signal<Editor | null>(null);
    // The catalog is only needed when the form delegates permissions. GET returns a complete array.
    readonly permissions = this.list<Permission>(() => {
        const kind = this.editor()?.kind;
        return this.eid() && this.has('role.read') && this.has('role.permissions.manage') && (kind==='create'||kind==='edit')
            ? {url:`${tenantURL(this.eid()!)}/permissions`,events:roleEvents} : null;
    });
    readonly permissionOptions = computed(() => this.permissions.rows().map(p => ({label:permissionName(p.code,p.name),value:p.code})));
    readonly filter = signal<'all' | 'custom' | 'administrator'>('all');
    draft = {name:'',description:'',permissions:[] as string[]};
    readonly rows = computed<RecycleRow[]>(() => this.data.rows().filter(r => matches(this.query(),roleName(r),r.description) && (this.filter()==='all'||r.kind===this.filter())).map(r => {
        const actions: RowAction[] = [{id:'view',label:'Просмотреть полномочия'}];
        if(this.canManage(r)) {
            if(this.has('role.update') && this.has('role.permissions.manage')) actions.push({id:'edit',label:'Редактировать'});
            if(this.has('role.delete')) actions.push({id:'delete',label:'Удалить',danger:true});
        }
        return {id:r.id,cells:[{text:roleName(r),secondary:r.description},{text:r.kind==='custom'?'Пользовательская':'Встроенная'},{text:String(r.permissions.length)}],actions};
    }));
    readonly viewedPermissions = computed<RecycleRow[]>(() => (this.editor()?.target?.permissions ?? []).map(code => ({id:code,cells:[{text:permissionName(code)}],actions:[]})));
    canManage(r:Role):boolean {return r.kind==='custom' && r.id!==this.principal()?.role.id && r.permissions.every(p=>this.has(p));}
    search(value:string):void {this.query.set(value);}
    status(value:'all'|'custom'|'administrator'):void {this.filter.set(value);}
    open(kind:Editor['kind'],target?:Role):void {
        this.formError.set('');this.success.set('');
        this.draft={name:target?.name??'',description:target?.description??'',permissions:[...(target?.permissions??[])]};
        this.editor.set({kind,target});
    }
    action(event:RecycleAction):void {
        const target=this.data.rows().find(r=>r.id===event.row);if(!target||this.saving())return;
        if(event.action==='view')this.open('view',target);
        else if(this.canManage(target)) {
            if(event.action==='edit'&&this.has('role.update')&&this.has('role.permissions.manage'))this.open('edit',target);
            if(event.action==='delete'&&this.has('role.delete'))this.open('delete',target);
        }
    }
    close():void {if(!this.saving()){this.editor.set(null);this.formError.set('');}}
    submit():void {
        const e=this.editor();if(!e||!this.eid()||this.saving())return;
        if(e.kind==='view'){this.close();return;}
        const finish=(result:unknown)=>{this.editor.set(null);const id=e.target?.id??changedId(result);if(id)this.data.refreshEntity(id);else this.data.reset();};
        if(e.kind==='delete'&&e.target){this.mutate(this.http.delete(`${this.url()}/${e.target.id}`),finish,'Роль удалена.');return;}
        const name=this.draft.name.trim(),description=this.draft.description.trim(),permissions=[...new Set(this.draft.permissions)];
        if(!name||Array.from(name).length>100||Array.from(description).length>2000||/^(system|administrator)$/i.test(name)||[name,description].some(v=>v.includes('\0'))){this.formError.set('Укажите другое наименование (до 100 символов) и описание до 2000 символов. Названия встроенных ролей использовать нельзя.');return;}
        if(this.has('role.permissions.manage')) {
            if(!this.permissions.ready()||this.permissions.error()){this.formError.set('Дождитесь загрузки полномочий или повторите запрос.');return;}
            if(permissions.length>1000||permissions.some(code=>!this.permissions.rows().some(p=>p.code===code))){this.formError.set('Проверьте выбранные полномочия. Некоторые из них недоступны.');return;}
        } else if(permissions.length){this.formError.set('У вас нет права назначать полномочия.');return;}
        const body={name,description,permissions};
        const request=e.target?this.http.put(`${this.url()}/${e.target.id}`,body):this.http.post(this.url(),body);
        this.mutate(request,finish,e.target?'Роль обновлена.':'Роль создана.');
    }
}
