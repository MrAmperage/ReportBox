export interface Organization { id: string; name: string; description: string; timezone: string; isActive: boolean; createdAt: string; updatedAt: string }
export interface Account { id: string; enterpriseId: string; roleId: string; login: string; firstName: string; lastName: string; middleName: string; isActive: boolean; createdAt: string; updatedAt: string }
export interface Role { id: string; name: string; description: string; kind: 'administrator' | 'custom' | 'system'; isSystem: boolean; permissions: string[]; createdAt: string; updatedAt: string }
export interface Permission { id: string; code: string; name: string }
export const organizationURL = '/api/enterprises';
export const tenantURL = (id: string) => `${organizationURL}/${encodeURIComponent(id)}`;
export const personName = (a: Account) => [a.lastName, a.firstName, a.middleName].filter(Boolean).join(' ');
export function matches(query: string, ...fields: string[]): boolean {
    const term = query.trim().toLocaleLowerCase('ru');
    return !term || fields.some(field => field.toLocaleLowerCase('ru').includes(term));
}
export function loginValid(login: string): boolean { return /^[A-Za-z0-9._@-]{3,100}$/.test(login.trim()); }
export function passwordValid(password: string): boolean { return Array.from(password).length >= 4 && new TextEncoder().encode(password).length <= 1024 && !password.includes('\0'); }

export const organizationEvents = ['enterprise.created', 'enterprise.updated', 'enterprise.activity.changed'] as const;
export const accountEvents = ['user.created', 'user.updated', 'user.activity.changed'] as const;
export const roleEvents = ['role.created', 'role.updated', 'role.deleted', 'auth.permissions.changed'] as const;

const permissionNames: Readonly<Record<string, string>> = {
    'user.read': 'Просмотр пользователей', 'user.create': 'Создание пользователей',
    'user.update': 'Редактирование пользователей', 'user.deactivate': 'Изменение активности пользователей',
    'user.password.reset': 'Сброс паролей пользователей', 'role.read': 'Просмотр ролей',
    'role.create': 'Создание ролей', 'role.update': 'Редактирование ролей',
    'role.delete': 'Удаление ролей', 'role.permissions.manage': 'Назначение полномочий',
};
export const permissionName = (code: string, fallback?: string) => permissionNames[code] ?? fallback ?? code;
export const roleName = (role: Role) => role.kind === 'administrator' ? 'Администратор' : role.name;

/** Mutations that return an entity can refresh it without fetching the dictionary. */
export function changedId(result: unknown): string | undefined {
    if (typeof result === 'object' && result !== null && 'id' in result && typeof result.id === 'string') return result.id;
    return undefined;
}
