import type { JsonEngineSourceDefinition } from '../../json-engine/registry/source.types';
import { tenantResource } from '../../enterprise/sources/enterprise-resource';
import { accountActions, accountBehavior, accountMetadata } from './account-source';
import { accountPreview } from './account-preview';

export const usersSource: JsonEngineSourceDefinition = {
    key: 'users', name: 'Пользователи', scope: 'enterprise', permission: 'user.read', resource: tenantResource('users'),
    schemaEvent: 'schema.users.changed',
    events: ['user.created', 'user.updated', 'user.activity.changed'], order: 'login', entityReads: true, actions: accountActions(false), relations: [], behavior: accountBehavior(false), metadata: accountMetadata(false), preview: () => accountPreview(false),
};
