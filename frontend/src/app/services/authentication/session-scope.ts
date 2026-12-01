import type { AuthenticationPrincipal } from './authentication.types';

/** A change in the security context must recreate the protected workspace. */
export function sameAccessScope(a: AuthenticationPrincipal | null, b: AuthenticationPrincipal): boolean {
    if (!a || a.sessionId !== b.sessionId || a.user.id !== b.user.id ||
        a.user.enterpriseId !== b.user.enterpriseId || a.user.roleId !== b.user.roleId ||
        a.user.isActive !== b.user.isActive || a.role.id !== b.role.id ||
        a.role.enterpriseId !== b.role.enterpriseId || a.role.kind !== b.role.kind ||
        a.role.isSystem !== b.role.isSystem) return false;
    const left = new Set(a.permissions);
    const right = new Set(b.permissions);
    return left.size === right.size && [...left].every(code => right.has(code));
}
