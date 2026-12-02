package accounts

import (
	j "github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine"
	"go.uber.org/fx"
)

func field(key, label, kind string) j.FieldDefinition {
	return j.FieldDefinition{Key: key, Label: label, Type: kind}
}
func editable(key, label, kind string, required bool, max int) j.FieldDefinition {
	return j.FieldDefinition{Key: key, Label: label, Type: kind, Editable: true, Required: required, MaxLength: max}
}
func option(key, label string) j.Option { return j.Option{Key: key, Label: label} }
func accountDefinition(admin bool) j.Definition {
	code, title, create, permission := "users", "Пользователи", "Создать пользователя", "user.read"
	if admin {
		code, title, create, permission = "administrators", "Администраторы", "Создать администратора", "enterprise.admin.manage"
	}
	fields := []j.FieldDefinition{editable("login", "Логин", "string", true, 100), editable("lastName", "Фамилия", "string", false, 100), editable("firstName", "Имя", "string", false, 100), editable("middleName", "Отчество", "string", false, 100), field("fullName", "ФИО", "string"), field("roleName", "Роль", "string"), {Key: "isActive", Label: "Статус", Type: "status", TrueLabel: "Активен", FalseLabel: "Неактивен"}, field("createdAt", "Дата создания", "datetime"), field("updatedAt", "Последнее изменение", "datetime")}
	fields[0].Hint = "Регистр букв имеет значение"
	if !admin {
		fields = append(fields, editable("roleId", "Роль", "reference", true, 0))
	}
	fields = append(fields, editable("password", "Новый пароль", "password", true, 1024), editable("confirmation", "Повторите пароль", "password", true, 1024))
	fields[len(fields)-2].Hint = "Не менее 4 символов. Рекомендуется длинный уникальный пароль."
	return j.Definition{Code: code, Name: title, CreateLabel: create, Permission: permission, Global: admin, RelatedOnly: admin, Fields: fields, Actions: []j.Option{option("create", "Создать"), option("edit", "Редактировать"), option("activity", "Изменить активность"), option("password", "Сбросить пароль")}, Relations: []j.Option{}}
}
func roleDefinition() j.Definition {
	permissions := editable("permissions", "Полномочия", "multiselect", false, 0)
	permissions.KeepInForm = true
	fields := []j.FieldDefinition{editable("name", "Наименование", "string", true, 100), editable("description", "Описание", "textarea", false, 2000), {Key: "isSystem", Label: "Тип", Type: "flag", TrueLabel: "Встроенная", FalseLabel: "Пользовательская"}, field("permissionCount", "Количество полномочий", "number"), field("permissionNames", "Полномочия", "textlist"), field("createdAt", "Дата создания", "datetime"), field("updatedAt", "Последнее изменение", "datetime"), permissions}
	return j.Definition{Code: "roles", Name: "Роли и полномочия", Permission: "role.read", CreateLabel: "Создать роль", Fields: fields, Actions: []j.Option{option("create", "Создать"), option("edit", "Редактировать"), option("delete", "Удалить")}, Relations: []j.Option{}}
}
func definitions() []j.Definition {
	return []j.Definition{accountDefinition(true), accountDefinition(false), roleDefinition()}
}

var Module = fx.Module("jsonengine-accounts", fx.Provide(fx.Annotate(definitions, fx.ResultTags(`group:"jsonengine_definitions,flatten"`))))
