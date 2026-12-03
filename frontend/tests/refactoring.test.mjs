import test from 'node:test';
import assert from 'node:assert/strict';
import { filterEntities } from '../src/app/modules/json-engine/schema.ts';
import { loginValidationMessage, loginValid, newPasswordValidationMessage, passwordValidationMessage } from '../src/app/services/authentication/login-validation.ts';
import { permissionName } from '../src/app/services/authentication/permission-names.ts';
import { DraftRegistry } from '../src/app/services/drafts/draft-registry.ts';

test('dictionary sort preserves Russian numeric collation and deterministic ID tie-break', () => {
    const rows = ['Машина 10','машина 2','Машина 02','Ель','Ёлка','Машина 1','Машина 2',null,2,10].map((name,i)=>({id:String(100-i),name}));
    const schema = {columns:[{field:'name',sortable:true}],search:[],filters:[]};
    for (const direction of [1,-1]) {
        const previous = [...rows].sort((a,b)=>direction*((typeof a.name==='number'&&typeof b.name==='number'?a.name-b.name:String(a.name??'').localeCompare(String(b.name??''),'ru',{numeric:true}))||a.id.localeCompare(b.id)));
        assert.deepEqual(filterEntities(rows,schema,'',{},'name',direction),previous);
    }
    assert.equal(rows[0].name,'Машина 10');
});
test('login, account creation and password changes use identical password limits', () => {
    for (const password of ['', 'abc', '😀😀😀', '😀'.repeat(257), 'a'.repeat(1025), '12\u000034']) {
        assert.ok(passwordValidationMessage(password));
        assert.equal(loginValidationMessage('system',password),passwordValidationMessage(password));
        assert.equal(newPasswordValidationMessage(password,password),passwordValidationMessage(password));
    }
    for (const password of ['1234', '    ', '😀'.repeat(256), 'x'.repeat(1024)]) {
        assert.equal(newPasswordValidationMessage(password,password),'');
    }
    assert.equal(newPasswordValidationMessage('1234','1235'),'Пароли не совпадают.');
    assert.equal(loginValid(' Mr.Amperage '),true);
    assert.equal(loginValid('абв'),false);
    assert.equal(loginValid('a'.repeat(101)),false);
});
test('permission captions cover the global and tenant catalogs with safe fallback', () => {
    assert.equal(permissionName('user.read'),'Просмотр пользователей');
    assert.equal(permissionName('enterprise.read'),'Просмотр организаций');
    assert.equal(permissionName('schema.manage'),'Управление схемами справочников');
    assert.equal(permissionName('navigation.manage'),'Управление меню');
    assert.equal(permissionName('future.read','Новое право'),'Новое право');
    assert.equal(permissionName('constructor','Неизвестное право'),'Неизвестное право');
});
test('draft registry confirms only dirty live editors and releases destroyed editors', () => {
    const registry = new DraftRegistry();
    let dirty = false, saving = false, confirms = 0;
    const remove1 = registry.register(()=>dirty);
    const remove2 = registry.register(()=>saving);
    const cancel=()=>{confirms++;return false;};
    assert.equal(registry.confirmLeave(cancel),true);
    assert.equal(confirms,0);
    dirty=true;
    assert.equal(registry.confirmLeave(cancel),false);
    assert.equal(registry.confirmLeave(()=>true),true);
    assert.equal(registry.hasPending(),true); // confirmation must not itself discard data
    saving=true; remove1();
    assert.equal(registry.hasPending(),true);
    remove2(); remove2();
    assert.equal(registry.confirmLeave(cancel),true);
    assert.equal(confirms,1);
});

test('search ignores case and spaces; credential validation preserves ASCII case-sensitive logins', async () => {
    const schema={columns:[],search:['name'],filters:[]};
    const rows=[{id:'a',name:'Mr.Amperage'},{id:'b',name:'Разрез Северный'}];
    assert.deepEqual(filterEntities(rows,schema,' AMP ',{},'',1).map(r=>r.id),['a']);
    assert.deepEqual(filterEntities(rows,schema,'север',{},'',1).map(r=>r.id),['b']);
    assert.deepEqual(filterEntities(rows,schema,'южный',{},'',1),[]);
    assert.equal(loginValid('Mr.Amperage'),true);
    assert.equal(loginValid('MR.AMPERAGE'),true);
    assert.equal(loginValid('Mr.Аmperage'),false);
    assert.equal(passwordValidationMessage(' абв'),'');
    const {tenantResource}=await import('../src/app/modules/enterprise/sources/enterprise-resource.ts');
    assert.equal(tenantResource('users')('a/b'),'/api/enterprises/a%2Fb/users');
});
