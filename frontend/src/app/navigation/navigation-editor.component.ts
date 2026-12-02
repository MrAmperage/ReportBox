import { ChangeDetectionStrategy, Component, computed, effect, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { ManagementBase } from '../modules/management/management-base';
import { jsonEngineSources } from '../modules/json-engine/json-engine-sources';
import { attachDefinition, type SchemaRecord, type StoredSchemaRecord } from '../modules/json-engine/schema';
import { permissionName } from '../modules/management/management.types';
import { componentRegistry } from './component.registry';
import { menuIcons, validMenu, type MenuPermission, type NavigationItem, type NavigationItemType, type SchemaMenuTarget } from './menu';
import type { NavigationScope } from './navigation';

const configURL='/api/navigation/config';
const labels:Readonly<Record<string,string>>={
    'enterprise.read':'Просмотр организаций','enterprise.create':'Создание организаций','enterprise.update':'Редактирование организаций','enterprise.activate':'Активация организаций','enterprise.deactivate':'Деактивация организаций','enterprise.admin.manage':'Управление администраторами организаций','schema.manage':'Управление схемами справочников','navigation.manage':'Управление меню',
};
@Component({standalone:true,selector:'app-navigation-editor',changeDetection:ChangeDetectionStrategy.OnPush,
    imports:[FormsModule,NzButtonModule,NzInputModule,NzSelectModule,NzAlertModule,NzModalModule,NzSpinModule],
    templateUrl:'./navigation-editor.component.html',styleUrl:'./navigation-editor.component.css'})
export class NavigationEditorComponent extends ManagementBase {
    readonly config=this.list<NavigationItem>(()=>this.has('navigation.manage')?{url:configURL,events:['navigation.changed']}:null);
    readonly schemas=this.list<StoredSchemaRecord>(()=>this.has('navigation.manage')&&this.has('schema.manage')?{url:'/api/schemas',events:['schema.changed'],entityReads:true}:null);
    readonly catalog=this.list<MenuPermission>(()=>this.has('navigation.manage')?{url:'/api/navigation/permissions',events:[]}:null);
    readonly draft=signal<NavigationItem[]>([]);
    readonly baseline=signal('[]');
    readonly selectedId=signal<string|null>(null);
    readonly selected=computed(()=>this.draft().find(i=>i.id===this.selectedId())??null);
    readonly dirty=computed(()=>JSON.stringify(this.draft())!==this.baseline());
    readonly schemaRecords=computed(()=>this.schemas.rows().flatMap(r=>{const view=attachDefinition(r,jsonEngineSources.metadata);return view?[view]:[];}));
    readonly targets=computed<SchemaMenuTarget[]>(()=>this.schemaRecords().flatMap(r=>{const d=jsonEngineSources.get(r.schema.source);return d&&d.scope!=='organization'&&!d.lookupOnly?[{id:r.id,scope:d.scope,permission:d.permission}]:[];}));
    readonly valid=computed(()=>this.config.ready()&&!this.config.error()&&this.schemas.ready()&&!this.schemas.error()&&this.catalog.ready()&&!this.catalog.error()&&validMenu(this.draft(),componentRegistry,this.targets(),this.catalog.rows()));
    readonly confirmDelete=signal(false);
    readonly icons=menuIcons;
    readonly rows=computed(()=>{const entries=this.draft();const out:{item:NavigationItem;depth:number}[]=[];const seen=new Set<string>();const walk=(parent:string|null,depth:number)=>{for(const item of entries.filter(i=>i.parentId===parent).sort((a,b)=>a.order-b.order||a.title.localeCompare(b.title,'ru'))){if(seen.has(item.id)||depth>=8)continue;seen.add(item.id);out.push({item,depth});walk(item.id,depth+1);}};walk(null,0);for(const item of entries)if(!seen.has(item.id))out.push({item,depth:0});return out;});
    constructor(){super();effect(()=>{const rows=this.config.rows();const unavailable=this.config.unavailable();untracked(()=>{if(unavailable){this.load([]);return;}if(!this.dirty()&&!this.saving())this.load(rows);});});}
    private load(rows:readonly NavigationItem[]):void{const draft=structuredClone([...rows]);this.draft.set(draft);this.baseline.set(JSON.stringify(draft));if(!draft.some(i=>i.id===this.selectedId()))this.selectedId.set(draft[0]?.id??null);}
    titleFor(type:NavigationItemType):string{return type==='group'?'Группа':type==='schema'?'Справочник':'Компонент';}
    permissionLabel(p:MenuPermission):string{return labels[p.id]??permissionName(p.id,p.name);}
    availableSchemas(scope:NavigationScope):readonly SchemaRecord[]{const ids=new Set(this.targets().filter(t=>t.scope===scope).map(t=>t.id));return this.schemaRecords().filter(r=>ids.has(r.id));}
    availableComponents(scope:NavigationScope){return componentRegistry.list().filter(c=>c.scope===scope);}
    availablePermissions(scope:NavigationScope):readonly MenuPermission[]{return this.catalog.rows().filter(p=>p.global===(scope==='global'));}
    private descendants(id:string):Set<string>{const result=new Set([id]);let changed=true;while(changed){changed=false;for(const item of this.draft())if(item.parentId&&result.has(item.parentId)&&!result.has(item.id)){result.add(item.id);changed=true;}}return result;}
    availableParents(item:NavigationItem):NavigationItem[]{const excluded=this.descendants(item.id);return this.draft().filter(i=>i.type==='group'&&i.scope===item.scope&&!excluded.has(i.id));}
    select(id:string):void{if(!this.saving())this.selectedId.set(id);}
    add():void{if(this.saving()||!this.config.ready()||this.draft().length>=256)return;const selected=this.selected();const parent=selected?.type==='group'?selected:null;const id=crypto.randomUUID();this.draft.update(items=>[...items,{id,parentId:parent?.id??null,type:'group',title:'Новая группа',icon:'folder',order:10,scope:parent?.scope??'global',permissions:[]}]);this.selectedId.set(id);}
    patch(values:Partial<NavigationItem>):void{if(this.saving())return;const id=this.selectedId();this.draft.update(items=>items.map(i=>i.id===id?{...i,...values}:i));this.formError.set('');this.success.set('');}
    changeScope(scope:NavigationScope):void{const item=this.selected();if(!item)return;if(this.draft().some(i=>i.parentId===item.id)){this.formError.set('Перед изменением области переместите дочерние пункты.');return;}this.patch({scope,parentId:null,permissions:[],schemaId:undefined,componentKey:undefined});}
    changeType(type:NavigationItemType):void{const item=this.selected();if(!item)return;if(type!=='group'&&this.draft().some(i=>i.parentId===item.id)){this.formError.set('Перед изменением типа переместите дочерние пункты.');return;}this.patch({type,route:type==='group'?undefined:item.route??'',schemaId:undefined,componentKey:undefined});}
    chooseSchema(id:string):void{const target=this.targets().find(t=>t.id===id);const item=this.selected();if(!target||!item||target.scope!==item.scope)return;this.patch({schemaId:id,componentKey:undefined,permissions:[...new Set([...item.permissions,target.permission])]});}
    chooseComponent(key:string):void{const component=componentRegistry.get(key);const item=this.selected();if(!component||!item||component.scope!==item.scope)return;this.patch({componentKey:key,schemaId:undefined,permissions:[...new Set([...item.permissions,...component.permissions])]});}
    remove():void{const item=this.selected();if(!item||this.saving())return;const excluded=this.descendants(item.id);this.draft.update(items=>items.filter(i=>!excluded.has(i.id)));this.confirmDelete.set(false);this.selectedId.set(this.draft()[0]?.id??null);}
    discard():void{if(this.saving())return;this.load(this.config.rows());this.formError.set('');this.success.set('');}
    save():void{if(!this.valid()||!this.dirty()||this.saving())return;const submitted=structuredClone(this.draft());this.mutate(this.http.put<NavigationItem[]>(configURL,submitted),result=>{this.load(result as NavigationItem[]);this.config.reset();},'Меню сохранено.');}
}
