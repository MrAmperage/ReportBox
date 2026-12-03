const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nilUUID = '00000000-0000-0000-0000-000000000000';

/** A non-zero UUID in canonical hyphenated form; case-insensitive. */
export function isEntityUUID(value: unknown): value is string {
    return typeof value === 'string' && value.length === 36 && uuidPattern.test(value) && value !== nilUUID;
}
