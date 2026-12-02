import type { DataStoreSource } from '../../services/data-store/data-store';
const readerEvents = ['jsonengine.schema.organizations.updated', 'jsonengine.schema.administrators.updated', 'jsonengine.schema.users.updated', 'jsonengine.schema.roles.updated'] as const;
export const schemaSourceById = (id: string): DataStoreSource | null => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) && id !== '00000000-0000-0000-0000-000000000000'
    ? { url: `/api/json-engine/schemas/${id.toLowerCase()}`, events: [...readerEvents, 'jsonengine.schema.updated'], single: true, eventId: id.toLowerCase() } : null;
