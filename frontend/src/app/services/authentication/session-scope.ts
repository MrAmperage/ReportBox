import type { AuthenticationPrincipal, AuthenticationState } from './authentication.types';
import type { SessionWarning } from '../user-messages/api-error-message';

/** Never infer tenant membership from System's account identity. */
export function isSystemAccount(p: AuthenticationPrincipal): boolean {
    return p.role.kind === 'system' && p.user.enterpriseId === null && p.role.enterpriseId === null;
}
export function effectiveEnterpriseId(p: AuthenticationPrincipal): string | null {
    if (isSystemAccount(p)) return p.activeEnterpriseId ?? null;
    return p.role.kind !== 'system' && p.user.enterpriseId === p.role.enterpriseId ? p.user.enterpriseId : null;
}
export function isGlobal(p: AuthenticationPrincipal): boolean {
    return isSystemAccount(p) && effectiveEnterpriseId(p) === null;
}
export function contextKey(p: AuthenticationPrincipal): string {
    return effectiveEnterpriseId(p) ?? 'system';
}

/** A change in the security context must recreate the protected workspace. */
export function sameAccessScope(a: AuthenticationPrincipal | null, b: AuthenticationPrincipal): boolean {
    if (!a || a.sessionId !== b.sessionId || a.user.id !== b.user.id ||
        a.user.enterpriseId !== b.user.enterpriseId || a.user.roleId !== b.user.roleId ||
        effectiveEnterpriseId(a) !== effectiveEnterpriseId(b) ||
        a.user.isActive !== b.user.isActive || a.role.id !== b.role.id ||
        a.role.enterpriseId !== b.role.enterpriseId || a.role.kind !== b.role.kind ||
        a.role.isSystem !== b.role.isSystem) return false;
    const left = new Set(a.permissions);
    const right = new Set(b.permissions);
    return left.size === right.size && [...left].every(code => right.has(code));
}

/** Automatic recovery must not undo an unconfirmed logout or interrupt initialization. */
export function canRefreshSessionAutomatically(state: AuthenticationState, warning: SessionWarning, trigger: 'focus' | 'online'): boolean {
    if (state === 'initializing' || warning === 'logout_unconfirmed') return false;
    return trigger === 'focus' || state === 'authenticated' || (state === 'unavailable' && warning === 'session_check_failed');
}
