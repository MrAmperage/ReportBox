export type EventConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'unauthorized';
export type EntityChanged = { id: string; enterpriseId?: string };
export type ReportBoxEventMap = {
    'jsonengine.schema.updated': EntityChanged;
    'jsonengine.schema.organizations.updated': EntityChanged;
    'jsonengine.schema.administrators.updated': EntityChanged;
    'jsonengine.schema.users.updated': EntityChanged;
    'jsonengine.schema.roles.updated': EntityChanged;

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
