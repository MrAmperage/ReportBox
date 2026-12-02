export type FieldType = 'string' | 'textarea' | 'timezone' | 'status' | 'datetime';
export interface FieldDefinition {
    key: string;
    label: string;
    type: FieldType;
    editable: boolean;
    required: boolean;
    maxLength: number;
    trueLabel?: string;
    falseLabel?: string;
}
export interface Option {
    key: string;
    label: string;
}
export interface Definition {
    code: string;
    createLabel?: string;
    fields: FieldDefinition[];
    actions: Option[];
    relations: Option[];
}
export interface DisplayField {
    field: string;
    label: string;
}
export interface Column extends DisplayField {
    width: number;
    sortable: boolean;
}
export interface Block {
    label: string;
    kind: 'fields' | 'relation';
    columns: number;
    fields: DisplayField[];
    relation?: string;
}
export interface Tab {
    id: string;
    label: string;
    blocks: Block[];
}
export interface DirectorySchema {
    title: string;
    columns: Column[];
    search: string[];
    filters: string[];
    profile: {
        titleField: string;
        tabs: Tab[];
    };
    form: DisplayField[];
    actions: string[];
}
export interface SchemaRecord {
    id: string;
    code: string;
    revision: number;
    schema: DirectorySchema;
    definition: Definition;
}
export type Entity = {
    id: string;
    [key: string]: unknown;
};
export type Draft = Record<string, string>;
export const fieldDefinition = (d: Definition, key: string) => d.fields.find(f => f.key === key);
export function formatField(value: unknown, field: FieldDefinition | undefined): string {
    if (value === null || value === undefined || value === '')
        return '—';
    if (field?.type === 'status')
        return value === true ? (field.trueLabel ?? 'Активно') : (field.falseLabel ?? 'Неактивно');
    if (field?.type === 'datetime') {
        const date = new Date(String(value));
        return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ru-RU');
    }
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '—';
}
export function filterEntities(rows: readonly Entity[], schema: DirectorySchema, query: string, filters: Readonly<Record<string, string>>, sort: string, direction: number): Entity[] {
    const term = query.trim().toLocaleLowerCase('ru');
    const result = rows.filter(row => (!term || schema.search.some(key => String(row[key] ?? '').toLocaleLowerCase('ru').includes(term))) && schema.filters.every(key => !filters[key] || filters[key] === 'all' || row[key] === (filters[key] === 'active')));
    if (schema.columns.some(c => c.field === sort && c.sortable))
        result.sort((a, b) => direction * (String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), 'ru', { numeric: true }) || a.id.localeCompare(b.id)));
    return result;
}
// Check the editable subset before preview. The server independently validates all documents.
export function validateSchema(s: DirectorySchema, d: Definition): boolean {
    try {
        const label = (v: unknown) => typeof v === 'string' && v.trim().length > 0 && Array.from(v).length <= 200 && !v.includes('\0');
        const field = (k: string) => fieldDefinition(d, k);
        const keys = (a: unknown, allowed: (k: string) => boolean) => Array.isArray(a) && a.every(k => typeof k === 'string' && allowed(k)) && new Set(a).size === a.length;
        const fields = (a: DisplayField[], allowed: (k: string) => boolean) => Array.isArray(a) && a.length <= 32 && keys(a.map(f => f.field), allowed) && a.every(f => label(f.label));
        const relations = s.profile.tabs.flatMap(t => t.blocks.filter(b => b.kind === 'relation').map(b => b.relation));
        return new Set(relations).size === relations.length && label(s.title) && fields(s.columns, k => !!field(k)) && s.columns.length > 0 && s.columns.every(c => Number.isInteger(c.width) && c.width >= 80 && c.width <= 800 && typeof c.sortable === 'boolean') &&
            keys(s.search, k => ['string', 'textarea', 'timezone'].includes(field(k)?.type ?? '')) && keys(s.filters, k => field(k)?.type === 'status') && keys(s.actions, k => d.actions.some(a => a.key === k)) &&
            field(s.profile.titleField)?.type === 'string' && s.profile.tabs.length > 0 && s.profile.tabs.length <= 16 && keys(s.profile.tabs.map(t => t.id), label) && s.profile.tabs.every(t => label(t.label) && t.blocks.length > 0 && t.blocks.length <= 16 && t.blocks.every(b => label(b.label) && (b.kind === 'fields' ? !b.relation && Number.isInteger(b.columns) && b.columns >= 1 && b.columns <= 4 && b.fields.length > 0 && fields(b.fields, k => !!field(k)) : b.kind === 'relation' && b.fields.length === 0 && d.relations.some(r => r.key === b.relation)))) &&
            fields(s.form, k => field(k)?.editable === true) && d.fields.every(f => !f.editable || !f.required || s.form.some(v => v.field === f.key));
    }
    catch {
        return false;
    }
}
