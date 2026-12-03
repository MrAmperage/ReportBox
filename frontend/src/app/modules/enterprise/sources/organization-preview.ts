import type { PreviewFixture } from '../../json-engine/registry/source.types';

export function organizationPreview(): PreviewFixture {
    const dates = { createdAt: '2026-03-12T03:24:00Z', updatedAt: '2026-12-01T04:00:00Z' };
    return {
        rows: [
            { id: 'sample1', name: 'Разрез Северный', description: 'Добыча угля открытым способом', timezone: 'Asia/Novokuznetsk', isActive: true, ...dates },
            { id: 'sample2', name: 'Транспортное управление', description: 'Промышленный транспорт', timezone: 'Asia/Krasnoyarsk', isActive: true, ...dates },
            { id: 'sample3', name: 'Рудник Восточный', description: 'Демонстрационная организация', timezone: 'Asia/Irkutsk', isActive: false, ...dates },
        ],
        options: {}, project: row => row,
    };
}
