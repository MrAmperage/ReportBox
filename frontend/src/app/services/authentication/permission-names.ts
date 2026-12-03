const permissionNames: Readonly<Record<string, string>> = {
    'user.read': 'Просмотр пользователей', 'user.create': 'Создание пользователей', 'user.update': 'Редактирование пользователей',
    'user.deactivate': 'Изменение активности пользователей', 'user.password.reset': 'Сброс паролей пользователей',
    'role.read': 'Просмотр ролей', 'role.create': 'Создание ролей', 'role.update': 'Редактирование ролей',
    'role.delete': 'Удаление ролей', 'role.permissions.manage': 'Назначение полномочий',

    'enterprise.read':'Просмотр организаций','enterprise.create':'Создание организаций','enterprise.update':'Редактирование организаций','enterprise.activate':'Активация организаций','enterprise.deactivate':'Деактивация организаций','enterprise.admin.manage':'Управление администраторами организаций','schema.manage':'Управление схемами справочников','navigation.manage':'Управление меню',

};
export const permissionName = (code: string, fallback = code) => Object.hasOwn(permissionNames, code) ? permissionNames[code] : fallback;
