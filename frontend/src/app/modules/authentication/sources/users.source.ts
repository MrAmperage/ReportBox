import type { JsonEngineSourceDefinition } from '../../json-engine/registry/source.types';
import { tenantResource } from '../../enterprise/sources/enterprise-resource';
import { accountActions, accountBehavior, accountMetadata } from './account-source';
import { accountPreview } from './account-preview';

const common = { key: 'users', name: 'Пользователи', resource: tenantResource('users'), order: 'login', entityReads: true, relations: [] } as const;

/** A single resource with two trusted access contexts. No second registration. */
export const usersSource: JsonEngineSourceDefinition = {
    ...common, scope: 'enterprise', permission: 'user.read',
    schemaEvent: 'schema.users.changed',
    events: ['user.created', 'user.updated', 'user.activity.changed'],
    actions: accountActions(false), behavior: accountBehavior(false), metadata: accountMetadata(false), preview: () => accountPreview(false),
    organization: {
        ...common, scope: 'organization', permission: 'enterprise.admin.manage',
        schemaEvent: 'schema.users.organization.changed', events: ['enterprise.admin.changed'],
        actions: accountActions(true), behavior: accountBehavior(true), metadata: accountMetadata(true), preview: () => accountPreview(true),
    },
};
