import { displayable, type Definition, type Entity } from './schema';
import type { PreviewFixture } from './registry/source.types';

// A source without a custom fixture can still be previewed, without HTTP or real entities.
export function previewFixture(definition: Definition): PreviewFixture {
    const options: Record<string, { label: string; value: string }[]> = {};
    for (const f of definition.fields) if (f.type === 'reference' || f.type === 'multiselect') options[f.key] = [1, 2].map(n => ({ label: `${f.label} ${n}`, value: `sample-${n}` }));
    const rows = [1, 2, 3].map(n => {
        const row: Entity = { id: `sample-${n}` };
        for (const f of definition.fields) {
            if (displayable(f)) row[f.key] = f.type === 'status' || f.type === 'flag' ? n % 2 === 1 : f.type === 'datetime' ? '2026-03-12T03:24:00Z' : f.type === 'timezone' ? 'UTC' : f.type === 'number' ? n : f.type === 'textlist' ? [`${f.label} ${n}`] : `${f.label} ${n}`;
            else if (f.type === 'reference') row[f.key] = 'sample-1'; else if (f.type === 'multiselect') row[f.key] = ['sample-1'];
        }
        return row;
    });
    return { rows, options, project: row => row };
}
