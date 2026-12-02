import type { DataStoreSource } from '../../services/data-store/data-store';
export type RegisteredSchemaCode = 'organizations' | 'administrators' | 'users' | 'roles';
export const schemaSource = (code: RegisteredSchemaCode): DataStoreSource => ({ url: `/api/json-engine/schemas/by-code/${code}`, events: [`jsonengine.schema.${code}.updated`], single: true });
