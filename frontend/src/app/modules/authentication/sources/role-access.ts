import type { Entity } from '../../json-engine/schema';
import type { JsonEngineBehaviorContext } from '../../json-engine/registry/source.types';
import { allowed, text } from '../../json-engine/registry/source-helpers';

export const roleName = (role: Entity) => role['kind'] === 'administrator' ? 'Администратор организации' : text(role['name']);
export const canGrantRole = (role: Entity, c: JsonEngineBehaviorContext) => role['kind'] === 'custom' && Array.isArray(role['permissions']) && role['permissions'].every(p => typeof p === 'string' && allowed(c, p));
