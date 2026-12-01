import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeEntity, uniqueEntities, ReadQueue } from '../src/app/services/data-store/entity-state.ts';
import { StoreLeases } from '../src/app/services/data-store/lease-registry.ts';
import { matches, loginValid, passwordValid, tenantURL } from '../src/app/modules/management/management.types.ts';

const entity = (id, name=id) => ({id, name});
test('snapshot and point changes use exact identities, including deletion', () => {
    const rows = uniqueEntities([entity('a'),entity('b'),entity('a','new')]);
    assert.deepEqual(rows,[entity('a','new'),entity('b')]);
    assert.deepEqual(mergeEntity(rows,'b',entity('b','changed')),[entity('a','new'),entity('b','changed')]);
    assert.deepEqual(mergeEntity(rows,'c',entity('c')),[...rows,entity('c')]);
    assert.deepEqual(mergeEntity(rows,'a',null),[entity('b')]);
    assert.throws(()=>mergeEntity(rows,'a',entity('b')));
});
test('read queue preserves all distinct invalidations during snapshot and point reads', () => {
    const q = new ReadQueue();
    q.all(); q.entity('a');
    assert.deepEqual(q.take(),{kind:'snapshot'});
    q.entity('a'); q.entity('b'); q.entity('a');
    assert.deepEqual(q.take(),{kind:'entity',id:'a'});
    q.entity('a'); // arrived while reading a
    assert.deepEqual(q.take(),{kind:'entity',id:'b'});
    assert.deepEqual(q.take(),{kind:'entity',id:'a'});
    assert.equal(q.take(),undefined);
});
test('reconnect supersedes older point reads; queue overflow requests a snapshot', () => {
    const q = new ReadQueue();
    q.entity('a'); q.all(); q.entity('b');
    assert.deepEqual(q.take(),{kind:'snapshot'});
    q.entity('b'); assert.deepEqual(q.take(),{kind:'entity',id:'b'});
    for (let i=0;i<257;i++) q.entity(String(i));
    assert.deepEqual(q.take(),{kind:'snapshot'});
    q.entity('after'); q.clear(); assert.equal(q.take(),undefined);
});
test('leases are lazy, share by scope/resource and dispose only after final release', () => {
    const leases = new StoreLeases(); let made=0, stopped=0;
    const create=()=>{made++;return {dispose(){stopped++;}};};
    assert.equal(made,0);
    const a=leases.acquire('/api/enterprises/A/roles','roles',create);
    const b=leases.acquire('/api/enterprises/A/roles','roles',create);
    const c=leases.acquire('/api/enterprises/B/roles','roles',create);
    assert.equal(a.value,b.value);assert.notEqual(a.value,c.value);assert.equal(made,2);
    assert.throws(()=>leases.acquire('/api/enterprises/A/roles','different',create));
    a.release();a.release();assert.equal(stopped,0);
    b.release();assert.equal(stopped,1);
    const d=leases.acquire('/api/enterprises/A/roles','roles',create);assert.notEqual(d.value,a.value);
    leases.dispose();assert.equal(stopped,3);
    c.release();d.release();leases.dispose();assert.equal(stopped,3);
    assert.equal(leases.acquire('/api/enterprises/A/roles','roles',create),null);assert.equal(made,3);
});
test('management search ignores case but validation preserves case-sensitive logins', () => {
    assert.equal(matches(' AMP ', 'Mr.Amperage'),true);
    assert.equal(matches('север', 'Разрез Северный'),true);
    assert.equal(matches('южный', 'Разрез Северный'),false);
    assert.equal(loginValid('Mr.Amperage'),true);
    assert.equal(loginValid('MR.AMPERAGE'),true);
    assert.equal(loginValid('Mr.Аmperage'),false); // Cyrillic A
    assert.equal(passwordValid(' абв'),true);
    assert.equal(passwordValid('123'),false);
    assert.equal(passwordValid('abcd\0'),false);
    assert.equal(tenantURL('a/b'),'/api/enterprises/a%2Fb');
});
