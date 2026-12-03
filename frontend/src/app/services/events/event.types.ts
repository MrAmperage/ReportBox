export type EventConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'unauthorized';
export type EntityChanged = { id: string; enterpriseId?: string };
export type ReportBoxEventMap = {
    'navigation.changed': EntityChanged;
    'schema.changed': EntityChanged;
    'schema.organizations.changed': EntityChanged;
    'schema.users.organization.changed': EntityChanged;
    'schema.users.changed': EntityChanged;
    'schema.roles.changed': EntityChanged;
    'enterprise.admin.changed': EntityChanged & { enterpriseId: string };
    'enterprise.created': EntityChanged;
    'enterprise.updated': EntityChanged;
    'enterprise.activity.changed': EntityChanged;
    'user.created': EntityChanged;
    'user.updated': EntityChanged;
    'user.activity.changed': EntityChanged;
    'role.created': EntityChanged;
    'role.updated': EntityChanged;
    'role.deleted': EntityChanged;
    'auth.permissions.changed': EntityChanged;
};

/** Public notifications mirror the backend catalog; stream.ready is internal. */
export function isPublicEventName(value: unknown): value is string {
    return typeof value === 'string' && value.length <= 120 && value !== 'stream.ready' &&
        /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$(?![\s\S])/.test(value);
}
