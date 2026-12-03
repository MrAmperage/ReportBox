import test from 'node:test';
import assert from 'node:assert/strict';
import './support/typescript-imports.mjs';
const {validateSchema,filterEntities,formatField,formForMode,draftText,draftList,normalizeDictionaryState} = await import('../src/app/modules/json-engine/schema.ts');
const d={code:'organizations',fields:[{key:'name',type:'string',editable:true,required:true},{key:'isActive',type:'status'}],actions:[{key:'edit'}],relations:[{key:'administrators'}]};
const schema=()=>({type:'dictionary',source:'organizations',title:'Организации',columns:[{field:'name',label:'Имя',width:200,sortable:true}],search:['name'],filters:['isActive'],profile:{titleField:'name',tabs:[{id:'main',label:'Основное',blocks:[{kind:'fields',label:'Сведения',columns:2,fields:[{field:'name',label:'Имя'}]}]}]},form:[{field:'name',label:'Имя'}],actions:['edit']});
test('schema validation rejects unknown fields, missing required fields, invalid layout and actions',()=>{assert.equal(validateSchema(schema(),d),true);for(const edit of [s=>s.columns[0].field='passwordHash',s=>s.form=[],s=>s.columns[0].width=0,s=>s.actions=['delete'],s=>s.filters=['name'],s=>s.search=null,s=>s.profile.tabs=[]]){const s=schema();edit(s);assert.equal(validateSchema(s,d),false)}});
test('schema projections filter and sort local rows without modifying input',()=>{const rows=[{id:'b',name:'Бета',isActive:false},{id:'a',name:'Альфа',isActive:true}];assert.deepEqual(filterEntities(rows,schema(),'АЛЬ',{isActive:'active'},'',1).map(r=>r.id),['a']);assert.deepEqual(filterEntities(rows,schema(),'',{},'name',1).map(r=>r.id),['a','b']);assert.equal(rows[0].id,'b');assert.equal(formatField(true,{type:'status',trueLabel:'Активна'}),'Активна')});

test('input-only fields can never appear in columns, profile or filters',()=>{
    const def={...d,fields:[...d.fields,{key:'password',label:'Пароль',type:'password',editable:true,required:true},{key:'roleId',label:'Роль',type:'reference',editable:true,required:true},{key:'permissions',label:'Полномочия',type:'multiselect',editable:true,keepInForm:true}]};
    const make=()=>{const s=schema();s.form.push({field:'password',label:'Пароль'},{field:'roleId',label:'Роль'},{field:'permissions',label:'Полномочия'});return s;};
    assert.equal(validateSchema(make(),def),true);
    for(const key of ['password','roleId','permissions']){
        let s=make();s.columns[0].field=key;assert.equal(validateSchema(s,def),false);
        s=make();s.profile.tabs[0].blocks[0].fields[0].field=key;assert.equal(validateSchema(s,def),false);
        s=make();s.search=[key];assert.equal(validateSchema(s,def),false);
        s=make();s.form=s.form.filter(f=>f.field!==key);assert.equal(validateSchema(s,def),false);
    }
    assert.equal(formatField('never render this',{type:'password'}),'—');
});
test('create, edit and password reset use the same schema with trusted field modes',()=>{
    const def={...d,fields:[...d.fields,{key:'password',type:'password',editable:true,required:true},{key:'confirmation',type:'password',editable:true,required:true},{key:'permissions',type:'multiselect',editable:true,keepInForm:true}]};
    const s=schema();s.form.push({field:'password',label:'Пароль'},{field:'confirmation',label:'Повтор'},{field:'permissions',label:'Полномочия'});
    assert.deepEqual(formForMode(s,def,'create').map(f=>f.field),['name','password','confirmation','permissions']);
    assert.deepEqual(formForMode(s,def,'edit').map(f=>f.field),['name','permissions']);
    assert.deepEqual(formForMode(s,def,'password').map(f=>f.field),['password','confirmation']);
    assert.deepEqual(formForMode(s,def,'create',['permissions']).map(f=>f.field),['name','password','confirmation']);
    assert.equal(draftText({password:'secret'},'password'),'secret');assert.deepEqual(draftList({permissions:['user.read']},'permissions'),['user.read']);
    assert.deepEqual(draftList({permissions:'user.read'},'permissions'),[]);
});
test('role flags, numeric counts and readonly permission labels use generic projections',()=>{
    const def={...d,fields:[...d.fields,{key:'isSystem',type:'flag'},{key:'permissionCount',type:'number'},{key:'permissionNames',type:'textlist'}]};
    const s=schema();s.columns.push({field:'permissionCount',label:'Количество',width:100,sortable:true});s.filters=['isSystem'];
    assert.equal(validateSchema(s,def),true);
    const rows=[{id:'a',name:'А',isSystem:true,permissionCount:10},{id:'b',name:'Б',isSystem:false,permissionCount:2}];
    assert.deepEqual(filterEntities(rows,s,'',{},'permissionCount',1).map(r=>r.id),['b','a']);
    assert.deepEqual(filterEntities(rows,s,'',{isSystem:'inactive'},'',1).map(r=>r.id),['b']);
    assert.equal(formatField(false,{type:'flag',falseLabel:'Пользовательская'}),'Пользовательская');
    assert.equal(formatField(['Просмотр','Создание'],{type:'textlist'}),'Просмотр\nСоздание');
});


test('removing search, filters and sortable columns does not retain hidden controls', () => {
    const s = schema();
    s.search = []; s.filters = []; s.columns[0].sortable = false;
    const rows = [{id:'a', name:'Альфа', isActive:true}];
    assert.deepEqual(filterEntities(rows,s,'missing',{isActive:'inactive'},'name',1),rows);
    assert.deepEqual(normalizeDictionaryState(s,'missing',{isActive:'inactive'},'name'),{query:'',filters:{},sort:''});
    const valid = schema();
    assert.deepEqual(normalizeDictionaryState(valid,'Альфа',{isActive:'active',removed:'active'},'name'),{query:'Альфа',filters:{isActive:'active'},sort:'name'});
});
test('unknown JSON properties at every schema level are rejected before preview', () => {
    for (const add of [
        s=>s.url='/api/auth/me', s=>s.profile.script='x', s=>s.columns[0].script='x',
        s=>s.profile.tabs[0].unknown=true, s=>s.profile.tabs[0].blocks[0].unknown=true,
        s=>s.profile.tabs[0].blocks[0].fields[0].unknown=true, s=>s.form[0].unknown=true,
    ]) { const s=schema(); add(s); assert.equal(validateSchema(s,d),false); }
    const relation=schema(); relation.profile.tabs[0].blocks.push({kind:'relation',label:'Связь',fields:[],relation:'administrators',schemaId:'11111111-1111-4111-8111-111111111111',columns:0});
    assert.equal(validateSchema(relation,d),true);
});

test('dictionary type and source are required and a relation selects a particular schema UUID',()=>{
 for(const change of [s=>delete s.type,s=>s.type='directory',s=>s.source='users']){const s=schema();change(s);assert.equal(validateSchema(s,d),false);}
 const s=schema();s.profile.tabs[0].blocks.push({kind:'relation',label:'Связь',fields:[],relation:'administrators',columns:0});
 assert.equal(validateSchema(s,d),false);s.profile.tabs[0].blocks.at(-1).schemaId='11111111-1111-4111-8111-111111111111';assert.equal(validateSchema(s,d),true);
});

test('dictionary sort preserves Russian numeric collation and deterministic ID tie-break', () => {
    const rows = ['Машина 10','машина 2','Машина 02','Ель','Ёлка','Машина 1','Машина 2',null,2,10].map((name,i)=>({id:String(100-i),name}));
    const schema = {columns:[{field:'name',sortable:true}],search:[],filters:[]};
    for (const direction of [1,-1]) {
        const previous = [...rows].sort((a,b)=>direction*((typeof a.name==='number'&&typeof b.name==='number'?a.name-b.name:String(a.name??'').localeCompare(String(b.name??''),'ru',{numeric:true}))||a.id.localeCompare(b.id)));
        assert.deepEqual(filterEntities(rows,schema,'',{},'name',direction),previous);
    }
    assert.equal(rows[0].name,'Машина 10');
});

test('dictionary search trims input and ignores case', () => {
    const schema = {columns: [], search: ['name'], filters: []};
    const rows = [{id:'a',name:'Mr.Amperage'},{id:'b',name:'Разрез Северный'}];
    assert.deepEqual(filterEntities(rows,schema,' AMP ',{},'',1).map(r=>r.id),['a']);
    assert.deepEqual(filterEntities(rows,schema,'север',{},'',1).map(r=>r.id),['b']);
    assert.deepEqual(filterEntities(rows,schema,'южный',{},'',1),[]);
});
