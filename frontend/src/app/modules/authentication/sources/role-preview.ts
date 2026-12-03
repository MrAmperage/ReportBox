import type { Entity } from '../../json-engine/schema';
import type { PreviewFixture } from '../../json-engine/registry/source.types';
import { permissionName } from '../../../services/authentication/permission-names';
import { formatRoleName } from '../account-labels';

export function rolePreview(): PreviewFixture {
    const dates = { createdAt: '2026-03-12T03:24:00Z', updatedAt: '2026-12-01T04:00:00Z' };
    const permissions = ['user.read', 'role.read', 'user.create'].map(value => ({ value, label: permissionName(value) }));
    const project = (row: Entity): Entity => {
        const codes = Array.isArray(row['permissions']) ? row['permissions'] as string[] : [];
        return { ...row, permissionCount: codes.length, permissionNames: codes.map(code => permissionName(code)) };
    };
    return {
        rows: [
            project({ id: 'sample1', name: formatRoleName('administrator'), description: 'Встроенная роль', isSystem: true, permissions: permissions.map(p => p.value), ...dates }),
            project({ id: 'sample2', name: 'Диспетчер', description: 'Работа с оперативными данными', isSystem: false, permissions: ['user.read'], ...dates }),
        ],
        options: { permissions }, project,
    };
}
