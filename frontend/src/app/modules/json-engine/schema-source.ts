import type { DataStoreSource } from '../../services/data-store/data-store';
import { isEntityUUID } from '../../shared/validation/uuid';

export const schemaSourceById = (id: string, readerEvents: DataStoreSource['events']): DataStoreSource | null => isEntityUUID(id)
    ? { url: `/api/schemas/${id.toLowerCase()}`, events: [...readerEvents, 'schema.changed'], single: true, eventId: id.toLowerCase() } : null;
