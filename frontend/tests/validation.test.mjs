import test from 'node:test';
import assert from 'node:assert/strict';
import { isEntityUUID } from '../src/app/shared/validation/uuid.ts';
import { isPublicEventName } from '../src/app/services/events/event.types.ts';

test('entity UUID validation accepts canonical IDs and rejects nil, malformed and non-string values', () => {
    const id = 'a1111111-1111-4111-8111-111111111111';
    for (const valid of [id, id.toUpperCase()]) assert.equal(isEntityUUID(valid), true);
    for (const invalid of ['', null, undefined, {}, [id], id + '\n', '00000000-0000-0000-0000-000000000000', id.replaceAll('-', ''), '../' + id]) {
        assert.equal(isEntityUUID(invalid), false);
    }
});

test('public event names match the server grammar, length and reserved ready name', () => {
    for (const valid of ['transport.changed', 'schema.users.organization.changed', 'a.' + 'b'.repeat(118), 'transport.state_changed']) {
        assert.equal(isPublicEventName(valid), true);
    }
    for (const invalid of ['stream.ready', 'Transport.changed', 'transport', 'transport..changed', 'transport.x-y', 'transport.changed\n', 'a.' + 'b'.repeat(119), null, ['transport.changed']]) {
        assert.equal(isPublicEventName(invalid), false);
    }
});
