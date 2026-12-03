import test from 'node:test';
import assert from 'node:assert/strict';
import './support/typescript-imports.mjs';
const { createJsonEngineSourceRegistry } = await import('../src/app/modules/json-engine/registry/source-registry.ts');
const { tenantResource } = await import('../src/app/modules/enterprise/sources/enterprise-resource.ts');
const { enterpriseSources } = await import('../src/app/modules/enterprise/sources/index.ts');
const { authenticationSources } = await import('../src/app/modules/authentication/sources/index.ts');
const jsonEngineSources = createJsonEngineSourceRegistry([...enterpriseSources, ...authenticationSources]);

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ITEM = '33333333-3333-4333-8333-333333333333';
const principal = (kind, permissions, enterpriseId = kind === 'system' ? null : A) => ({
    user: { id: ITEM, enterpriseId, isActive: true },
    role: { id: ITEM, kind, enterpriseId },
    permissions,
});
const system = (...grants) => ({ principal: principal('system', grants) });
const tenant = (...grants) => ({ principal: principal('custom', grants) });

test('registry exposes three directory descriptions without acquiring any stores', () => {
    assert.deepEqual(jsonEngineSources.list().map(d => d.key), ['organizations', 'users', 'roles']);
    assert.equal(jsonEngineSources.get('permissions').lookupOnly, true);
    assert.equal(jsonEngineSources.get('missing'), undefined);
    assert.equal(jsonEngineSources.source('organizations', { principal: null }), null);
    assert.equal(jsonEngineSources.source('missing', system('enterprise.read')), null);
    let resolutions = 0;
    const base = jsonEngineSources.get('organizations');
    const registry = createJsonEngineSourceRegistry([{...base, metadata: undefined, relations: [], resource: () => { resolutions++; return '/api/enterprises'; }}]);
    registry.list(); registry.get('organizations');
    assert.equal(resolutions, 0);
    registry.source('organizations', system('schema.manage'));
    assert.equal(resolutions, 0);
    registry.source('organizations', system('enterprise.read'));
    assert.equal(resolutions, 1);
});

test('global organizations preserve the existing DataStore contract', () => {
    const ctx = system('enterprise.read');
    const events = ['enterprise.created', 'enterprise.updated', 'enterprise.activity.changed'];
    assert.deepEqual(jsonEngineSources.source('organizations', ctx), { url: '/api/enterprises', events, entityReads: true, order: 'createdAt' });
    assert.deepEqual(jsonEngineSources.source('organizations', ctx, A), { url: `/api/enterprises/${A}`, events, single: true, eventId: A });
    assert.equal(jsonEngineSources.source('organizations', tenant('enterprise.read')), null);
    assert.equal(jsonEngineSources.source('organizations', system('schema.manage')), null);
});

test('organization relation supplies the parent context and scoped administrator events', () => {
    const ctx = system('enterprise.read', 'enterprise.admin.manage');
    const relation = jsonEngineSources.relation('organizations', 'administrators', ctx, B);
    assert.equal(relation.key, 'users');
    assert.equal(relation.context.organizationId, B);
    assert.deepEqual(jsonEngineSources.source(relation.key, relation.context), { url: `/api/enterprises/${B}/users`, events: ['enterprise.admin.changed'], enterpriseId: B, entityReads: true, order: 'login' });
    assert.deepEqual(jsonEngineSources.source(relation.key, relation.context, ITEM), { url: `/api/enterprises/${B}/users/${ITEM}`, events: ['enterprise.admin.changed'], enterpriseId: B, single: true, eventId: ITEM });
    assert.equal(jsonEngineSources.source('users', ctx), null);
    assert.equal(jsonEngineSources.source('users', { ...tenant('enterprise.admin.manage'), organizationId: B }), null);
    assert.equal(jsonEngineSources.relation('organizations', 'administrators', system('enterprise.read'), A), null);
    assert.equal(jsonEngineSources.relation('organizations', 'missing', ctx, A), null);
});

test('tenant sources resolve from the authenticated tenant, never from arbitrary JSON', () => {
    const ctx = tenant('user.read', 'role.read');
    const users = jsonEngineSources.source('users', ctx);
    assert.equal(users.url, `/api/enterprises/${A}/users`);
    assert.deepEqual(users.events, ['user.created', 'user.updated', 'user.activity.changed']);
    assert.equal(users.entityReads, true);
    assert.equal(jsonEngineSources.source('users', { ...ctx, organizationId: B }), null);
    assert.equal(jsonEngineSources.source('roles', { ...ctx, organizationId: B }), null);
    assert.equal(jsonEngineSources.source('roles', ctx, '../roles'), null);
    assert.equal(jsonEngineSources.source('users', system('user.read')), null);
    assert.equal(jsonEngineSources.source('users', { principal: { ...ctx.principal, user: { ...ctx.principal.user, isActive: false } } }), null);
    assert.equal(jsonEngineSources.source('roles', { principal: { ...ctx.principal, role: { ...ctx.principal.role, enterpriseId: B } } }), null);
    assert.deepEqual(jsonEngineSources.source('roles', ctx), jsonEngineSources.source('roles', { ...ctx, organizationId: A }));
    const lookup = jsonEngineSources.source('permissions', ctx);
    assert.equal(lookup.url, `/api/enterprises/${A}/permissions`);
    assert.equal(lookup.entityReads, undefined);
    assert.equal(jsonEngineSources.source('permissions', ctx, ITEM), null);
});

test('mutation dispatch uses only registered routes and requires the appropriate grants', () => {
    const ctx = system('enterprise.read', 'enterprise.create', 'enterprise.activate');
    const body = { name: 'Организация' };
    assert.deepEqual(jsonEngineSources.request('organizations', ctx, 'create', undefined, body), { method: 'POST', url: '/api/enterprises', body });
    assert.equal(jsonEngineSources.request('organizations', ctx, 'create', ITEM, body), null);
    assert.equal(jsonEngineSources.request('organizations', ctx, 'edit', ITEM, body), null);
    assert.equal(jsonEngineSources.request('organizations', ctx, 'delete', ITEM, null), null);
    assert.equal(jsonEngineSources.request('organizations', ctx, 'activity', ITEM, { isActive: false }), null);
    assert.deepEqual(jsonEngineSources.request('organizations', ctx, 'activity', ITEM, { isActive: true }), { method: 'PATCH', url: `/api/enterprises/${ITEM}/activity`, body: { isActive: true } });
    assert.equal(jsonEngineSources.request('organizations', ctx, 'activity', ITEM, { isActive: 'yes' }), null);
    const admin = { ...system('enterprise.admin.manage'), organizationId: B };
    assert.equal(jsonEngineSources.request('users', admin, 'password', ITEM, { password: 'sample' }).url, `/api/enterprises/${B}/users/${ITEM}/password`);
    const user = tenant('user.read', 'user.password.reset');
    assert.equal(jsonEngineSources.request('users', user, 'password', ITEM, { password: 'sample' }).url, `/api/enterprises/${A}/users/${ITEM}/password`);
    assert.equal(jsonEngineSources.request('users', { ...user, organizationId: B }, 'password', ITEM, {}), null);
    assert.equal(jsonEngineSources.request('users', user, 'password', undefined, {}), null);
    assert.equal(jsonEngineSources.request('users', user, 'password', '../bad', {}), null);
    assert.equal(jsonEngineSources.request('roles', tenant('role.read', 'role.update'), 'edit', ITEM, {}), null);
    assert.equal(jsonEngineSources.request('roles', tenant('role.read', 'role.delete'), 'delete', ITEM, null).method, 'DELETE');
    assert.equal(jsonEngineSources.request('permissions', tenant('role.read', 'role.permissions.manage'), 'edit', ITEM, {}), null);
});

test('unknown and mismatched metadata is rejected when registering a source', () => {
    const def = jsonEngineSources.get('organizations');
    const admin = jsonEngineSources.get('users');
    for (const metadata of [
        {...def.metadata,code:'users'},
        {...def.metadata,actions:[{key:'delete',label:'Delete'}]},
        {...def.metadata,relations:[{key:'users',source:'users'}]},
    ]) assert.throws(()=>createJsonEngineSourceRegistry([{...def,metadata},admin]),/Invalid source metadata/);
    assert.throws(()=>createJsonEngineSourceRegistry([{...def,schemaEvent:undefined},admin]),/Invalid source metadata/);
    assert.throws(()=>createJsonEngineSourceRegistry([{...def,schemaEvent:'schema.users.changed'},admin]),/Invalid schema event/);
});

test('registration fails for ambiguous keys and missing relation targets', () => {
    const def = jsonEngineSources.get('organizations');
    const admin = jsonEngineSources.get('users');
    assert.throws(() => createJsonEngineSourceRegistry([def, def]), /Invalid dictionary source/);
    assert.throws(() => createJsonEngineSourceRegistry([def]), /Unknown related dictionary source/);
    assert.throws(() => createJsonEngineSourceRegistry([{...def, actions:[def.actions[0],def.actions[0]]},admin]), /Invalid dictionary action/);
    assert.throws(() => createJsonEngineSourceRegistry([{...def, resource:'enterprises/anything'},admin]), /Invalid dictionary source/);
    const unsafe = createJsonEngineSourceRegistry([{...def, resource:()=>'/api/enterprises/../auth'},admin]);
    assert.equal(unsafe.source('organizations', system('enterprise.read')), null);
    for (const events of [['stream.ready'], ['bad-event.changed'], ['a.' + 'x'.repeat(119)], ['enterprise.created', 'enterprise.created']]) {
        assert.throws(() => createJsonEngineSourceRegistry([{...def, events},admin]), /Invalid dictionary source/);
    }
    assert.throws(() => createJsonEngineSourceRegistry([{...def, key:'bad-key', schemaEvent:'schema.bad-key.changed', metadata:undefined, relations:[]}]), /Invalid schema event/);
    const custom = createJsonEngineSourceRegistry([{...def, metadata:undefined, relations:[], key:'other', schemaEvent:undefined, resource:()=>'/api/some-other-module/entities'}]);
    assert.equal(custom.source('other',system('enterprise.read')).url, '/api/some-other-module/entities');
    assert.equal(tenantResource('users')('a/b'), '/api/enterprises/a%2Fb/users');
});

const context = (base, lookups = {}, parent = null, parentReady = false) => ({...base, lookups, parent, parentReady});
const ready = rows => ({ rows, ready: true, busy: false, error: '' });
const behavior = (key, scope) => jsonEngineSources.get(key, scope).behavior;

test('all three directories register non-component behavior and lazy lookup declarations', () => {
    for (const source of jsonEngineSources.list()) {
        assert.equal(typeof source.behavior.project, 'function');
        assert.equal(typeof source.behavior.prepare, 'function');
    }
    const c = context(tenant('role.read', 'role.permissions.manage'));
    assert.deepEqual(behavior('roles').activeLookups(c, null), []);
    assert.deepEqual(behavior('roles').activeLookups(c, 'create'), ['permissions']);
    assert.deepEqual(behavior('roles').activeLookups(context(tenant('role.read')), 'edit'), []);
    assert.deepEqual(behavior('users').activeLookups(c, null), ['roles']);
});

test('organization behavior validates input and refuses stale activity confirmation', () => {
    const b = behavior('organizations'), c = context(system('enterprise.create', 'enterprise.activate'));
    assert.equal(b.canCreate(c), true);
    assert.equal(b.draft(null).timezone, 'UTC');
    assert.ok(b.prepare('create', null, { name: '', timezone: 'UTC' }, c).error);
    assert.deepEqual(b.prepare('create', null, { name: '  Организация ', timezone: 'UTC' }, c), { body: { name: 'Организация', description: '', timezone: 'UTC' } });
    const item = { id: A, isActive: false };
    assert.deepEqual(b.actions(item, c).map(a => a.id), ['activity']);
    assert.deepEqual(b.prepare('activity', item, {}, c), { body: { isActive: true } });
    assert.ok(b.checkTarget('activity', item, { ...item, isActive: true }));
});

test('account behavior requires a confirmed active parent and preserves password validation', () => {
    const b = behavior('users', 'organization'), base = {...system('enterprise.admin.manage'), organizationId: A};
    assert.equal(b.canCreate(context(base, {}, {id: A, isActive: true}, false)), false);
    assert.equal(b.canCreate(context(base, {}, {id: B, isActive: true}, true)), false);
    assert.equal(b.canCreate(context(base, {}, {id: A, isActive: false}, true)), false);
    const c = context(base, {}, {id: A, isActive: true}, true);
    assert.equal(b.canCreate(c), true);
    assert.ok(b.prepare('create', null, {login: 'user', password:'abcd', confirmation:'no'}, c).error);
    assert.deepEqual(b.prepare('create', null, {login: 'user', password:'abcd', confirmation:'abcd'}, c), {body:{login:'user',firstName:'',lastName:'',middleName:'',password:'abcd'}});
    assert.deepEqual(b.actions({id:ITEM},c), []);
    assert.deepEqual(b.prepare('password', {id:A}, {password:'abcd',confirmation:'abcd'}, c), {body:{password:'abcd'}});
});

test('user behavior excludes built-in roles and roles with unavailable permissions', () => {
    const b = behavior('users');
    const base = tenant('user.read','user.create','role.read','user.update');
    const roles = [{id:A,kind:'custom',name:'Allowed',permissions:['user.read']}, {id:B,kind:'custom',name:'Forbidden',permissions:['role.delete']}, {id:ITEM,kind:'administrator',name:'Administrator',permissions:[]}];
    const c = context(base, {roles:ready(roles)});
    assert.equal(b.canCreate(c), true);
    assert.deepEqual(b.options(c).roleId.map(o=>o.value), [A]);
    assert.equal(b.canCreate(context(base, {roles:{...ready(roles),ready:false}})), false);
    assert.deepEqual(b.actions({id:B,roleId:B},c), []);
    assert.deepEqual(b.actions({id:ITEM,roleId:A},c), []);
    assert.ok(b.prepare('edit',{id:B},{login:'test',roleId:B},c).error);
    assert.equal(b.project({id:B,roleId:A,firstName:'Иван',lastName:'Иванов'},c).fullName,'Иванов Иван');
    assert.equal(b.project({id:B,roleId:A},c).roleName,'Allowed');
});

test('role behavior protects built-in/current role, checks catalog and excludes unauthorized grants', () => {
    const b=behavior('roles');
    const base=tenant('role.read','role.create','role.update','role.permissions.manage','role.delete','user.read');
    const c=context(base,{permissions:ready([{id:A,code:'user.read',name:'Read'}])});
    assert.deepEqual(b.actions({id:A,kind:'administrator',permissions:[]},c),[]);
    assert.deepEqual(b.actions({id:ITEM,kind:'custom',permissions:[]},c),[]);
    assert.deepEqual(b.actions({id:A,kind:'custom',permissions:['user.read']},c).map(a=>a.id),['edit','delete']);
    assert.ok(b.prepare('create',null,{name:'Administrator',permissions:[]},c).error);
    assert.ok(b.prepare('create',null,{name:'Dispatcher',permissions:['role.delete']},c).error);
    assert.deepEqual(b.prepare('create',null,{name:'Dispatcher',permissions:['user.read','user.read']},c),{body:{name:'Dispatcher',description:'',permissions:['user.read']}});
    const noGrant=context(tenant('role.read','role.create'));
    assert.ok(b.prepare('create',null,{name:'Dispatcher',permissions:['user.read']},noGrant).error);
    assert.deepEqual(b.dialog('create',null,noGrant).hidden,['permissions']);
});

test('schema reads by UUID use the existing protected endpoint and filter all schema-reader invalidations by ID', async () => {
    const {schemaSourceById} = await import('../src/app/modules/json-engine/schema-source.ts');
    const source = schemaSourceById(A.toUpperCase(),jsonEngineSources.schemaEvents());
    assert.equal(source.url, `/api/schemas/${A}`);
    assert.equal(source.eventId, A);
    assert.equal(source.single, true);
    assert.equal(source.events.length, 5);
    assert.equal(schemaSourceById('../by-code/users',[]), null);
    assert.equal(schemaSourceById('00000000-0000-0000-0000-000000000000',[]), null);
});

test('all dictionary metadata lives in the trusted frontend source registration', () => {
    for (const source of jsonEngineSources.list()) {
        assert.equal(jsonEngineSources.metadata(source.key).code, source.key);
        assert.ok(source.metadata.fields.length > 0);
        assert.equal(source.schemaEvent,`schema.${source.key}.changed`);
    }
    assert.equal(jsonEngineSources.metadata('permissions'), undefined);
    assert.equal(jsonEngineSources.metadata('unknown'), undefined);
    assert.equal(jsonEngineSources.metadata('users').fields.find(f=>f.key==='password').type, 'password');
    assert.equal(jsonEngineSources.metadata('roles').fields.find(f=>f.key==='permissions').keepInForm, true);
});
test('opaque schema records attach local metadata and reject malformed presentation', async () => {
    const { attachDefinition } = await import('../src/app/modules/json-engine/schema.ts');
    const schema = {type:'dictionary',source:'organizations',title:'Организации',columns:[{field:'name',label:'Имя',width:200,sortable:true}],search:[],filters:[],profile:{titleField:'name',tabs:[{id:'main',label:'Основное',blocks:[{kind:'fields',label:'Сведения',columns:1,fields:[{field:'name',label:'Имя'}]}]}]},form:[{field:'name',label:'Имя'},{field:'timezone',label:'Часовой пояс'}],actions:[]};
    const record = {id:A,name:'Справочник',createdAt:'',updatedAt:'',schema,definition:{code:'forged',fields:[]}};
    assert.equal(attachDefinition(record,jsonEngineSources.metadata).definition,jsonEngineSources.metadata('organizations'));
    for (const raw of [null, [], {source:'unknown'}, {source:'organizations',columns:'bad'}, {...schema,script:'x'}]) {
        assert.equal(attachDefinition({...record,schema:raw},jsonEngineSources.metadata),null);
    }
    const broken = {source:'organizations',columns:'bad'};
    const repair=attachDefinition({...record,schema:broken},jsonEngineSources.metadata,true);
    assert.deepEqual(repair.invalidDocument,broken);
    assert.deepEqual(repair.schema.columns,[]);
    assert.equal(repair.schema.source,'organizations');
});

test('source-owned preview fixtures are fresh, local and preserve projected fields', () => {
    for (const d of jsonEngineSources.list()) {
        const fixture = d.preview();
        assert.ok(fixture.rows.length > 0);
        assert.notStrictEqual(fixture.rows,d.preview().rows);
        assert.ok(fixture.rows.every(r=>typeof r.id==='string' && !('password' in r)));
    }
    assert.equal(jsonEngineSources.get('users').preview().rows[0].roleName,'Диспетчер');
    assert.equal(jsonEngineSources.get('roles').preview().rows[0].permissionNames[0],'Просмотр пользователей');
});


test('users has one identity and two disjoint access contexts', () => {
    assert.equal(jsonEngineSources.get('administrators'), undefined);
    assert.equal(jsonEngineSources.contexts('users').length, 2);
    assert.equal(jsonEngineSources.contexts('users').every(d => d.key === 'users'), true);
    const own = jsonEngineSources.get('users'), related = jsonEngineSources.get('users', 'organization');
    assert.equal(own.permission, 'user.read');
    assert.equal(related.permission, 'enterprise.admin.manage');
    assert.equal(jsonEngineSources.resolve('users', tenant('user.read')), own);
    assert.equal(jsonEngineSources.resolve('users', {...system('enterprise.admin.manage'), organizationId:B}), related);
    assert.equal(jsonEngineSources.resolve('users', system('enterprise.admin.manage')), undefined);
    assert.equal(jsonEngineSources.resolve('users', {...system('user.read'), organizationId:B}), undefined);
    assert.equal(jsonEngineSources.resolve('users', {...tenant('enterprise.admin.manage'), organizationId:A}), undefined);
    assert.equal(own.metadata.fields.some(f=>f.key==='roleId'), true);
    assert.equal(related.metadata.fields.some(f=>f.key==='roleId'), false);
    assert.equal(related.metadata.scope,'organization');
    assert.equal(related.preview().rows[0].roleName,'Администратор организации');
    assert.ok(jsonEngineSources.schemaEvents().includes('schema.users.organization.changed'));
    assert.ok(!jsonEngineSources.schemaEvents().includes('schema.administrators.changed'));
});

test('stored user schemas attach only their explicit context metadata', async () => {
    const { attachDefinition, validateSchema } = await import('../src/app/modules/json-engine/schema.ts');
    const own = jsonEngineSources.metadata('users'), related = jsonEngineSources.metadata('users','organization');
    const make = d => ({type:'dictionary',source:'users',...(d.scope?{scope:d.scope}:{}),title:'Учётные записи',columns:[{field:'login',label:'Логин',width:200,sortable:true}],search:[],filters:[],profile:{titleField:'login',tabs:[{id:'main',label:'Основное',blocks:[{kind:'fields',label:'Сведения',columns:1,fields:[{field:'login',label:'Логин'}]}]}]},form:d.fields.filter(f=>f.editable&&f.required).map(f=>({field:f.key,label:f.label})),actions:[]});
    const record = schema => ({id:A,name:'Справочник',createdAt:'',updatedAt:'',schema});
    assert.equal(attachDefinition(record(make(own)), jsonEngineSources.metadata).definition, own);
    assert.equal(attachDefinition(record(make(related)), jsonEngineSources.metadata).definition, related);
    assert.equal(validateSchema(make(related),own),false);
    assert.equal(validateSchema(make(own),related),false);
    assert.equal(attachDefinition(record({...make(own),scope:'organization'}),jsonEngineSources.metadata),null);
    assert.equal(attachDefinition(record({...make(own),scope:null}),jsonEngineSources.metadata),null);
    assert.equal(attachDefinition(record({...make(related),source:'administrators'}),jsonEngineSources.metadata),null);
    const relation = jsonEngineSources.metadata('organizations').relations[0];
    assert.deepEqual(relation,{key:'administrators',label:'Администраторы',source:'users',scope:'organization'});
});

test('selected System uses tenant dictionaries and cannot request foreign or global resources', () => {
    const ctx = {principal:{...principal('system',['user.read','role.read','enterprise.read','enterprise.admin.manage']),activeEnterpriseId:A}};
    assert.equal(jsonEngineSources.source('users',ctx).url, `/api/enterprises/${A}/users`);
    assert.equal(jsonEngineSources.source('roles',ctx).url, `/api/enterprises/${A}/roles`);
    assert.equal(jsonEngineSources.resolve('users',ctx).scope,'enterprise');
    assert.equal(jsonEngineSources.source('users',{...ctx,organizationId:B}),null);
    assert.equal(jsonEngineSources.source('organizations',ctx),null);
});
