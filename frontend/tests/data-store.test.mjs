import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeEntity, uniqueEntities, ReadQueue } from '../src/app/services/data-store/entity-state.ts';
import { StoreLeases } from '../src/app/services/data-store/lease-registry.ts';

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


test('sorted point changes preserve order and use logarithmic comparisons', () => {
    let comparisons = 0;
    const compare = (a,b) => { comparisons++; return a.name.localeCompare(b.name) || a.id.localeCompare(b.id); };
    const rows = Array.from({length: 10000}, (_,i) => entity(String(i), String(i).padStart(5,'0')));
    for (const [id,value] of [['1',entity('1','99999')],['9999',entity('9999','00000')],['new',entity('new','05000')],['100',null]]) {
        const expected = mergeEntity(rows,id,value).sort(compare);
        comparisons = 0;
        assert.deepEqual(mergeEntity(rows,id,value,compare),expected);
        assert.ok(comparisons <= 14, `point update made ${comparisons} comparisons`);
    }
    assert.equal(rows[1].name,'00001');
    assert.throws(() => mergeEntity(rows,'1',entity('other'),compare));
});
