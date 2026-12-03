import type { Entity } from '../../json-engine/schema';
import type { JsonEngineBehaviorContext } from '../../json-engine/registry/source.types';
import { allowed } from '../../json-engine/registry/source-helpers';
import { formatRoleName } from '../account-labels';

export const roleName = (role: Entity) => formatRoleName(role['kind'] === 'administrator' ? 'administrator' : 'custom', role['name']);
export const canGrantRole = (role: Entity, c: JsonEngineBehaviorContext) => role['kind'] === 'custom' && Array.isArray(role['permissions']) && role['permissions'].every(p => typeof p === 'string' && allowed(c, p));
