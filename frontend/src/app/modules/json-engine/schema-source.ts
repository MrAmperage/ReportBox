import type { DataStoreSource } from '../../services/data-store/data-store';
export const schemaSourceById = (id: string, readerEvents: DataStoreSource['events']): DataStoreSource | null => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) && id !== '00000000-0000-0000-0000-000000000000'
    ? { url: `/api/schemas/${id.toLowerCase()}`, events: [...readerEvents, 'schema.changed'], single: true, eventId: id.toLowerCase() } : null;
