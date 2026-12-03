import type { JsonEngineAction, JsonEngineSourceBehavior, JsonEngineSourceDefinition } from '../../json-engine/registry/source.types';
import { create, edit, activity, allowed, text, rowAction, activityAction, invalid, tooLong, formDialog, activityDialog, checkActivity, field, dates, metadata } from '../../json-engine/registry/source-helpers';
import { organizationResource } from './enterprise-resource';
import { organizationPreview } from './organization-preview';

const organizationActivity: JsonEngineAction['permissions'] = body => {
    if (typeof body !== 'object' || body === null || !('isActive' in body) || typeof body.isActive !== 'boolean') return null;
    return [body.isActive ? 'enterprise.activate' : 'enterprise.deactivate'];
};

const organizationBehavior: JsonEngineSourceBehavior = {
    checkTarget: checkActivity,
    project: row => row,
    canCreate: c => allowed(c, 'enterprise.create'),
    actions: (row, c) => [
        ...(allowed(c, 'enterprise.update') ? [rowAction('edit', 'Редактировать')] : []),
        ...(allowed(c, row['isActive'] === true ? 'enterprise.deactivate' : 'enterprise.activate') ? [activityAction(row)] : []),
    ],
    draft: row => ({ name: text(row?.['name']), description: text(row?.['description']), timezone: text(row?.['timezone']) || 'UTC' }),
    dialog: (action, row) => action === 'activity' && row ? activityDialog(row, 'организации',
        `${text(row['name'])}. ${row['isActive'] === true ? 'Пользователи организации потеряют доступ, а их действующие сеансы будут завершены. Данные сохранятся.' : 'Пользователи организации снова смогут войти в систему, если их учётные записи активны.'}`,
        row['isActive'] === true ? 'Организация деактивирована.' : 'Организация активирована.') : formDialog(action, action === 'create' ? 'Создание организации' : 'Редактирование организации', action === 'create' ? 'Организация создана.' : 'Организация обновлена.'),
    prepare: (action, row, d) => {
        if (action === 'activity' && row) return { body: { isActive: row['isActive'] !== true } };
        const name = text(d['name']).trim(), description = text(d['description']).trim(), timezone = text(d['timezone']);
        return !name || tooLong(name, 200) || tooLong(description, 2000) || !timezone ? invalid('Укажите наименование до 200 символов, описание до 2000 символов и часовой пояс.') : { body: { name, description, timezone } };
    },
};
const organizationMetadata = metadata('organizations','Организации','Создать организацию',[
    field('name','Наименование','string',true,true,200),field('description','Описание','textarea',true,false,2000),field('timezone','Часовой пояс','timezone',true,true),
    {...field('isActive','Статус','status'),trueLabel:'Активна',falseLabel:'Неактивна'},...dates(),
],['create','edit','activity'],[{key:'administrators',label:'Администраторы',source:'users',scope:'organization'}]);

export const organizationsSource: JsonEngineSourceDefinition = {
    key: 'organizations', name: 'Организации', scope: 'global', permission: 'enterprise.read', resource: organizationResource,
    schemaEvent: 'schema.organizations.changed',
    events: ['enterprise.created', 'enterprise.updated', 'enterprise.activity.changed'], order: 'createdAt', entityReads: true,
    actions: [create('enterprise.create'), edit('enterprise.update'), activity(organizationActivity)], behavior: organizationBehavior, metadata: organizationMetadata, preview: organizationPreview,
    relations: [{ key: 'administrators', source: 'users', scope: 'organization', context: (parent, itemId) => ({ principal: parent.principal, organizationId: itemId }) }],
};
