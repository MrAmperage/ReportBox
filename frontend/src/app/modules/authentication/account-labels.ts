/** Shared presentation of account data, including partially populated dictionary rows. */
export function formatFullName(lastName: unknown, firstName: unknown, middleName: unknown): string {
    return [lastName, firstName, middleName].filter(value => typeof value === 'string' && value).join(' ');
}

export function formatRoleName(kind: unknown, name?: unknown): string {
    if (kind === 'system') return 'Системный администратор';
    if (kind === 'administrator') return 'Администратор организации';
    return typeof name === 'string' ? name : '';
}
