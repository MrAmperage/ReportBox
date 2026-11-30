export type EventConnectionState = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'unauthorized';
export type EntityChanged = { id: string };
export type ReportBoxEventMap = {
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
