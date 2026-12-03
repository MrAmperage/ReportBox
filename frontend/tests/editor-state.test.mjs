import test from 'node:test';
import assert from 'node:assert/strict';
import { moveItem, removeItem } from '../src/app/shared/collections/ordered-collection.ts';
import { DraftRegistry } from '../src/app/services/drafts/draft-registry.ts';

test('ordered collection moves only valid items, preserving identity and boundary order', () => {
    const a = {id: 'a'}, b = {id: 'b'}, c = {id: 'c'};
    const rows = [a, b, c];
    assert.equal(moveItem(rows, 0, -1), false);
    assert.equal(moveItem(rows, 3, -1), false);
    assert.equal(moveItem(rows, 1, 0), false);
    assert.equal(moveItem(rows, 0.5, 1), false);
    assert.deepEqual(rows, [a, b, c]);
    assert.equal(moveItem(rows, 1, -1), true);
    assert.equal(rows[0], b);
    assert.deepEqual(rows, [b, a, c]);
    assert.equal(removeItem(rows, -1), false);
    assert.equal(removeItem(rows, 3), false);
    assert.equal(removeItem(rows, 1), true);
    assert.deepEqual(rows, [b, c]);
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
