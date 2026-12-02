import type { DataStoreSource } from '../../services/data-store/data-store';

// Compatibility with the current API. The final menu binds UUIDs, not these keys.
export type RegisteredSchemaCode = 'organizations' | 'administrators' | 'users' | 'roles';
const readerEvents = ['jsonengine.schema.organizations.updated', 'jsonengine.schema.administrators.updated', 'jsonengine.schema.users.updated', 'jsonengine.schema.roles.updated'] as const;
export const schemaSource = (code: RegisteredSchemaCode): DataStoreSource => ({ url: `/api/json-engine/schemas/by-code/${code}`, events: [`jsonengine.schema.${code}.updated`], single: true });
export const schemaSourceById = (id: string): DataStoreSource | null => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) && id !== '00000000-0000-0000-0000-000000000000'
    ? { url: `/api/json-engine/schemas/${id.toLowerCase()}`, events: [...readerEvents, 'jsonengine.schema.updated'], single: true, eventId: id.toLowerCase() } : null;
