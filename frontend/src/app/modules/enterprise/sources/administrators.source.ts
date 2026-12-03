import type { JsonEngineSourceDefinition } from '../../json-engine/registry/source.types';
import { tenantResource } from './enterprise-resource';
import { accountActions, accountBehavior, accountMetadata } from '../../authentication/sources/account-source';
import { accountPreview } from '../../authentication/sources/account-preview';

export const administratorsSource: JsonEngineSourceDefinition = {
    key: 'administrators', name: 'Администраторы', scope: 'organization', permission: 'enterprise.admin.manage', resource: tenantResource('users'),
    schemaEvent: 'schema.administrators.changed',
    events: ['enterprise.admin.changed'], order: 'login', entityReads: true, actions: accountActions(true), relations: [], behavior: accountBehavior(true), metadata: accountMetadata(true), preview: () => accountPreview(true),
};
