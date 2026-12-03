import type { AuthenticationPrincipal } from '../../../services/authentication/authentication.types';
import { isSystemAccount } from '../../../services/authentication/session-scope';
import { formatFullName, formatRoleName } from '../account-labels';

export function roleLabel(principal: AuthenticationPrincipal): string {
    const kind = isSystemAccount(principal) ? 'system' : principal.role.kind === 'administrator' ? 'administrator' : 'custom';
    return formatRoleName(kind, principal.role.name);
}

export function organizationLabel(principal: AuthenticationPrincipal): string {
    return principal.activeEnterpriseName || (isSystemAccount(principal) ? 'Системная область' : 'Не указано');
}

export function fullName(user: AuthenticationPrincipal['user']): string {
    return formatFullName(user.lastName, user.firstName, user.middleName);
}
