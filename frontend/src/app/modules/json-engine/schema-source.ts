import type { DataStoreSource } from '../../services/data-store/data-store';
const readerEvents = ['schema.organizations.changed', 'schema.administrators.changed', 'schema.users.changed', 'schema.roles.changed'] as const;
export const schemaSourceById = (id: string): DataStoreSource | null => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) && id !== '00000000-0000-0000-0000-000000000000'
    ? { url: `/api/schemas/${id.toLowerCase()}`, events: [...readerEvents, 'schema.changed'], single: true, eventId: id.toLowerCase() } : null;
