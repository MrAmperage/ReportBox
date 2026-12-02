import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { ManagementBase } from './management-base';
import { RecycleViewComponent, type RecycleAction, type RecycleRow, type RowAction } from '../../shared/recycle-view/recycle-view.component';
import { changedId, accountEvents, roleEvents, loginValid, matches, passwordValid, personName, roleName, tenantURL, type Account, type Organization, type Role } from './management.types';

type Editor = {kind: 'create' | 'edit' | 'activity' | 'password'; target?: Account};
@Component({
    standalone:true, selector:'app-accounts-page',
    imports:[FormsModule,NzButtonModule,NzInputModule,NzSelectModule,NzModalModule,NzAlertModule,NzIconModule,RecycleViewComponent],
    changeDetection:ChangeDetectionStrategy.OnPush, styleUrl:'./management.css', templateUrl:'./accounts-page.component.html',
})
export class AccountsPageComponent extends ManagementBase {
    readonly organization = input<Organization>();
    readonly embedded = input(false);
    readonly organizationConfirmed = input(false);
    readonly back = output<void>();
    readonly system = computed(() => this.principal()?.role.kind === 'system');
    readonly eid = computed(() => this.system() ? this.organization()?.id : this.principal()?.user.enterpriseId);
    readonly url = () => tenantURL(this.eid() ?? '');
    readonly data = this.list<Account>(() => this.eid() && (this.system() ? this.has('enterprise.admin.manage') : this.has('user.read')) ? ({url: `${this.url()}/users`, events: this.system() ? ['enterprise.admin.changed'] : accountEvents,entityReads:true,order:'login',enterpriseId:this.system()?this.eid()??undefined:undefined}) : null);
    readonly roles = this.list<Role>(() => this.eid() && !this.system() && this.has('role.read') ? ({url: `${this.url()}/roles`, events: roleEvents,entityReads:true,order:'name'}) : null);
    readonly editor = signal<Editor | null>(null);
    readonly filter = signal<'all' | 'active' | 'inactive'>('all');
    draft = {login:'',firstName:'',lastName:'',middleName:'',roleId:'',password:'',confirmation:''};
    readonly allowedRoles = computed(() => this.roles.rows().filter(r => this.canManageRole(r)));
    readonly roleOptions = computed(() => this.allowedRoles().map(r => ({label:r.name,value:r.id})));
    readonly roleMap = computed(() => new Map(this.roles.rows().map(role => [role.id,role])));
    readonly canCreate = computed(() => !!this.eid() && (this.system() ? this.has('enterprise.admin.manage') && this.organizationConfirmed() && this.organization()?.isActive === true : this.has('user.create') && this.has('role.read') && this.roles.ready() && this.allowedRoles().length > 0));
    readonly rows = computed<RecycleRow[]>(() => this.data.rows().filter(u => matches(this.query(),u.login,personName(u),this.system()?'Администратор':this.roleMap().get(u.roleId)?roleName(this.roleMap().get(u.roleId)!):'') && (this.filter()==='all' || u.isActive===(this.filter()==='active'))).map(u => {
        const role = this.roleMap().get(u.roleId);
        const actions: RowAction[] = [];
        if (this.canManage(u)) {
            if (this.allowed('user.update')) actions.push({id:'edit',label:'Редактировать'});
            if (this.allowed('user.password.reset')) actions.push({id:'password',label:'Сбросить пароль'});
            if (this.allowed('user.deactivate')) actions.push({id:'activity',label:u.isActive?'Деактивировать':'Активировать',danger:u.isActive});
        }
        return {id:u.id,cells:[{text:u.login},{text:personName(u)||'—'},{text:this.system() || role?.kind==='administrator'?'Администратор':role?.name ?? '—'},{text:u.isActive?'Активен':'Неактивен',active:u.isActive}],actions};
    }));
    constructor() {
        super();
        this.owner.onDestroy(() => { this.draft.password=''; this.draft.confirmation=''; });
    }
    refresh(): void { this.data.reset(); this.roles.reset(); }
    allowed(code:string): boolean { return this.system()?this.has('enterprise.admin.manage'):this.has(code); }
    canManageRole(role:Role): boolean {return role.kind==='custom' && role.permissions.every(p=>this.has(p));}
    canManage(u:Account): boolean {
        if(u.id===this.principal()?.user.id) return false;
        if(this.system()) return this.has('enterprise.admin.manage');
        const r=this.roleMap().get(u.roleId); return this.roles.ready() && !!r && this.canManageRole(r);
    }
    search(value:string):void {this.query.set(value);}
    status(value:'all'|'active'|'inactive'):void {this.filter.set(value);}
    open(kind:Editor['kind'],target?:Account):void {
        this.formError.set('');this.success.set('');
        this.draft={login:target?.login??'',firstName:target?.firstName??'',lastName:target?.lastName??'',middleName:target?.middleName??'',roleId:target?.roleId??'',password:'',confirmation:''};
        this.editor.set({kind,target});
    }
    action(event:RecycleAction):void {
        const target=this.data.rows().find(u=>u.id===event.row);if(!target||!this.canManage(target)||this.saving())return;
        if(event.action==='edit'&&this.allowed('user.update'))this.open('edit',target);
        if(event.action==='activity'&&this.allowed('user.deactivate'))this.open('activity',target);
        if(event.action==='password'&&this.allowed('user.password.reset'))this.open('password',target);
    }
    close():void {if(!this.saving()){this.editor.set(null);this.draft.password='';this.draft.confirmation='';this.formError.set('');}}
    submit():void {
        const e=this.editor();if(!e||!this.eid()||this.saving())return;
        const path=`${this.url()}/users`;
        const finish=(result:unknown)=>{this.editor.set(null);this.draft.password='';this.draft.confirmation='';const id=e.target?.id??changedId(result);if(id)this.data.refreshEntity(id);else this.data.reset();};
        if(e.kind==='create'&&!this.canCreate()){this.formError.set('Создание учётной записи сейчас недоступно. Проверьте состояние организации и доступные роли.');return;}
        if(e.kind==='activity'&&e.target){this.mutate(this.http.patch(`${path}/${e.target.id}/activity`,{isActive:!e.target.isActive}),finish,e.target.isActive?'Учётная запись деактивирована.':'Учётная запись активирована.');return;}
        if(e.kind==='create'||e.kind==='password') {
            if(!passwordValid(this.draft.password)){this.formError.set('Введите допустимый пароль длиной не менее 4 символов.');return;}
            if(this.draft.password!==this.draft.confirmation){this.formError.set('Пароли не совпадают.');return;}
        }
        if(e.kind==='password'&&e.target){this.mutate(this.http.post(`${path}/${e.target.id}/password`,{password:this.draft.password}),finish,'Пароль изменён.');return;}
        const {login,firstName,lastName,middleName,roleId,password}=this.draft;
        if(!loginValid(login)){this.formError.set('Логин должен содержать от 3 до 100 латинских букв, цифр или символов . _ - @. Регистр имеет значение.');return;}
        if([firstName,lastName,middleName].some(v=>Array.from(v.trim()).length>100||v.includes('\0'))){this.formError.set('Имя, фамилия и отчество должны содержать не более 100 символов каждое.');return;}
        if(!this.system()&&(!this.roles.ready()||!this.allowedRoles().some(r=>r.id===roleId))){this.formError.set('Выберите доступную роль.');return;}
        const body={login:login.trim(),firstName:firstName.trim(),lastName:lastName.trim(),middleName:middleName.trim(),...(this.system()?{}:{roleId})};
        const request=e.target?this.http.put(`${path}/${e.target.id}`,body):this.http.post(path,{...body,password});
        this.mutate(request,finish,e.target?'Учётная запись обновлена.':'Учётная запись создана.');
    }
}
