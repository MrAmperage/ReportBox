export type FieldType = 'string' | 'textarea' | 'timezone' | 'status' | 'datetime' | 'flag' | 'number' | 'textlist' | 'password' | 'reference' | 'multiselect';
export interface FieldDefinition {
    key: string;
    label: string;
    type: FieldType;
    editable: boolean;
    required: boolean;
    maxLength: number;
    keepInForm?: boolean;
    hint?: string;
    trueLabel?: string;
    falseLabel?: string;
}
export interface Option {
    key: string;
    label: string;
    source?: string;
    scope?: 'organization';
}
export interface Definition {
    code: string;
    /** Alternate context of the same source; omitted for its default context. */
    scope?: 'organization';
    name: string;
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
    schemaId?: string;
}
export interface Tab {
    id: string;
    label: string;
    blocks: Block[];
}
export interface DictionarySchema {
    type: 'dictionary';
    source: string;
    scope?: 'organization';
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
export interface StoredSchemaRecord {
    id: string;
    name: string;
    createdAt: string;
    updatedAt: string;
    schema: unknown;
}
export interface SchemaRecord extends StoredSchemaRecord {
    schema: DictionarySchema;
    definition: Definition;
    invalidDocument?: unknown;
}
export type Entity = {
    id: string;
    [key: string]: unknown;
};
export type Draft = Record<string, string | string[]>;
export type FormMode = 'create' | 'edit' | 'password';
export interface SelectOption { label: string; value: string }
export type FormOptions = Readonly<Record<string, SelectOption[]>>;
export const draftText = (d: Draft, key: string): string => typeof d[key] === 'string' ? d[key] as string : '';
export const draftList = (d: Draft, key: string): string[] => Array.isArray(d[key]) ? d[key] as string[] : [];
export const displayable = (f: FieldDefinition | undefined): boolean => !!f && !['password', 'reference', 'multiselect'].includes(f.type);
export function formForMode(schema: DictionarySchema, d: Definition, mode: FormMode, hidden: readonly string[] = []): DisplayField[] {
    return schema.form.filter(f => {
        const meta = fieldDefinition(d, f.field);
        if (!meta?.editable || hidden.includes(f.field)) return false;
        return mode === 'password' ? meta.type === 'password' : mode === 'create' || meta.type !== 'password';
    });
}
export const fieldDefinition = (d: Definition, key: string) => d.fields.find(f => f.key === key);
export function formatField(value: unknown, field: FieldDefinition | undefined): string {
    if (value === null || value === undefined || value === '')
        return '—';
    if (field?.type === 'password' || field?.type === 'reference' || field?.type === 'multiselect') return '—';
    if (field?.type === 'textlist') return Array.isArray(value) ? value.filter(v => typeof v === 'string').join('\n') || '—' : '—';
    if (field?.type === 'status' || field?.type === 'flag')
        return value === true ? (field.trueLabel ?? 'Активно') : (field.falseLabel ?? 'Неактивно');
    if (field?.type === 'datetime') {
        const date = new Date(String(value));
        return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ru-RU');
    }
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : '—';
}
const dictionaryCollator = new Intl.Collator('ru', { numeric: true });
export function filterEntities(rows: readonly Entity[], schema: DictionarySchema, query: string, filters: Readonly<Record<string, string>>, sort: string, direction: number): Entity[] {
    const term = query.trim().toLocaleLowerCase('ru');
    const result = rows.filter(row => (!term || !schema.search.length || schema.search.some(key => String(row[key] ?? '').toLocaleLowerCase('ru').includes(term))) && schema.filters.every(key => !filters[key] || filters[key] === 'all' || row[key] === (filters[key] === 'active')));
    if (schema.columns.some(c => c.field === sort && c.sortable))
        result.sort((a, b) => direction * ((typeof a[sort] === 'number' && typeof b[sort] === 'number' ? Number(a[sort]) - Number(b[sort]) : dictionaryCollator.compare(String(a[sort] ?? ''), String(b[sort] ?? ''))) || a.id.localeCompare(b.id)));
    return result;
}
/** Retain only controls that are still present in the active schema. */
export function normalizeDictionaryState(schema: DictionarySchema, query: string, filters: Readonly<Record<string, string>>, sort: string) {
    return {
        query: schema.search.length ? query : '',
        filters: Object.fromEntries(Object.entries(filters).filter(([key, value]) => schema.filters.includes(key) && ['all', 'active', 'inactive'].includes(value))),
        sort: schema.columns.some(column => column.field === sort && column.sortable) ? sort : '',
    };
}

// Reject unknown properties before preview, matching the trusted JSON contract.
function onlyKeys(value: unknown, allowed: readonly string[]): boolean {
    return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => allowed.includes(key));
}
function validLabel(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0 && Array.from(value).length <= 200 && !value.includes('\0');
}
function validKeys(values: unknown, allowed: (key: string) => boolean): boolean {
    return Array.isArray(values) && values.every(key => typeof key === 'string' && allowed(key)) && new Set(values).size === values.length;
}
function validFields(fields: DisplayField[], allowed: (key: string) => boolean): boolean {
    return Array.isArray(fields) && fields.length <= 32 && validKeys(fields.map(field => field.field), allowed) && fields.every(field => validLabel(field.label));
}
function validShape(s: DictionarySchema, d: Definition): boolean {
    return onlyKeys(s, ['type', 'source', 'scope', 'title', 'columns', 'search', 'filters', 'profile', 'form', 'actions']) &&
        s.type === 'dictionary' && s.source === d.code && s.scope === d.scope && onlyKeys(s.profile, ['titleField', 'tabs']) &&
        Array.isArray(s.columns) && s.columns.every(c => onlyKeys(c, ['field', 'label', 'width', 'sortable'])) &&
        Array.isArray(s.form) && s.form.every(f => onlyKeys(f, ['field', 'label'])) &&
        Array.isArray(s.profile.tabs) && s.profile.tabs.every(t => onlyKeys(t, ['id', 'label', 'blocks']) && Array.isArray(t.blocks) && t.blocks.every(b =>
            onlyKeys(b, ['label', 'kind', 'columns', 'fields', 'relation', 'schemaId']) && Array.isArray(b.fields) && b.fields.every(f => onlyKeys(f, ['field', 'label'])) &&
            (b.relation === undefined || typeof b.relation === 'string') && (b.columns === undefined ? b.kind === 'relation' : Number.isInteger(b.columns))));
}
function validColumns(s: DictionarySchema, d: Definition): boolean {
    return validFields(s.columns, key => displayable(fieldDefinition(d, key))) && s.columns.length > 0 &&
        s.columns.every(c => Number.isInteger(c.width) && c.width >= 80 && c.width <= 800 && typeof c.sortable === 'boolean');
}
function validControls(s: DictionarySchema, d: Definition): boolean {
    const field = (key: string) => fieldDefinition(d, key);
    return validKeys(s.search, key => ['string', 'textarea', 'timezone'].includes(field(key)?.type ?? '')) &&
        validKeys(s.filters, key => ['status', 'flag'].includes(field(key)?.type ?? '')) && validKeys(s.actions, key => d.actions.some(a => a.key === key));
}
function validProfile(s: DictionarySchema, d: Definition): boolean {
    const tabs = s.profile.tabs;
    if (fieldDefinition(d, s.profile.titleField)?.type !== 'string' || tabs.length === 0 || tabs.length > 16 || !validKeys(tabs.map(t => t.id), validLabel)) return false;
    const relations = tabs.flatMap(t => t.blocks.filter(b => b.kind === 'relation').map(b => b.relation));
    return new Set(relations).size === relations.length && tabs.every(t => validLabel(t.label) && t.blocks.length > 0 && t.blocks.length <= 16 && t.blocks.every(b => validBlock(b, d)));
}
function validBlock(block: Block, d: Definition): boolean {
    if (!validLabel(block.label)) return false;
    if (block.kind === 'fields') {
        return !block.relation && block.schemaId === undefined && Number.isInteger(block.columns) && block.columns >= 1 && block.columns <= 4 &&
            block.fields.length > 0 && validFields(block.fields, key => displayable(fieldDefinition(d, key)));
    }
    return block.kind === 'relation' && block.fields.length === 0 && typeof block.schemaId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(block.schemaId) &&
        block.schemaId !== '00000000-0000-0000-0000-000000000000' && d.relations.some(relation => relation.key === block.relation);
}
function validForm(s: DictionarySchema, d: Definition): boolean {
    return validFields(s.form, key => fieldDefinition(d, key)?.editable === true) &&
        d.fields.every(f => !f.editable || (!f.required && !f.keepInForm) || s.form.some(v => v.field === f.key));
}

// Validate presentation data on the client before any rendering or data access.
export function validateSchema(s: DictionarySchema, d: Definition): boolean {
    try {
        return validShape(s, d) && validLabel(s.title) && validColumns(s, d) && validControls(s, d) && validProfile(s, d) && validForm(s, d);
    } catch {
        return false;
    }
}

/** Attach only trusted local metadata. Unknown source or malformed JSON never enters the renderer. */
export function attachDefinition(record: StoredSchemaRecord, lookup: (key: string, scope?: 'organization') => Definition | undefined, repair = false): SchemaRecord | null {
    const raw = record.schema;
    if (!raw || typeof raw !== 'object' || !('source' in raw) || typeof raw.source !== 'string') return null;
    const scope = 'scope' in raw ? raw.scope : undefined;
    if (scope !== undefined && scope !== 'organization') return null;
    const definition = lookup(raw.source, scope);
    if (!definition) return null;
    if (validateSchema(raw as DictionarySchema, definition)) return {...record,schema:raw as DictionarySchema,definition};
    if (!repair) return null;
    // Preserve the original raw text for repair; never execute it as a presentation.
    return {...record,definition,invalidDocument:raw,schema:{type:'dictionary',source:definition.code,...(definition.scope ? {scope:definition.scope} : {}),title:'',columns:[],search:[],filters:[],profile:{titleField:'',tabs:[]},form:[],actions:[]}};
}
