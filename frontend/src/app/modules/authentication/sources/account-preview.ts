import type { Entity } from '../../json-engine/schema';
import type { PreviewFixture } from '../../json-engine/registry/source.types';

export function accountPreview(administrators: boolean): PreviewFixture {
    const dates = { createdAt: '2026-03-12T03:24:00Z', updatedAt: '2026-12-01T04:00:00Z' };
    const roleOptions = [{ label: 'Диспетчер', value: 'sample-dispatcher' }, { label: 'Наблюдатель', value: 'sample-observer' }];
    const project = (row: Entity): Entity => ({ ...row, fullName: [row['lastName'], row['firstName'], row['middleName']].filter(Boolean).join(' '), roleName: roleOptions.find(r => r.value === row['roleId'])?.label ?? 'Администратор организации' });
    return {
        rows: [
            project({ id: 'sample1', login: 'ivanov', lastName: 'Иванов', firstName: 'Игорь', middleName: 'Сергеевич', ...(administrators ? {} : { roleId: 'sample-dispatcher' }), isActive: true, ...dates }),
            project({ id: 'sample2', login: 'petrova', lastName: 'Петрова', firstName: 'Елена', middleName: 'Викторовна', ...(administrators ? {} : { roleId: 'sample-observer' }), isActive: false, ...dates }),
        ],
        options: administrators ? {} : { roleId: roleOptions }, project,
    };
}
