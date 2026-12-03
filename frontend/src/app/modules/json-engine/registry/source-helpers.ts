import type { Definition, FieldDefinition, Entity } from '../schema';
import type { JsonEngineAction, JsonEngineBehaviorContext, JsonEngineDialog, JsonEnginePrepared, JsonEngineRowAction } from './source.types';
import { permitted } from './source-registry';

export const create = (permission: string): JsonEngineAction => ({ key: 'create', method: 'POST', target: 'collection', permissions: [permission] });
export const edit = (...permissions: string[]): JsonEngineAction => ({ key: 'edit', method: 'PUT', target: 'item', permissions });
export const activity = (permissions: JsonEngineAction['permissions']): JsonEngineAction => ({ key: 'activity', method: 'PATCH', target: 'item', suffix: 'activity', permissions });
export const password = (permission: string): JsonEngineAction => ({ key: 'password', method: 'POST', target: 'item', suffix: 'password', permissions: [permission] });
export const allowed = (c: JsonEngineBehaviorContext, ...permissions: string[]) => permitted(c, permissions);
export const text = (value: unknown) => typeof value === 'string' ? value : '';
export const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
export const rowAction = (id: string, label: string, danger = false): JsonEngineRowAction => ({ id, label, danger });
export const activityAction = (row: Entity) => rowAction('activity', row['isActive'] === true ? 'Деактивировать' : 'Активировать', row['isActive'] === true);
export const invalid = (error: string): JsonEnginePrepared => ({ error });
export const tooLong = (value: string, max: number) => Array.from(value).length > max || value.includes('\0');
export const formDialog = (action: string, title: string, success: string, hint?: string): JsonEngineDialog | null => action === 'create' || action === 'edit' || action === 'password'
    ? { title, success, ok: action === 'create' ? 'Создать' : 'Сохранить', mode: action, hint } : null;
export const activityDialog = (row: Entity, noun: string, text: string, success: string): JsonEngineDialog => ({
    title: `${row['isActive'] === true ? 'Деактивация' : 'Активация'} ${noun}`, ok: row['isActive'] === true ? 'Деактивировать' : 'Активировать', danger: row['isActive'] === true, text, success,
});
export const checkActivity = (action: string, snapshot: Entity, current: Entity): string | undefined => action === 'activity' && snapshot['isActive'] !== current['isActive'] ? 'Статус изменился. Закройте форму и проверьте актуальные сведения.' : undefined;
export const readyLookup = (c: JsonEngineBehaviorContext, key: string) => c.lookups[key]?.ready === true && !c.lookups[key]?.error;
// Presentation metadata belongs to the client registration, never to stored JSON.
export const field = (key: string, label: string, type: FieldDefinition['type'], editable = false, required = false, maxLength = 0): FieldDefinition => ({ key, label, type, editable, required, maxLength });
export const dates = () => [field('createdAt', 'Дата создания', 'datetime'), field('updatedAt', 'Последнее изменение', 'datetime')];
const actionLabels: Record<string, string> = {create:'Создать', edit:'Редактировать', activity:'Изменить активность', password:'Сбросить пароль', delete:'Удалить'};
export const metadata = (code: string, name: string, createLabel: string, fields: FieldDefinition[], actions: string[], relations: Definition['relations'] = []): Definition => ({code,name,createLabel,fields,actions:actions.map(key=>({key,label:actionLabels[key]})),relations});
