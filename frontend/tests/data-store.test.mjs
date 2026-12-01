import test from 'node:test';
import assert from 'node:assert/strict';
import { appendPage, PAGE_SIZE, shouldLoadMore } from '../src/app/services/data-store/page-state.ts';
import { StoreLeases } from '../src/app/services/data-store/lease-registry.ts';
import { matches, loginValid, passwordValid, tenantURL } from '../src/app/modules/management/management.types.ts';

const entity = (id, name=id) => ({id, name});
test('paging preserves exact identities, advances by raw count and recognizes only short pages as end', () => {
    const first = appendPage([], 0, [entity('a'),entity('b')], 2);
    assert.deepEqual(first, {rows:[entity('a'),entity('b')],offset:2,done:false});
    const next = appendPage(first.rows, first.offset, [entity('b','changed'),entity('c')], 2);
    assert.deepEqual(next, {rows:[entity('a'),entity('b','changed'),entity('c')],offset:4,done:false});
    assert.deepEqual(appendPage(next.rows, next.offset, [], 2), {...next,done:true});
    assert.equal(appendPage([],0,[entity('a')],PAGE_SIZE).done,true);
});
test('load more threshold works for empty, short and long visible lists', () => {
    assert.equal(shouldLoadMore(0,0),true);
    assert.equal(shouldLoadMore(0,100),false);
    assert.equal(shouldLoadMore(87,100),false);
    assert.equal(shouldLoadMore(88,100),true);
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
