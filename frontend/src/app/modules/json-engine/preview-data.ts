import { displayable, type Definition, type Entity, type FormOptions } from './schema';

// Only synthetic values. Preview fixtures are not connected to HTTP or DataStore.
interface PreviewFixture {
    rows: Entity[];
    options: FormOptions;
    project: (row: Entity) => Entity;
}
const identity = (row: Entity) => row;
const dates = { createdAt: '2026-03-12T03:24:00Z', updatedAt: '2026-12-01T04:00:00Z' };
const roleOptions = [{ label: 'Диспетчер', value: 'sample-dispatcher' }, { label: 'Наблюдатель', value: 'sample-observer' }];
const permissionOptions = [{ label: 'Просмотр пользователей', value: 'user.read' }, { label: 'Просмотр ролей', value: 'role.read' }, { label: 'Создание пользователей', value: 'user.create' }];
const accountProject = (row: Entity): Entity => ({ ...row, fullName: [row['lastName'], row['firstName'], row['middleName']].filter(Boolean).join(' '), roleName: roleOptions.find(r => r.value === row['roleId'])?.label ?? 'Администратор' });
const roleProject = (row: Entity): Entity => { const permissions = Array.isArray(row['permissions']) ? row['permissions'] as string[] : []; return { ...row, permissionCount: permissions.length, permissionNames: permissions.map(code => permissionOptions.find(p => p.value === code)?.label ?? code) }; };
const accounts = (administrators: boolean): Entity[] => [
    accountProject({ id: 'sample1', login: 'ivanov', lastName: 'Иванов', firstName: 'Игорь', middleName: 'Сергеевич', ...(administrators ? {} : { roleId: 'sample-dispatcher' }), isActive: true, ...dates }),
    accountProject({ id: 'sample2', login: 'petrova', lastName: 'Петрова', firstName: 'Елена', middleName: 'Викторовна', ...(administrators ? {} : { roleId: 'sample-observer' }), isActive: false, ...dates }),
];
const fixtures: Record<string, () => PreviewFixture> = {
    organizations: () => ({ rows: [{ id: 'sample1', name: 'Разрез Северный', description: 'Добыча угля открытым способом', timezone: 'Asia/Novokuznetsk', isActive: true, ...dates }, { id: 'sample2', name: 'Транспортное управление', description: 'Промышленный транспорт', timezone: 'Asia/Krasnoyarsk', isActive: true, ...dates }, { id: 'sample3', name: 'Рудник Восточный', description: 'Демонстрационная организация', timezone: 'Asia/Irkutsk', isActive: false, ...dates }], options: {}, project: identity }),
    administrators: () => ({ rows: accounts(true), options: {}, project: accountProject }),
    users: () => ({ rows: accounts(false), options: { roleId: roleOptions }, project: accountProject }),
    roles: () => ({ rows: [roleProject({ id: 'sample1', name: 'Администратор', description: 'Встроенная роль', isSystem: true, permissions: permissionOptions.map(p => p.value), ...dates }), roleProject({ id: 'sample2', name: 'Диспетчер', description: 'Работа с оперативными данными', isSystem: false, permissions: ['user.read'], ...dates })], options: { permissions: permissionOptions }, project: roleProject }),
};
export function previewFixture(definition: Definition): PreviewFixture {
    const fixture = Object.hasOwn(fixtures, definition.code) ? fixtures[definition.code] : undefined;
    if (fixture) return fixture();
    // A future registered source works without custom fixtures, too.
    const options: Record<string, { label: string; value: string }[]> = {};
    for (const f of definition.fields) if (f.type === 'reference' || f.type === 'multiselect') options[f.key] = [1, 2].map(n => ({ label: `${f.label} ${n}`, value: `sample-${n}` }));
    const rows = [1, 2, 3].map(n => {
        const row: Entity = { id: `sample-${n}` };
        for (const f of definition.fields) {
            if (displayable(f)) row[f.key] = f.type === 'status' || f.type === 'flag' ? n % 2 === 1 : f.type === 'datetime' ? dates.createdAt : f.type === 'timezone' ? 'UTC' : f.type === 'number' ? n : f.type === 'textlist' ? [`${f.label} ${n}`] : `${f.label} ${n}`;
            else if (f.type === 'reference') row[f.key] = 'sample-1'; else if (f.type === 'multiselect') row[f.key] = ['sample-1'];
        }
        return row;
    });
    return { rows, options, project: identity };
}
