import type { AuthenticationPrincipal } from '../../../services/authentication/authentication.types';
import { isSystemAccount } from '../../../services/authentication/session-scope';

export function roleLabel(principal: AuthenticationPrincipal): string {
    if (isSystemAccount(principal)) return 'Системный администратор';
    return principal.role.kind === 'administrator' ? 'Администратор организации' : principal.role.name;
}

export function organizationLabel(principal: AuthenticationPrincipal): string {
    return principal.activeEnterpriseName || (isSystemAccount(principal) ? 'Системная область' : 'Не указано');
}

export function fullName(user: AuthenticationPrincipal['user']): string {
    return [user.lastName, user.firstName, user.middleName].filter(Boolean).join(' ');
}
