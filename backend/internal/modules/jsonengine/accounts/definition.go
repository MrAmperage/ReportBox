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
func display(key, label string) j.DisplayField { return j.DisplayField{Field: key, Label: label} }
func column(key, label string, width int) j.Column {
	return j.Column{Field: key, Label: label, Width: width, Sortable: true}
}
func option(key, label string) j.Option { return j.Option{Key: key, Label: label} }
func tab(id, label string, fields ...j.DisplayField) j.Tab {
	return j.Tab{ID: id, Label: label, Blocks: []j.Block{{Kind: "fields", Label: label, Columns: 2, Fields: fields}}}
}
func accountDefinition(admin bool) j.Definition {
	code, title, create, permission := "users", "Пользователи", "Создать пользователя", "user.read"
	if admin {
		code, title, create, permission = "administrators", "Администраторы", "Создать администратора", "enterprise.admin.manage"
	}
	fields := []j.FieldDefinition{
		editable("login", "Логин", "string", true, 100), editable("lastName", "Фамилия", "string", false, 100), editable("firstName", "Имя", "string", false, 100), editable("middleName", "Отчество", "string", false, 100),
		field("fullName", "ФИО", "string"), field("roleName", "Роль", "string"),
		{Key: "isActive", Label: "Статус", Type: "status", TrueLabel: "Активен", FalseLabel: "Неактивен"}, field("createdAt", "Дата создания", "datetime"), field("updatedAt", "Последнее изменение", "datetime"),
	}
	fields[0].Hint = "Регистр букв имеет значение"
	form := []j.FormField{{Field: "login", Label: "Логин"}, {Field: "lastName", Label: "Фамилия"}, {Field: "firstName", Label: "Имя"}, {Field: "middleName", Label: "Отчество"}}
	if !admin {
		fields = append(fields, editable("roleId", "Роль", "reference", true, 0))
		form = append(form, j.FormField{Field: "roleId", Label: "Роль"})
	}
	fields = append(fields, editable("password", "Новый пароль", "password", true, 1024), editable("confirmation", "Повторите пароль", "password", true, 1024))
	fields[len(fields)-2].Hint = "Не менее 4 символов. Рекомендуется длинный уникальный пароль."
	form = append(form, j.FormField{Field: "password", Label: "Новый пароль"}, j.FormField{Field: "confirmation", Label: "Повторите пароль"})
	return j.Definition{Code: code, CreateLabel: create, Permission: permission, Global: admin, Fields: fields,
		Actions: []j.Option{option("create", "Создать"), option("edit", "Редактировать"), option("activity", "Изменить активность"), option("password", "Сбросить пароль")}, Relations: []j.Option{},
		Default: j.Schema{Title: title, Columns: []j.Column{column("login", "Логин", 180), column("fullName", "ФИО", 280), column("roleName", "Роль", 180), column("isActive", "Статус", 140)}, Search: []string{"login", "fullName", "roleName"}, Filters: []string{"isActive"},
			Profile: j.Profile{TitleField: "login", Tabs: []j.Tab{tab("main", "Основные сведения", display("login", "Логин"), display("fullName", "ФИО"), display("roleName", "Роль"), display("isActive", "Статус"), display("createdAt", "Дата создания"), display("updatedAt", "Последнее изменение"))}}, Form: form, Actions: []string{"create", "edit", "activity", "password"}}}
}
func roleDefinition() j.Definition {
	permissions := editable("permissions", "Полномочия", "multiselect", false, 0)
	permissions.KeepInForm = true
	fields := []j.FieldDefinition{editable("name", "Наименование", "string", true, 100), editable("description", "Описание", "textarea", false, 2000), {Key: "isSystem", Label: "Тип", Type: "flag", TrueLabel: "Встроенная", FalseLabel: "Пользовательская"}, field("permissionCount", "Количество полномочий", "number"), field("permissionNames", "Полномочия", "textlist"), field("createdAt", "Дата создания", "datetime"), field("updatedAt", "Последнее изменение", "datetime"), permissions}
	return j.Definition{Code: "roles", Permission: "role.read", CreateLabel: "Создать роль", Fields: fields, Actions: []j.Option{option("create", "Создать"), option("edit", "Редактировать"), option("delete", "Удалить")}, Relations: []j.Option{}, Default: j.Schema{Title: "Роли и полномочия", Columns: []j.Column{column("name", "Наименование", 260), column("description", "Описание", 260), column("isSystem", "Тип", 160), column("permissionCount", "Полномочия", 140)}, Search: []string{"name", "description"}, Filters: []string{"isSystem"}, Profile: j.Profile{TitleField: "name", Tabs: []j.Tab{tab("main", "Основные сведения", display("name", "Наименование"), display("description", "Описание"), display("isSystem", "Тип"), display("createdAt", "Дата создания"), display("updatedAt", "Последнее изменение")), {ID: "permissions", Label: "Полномочия", Blocks: []j.Block{{Kind: "fields", Label: "Назначенные полномочия", Columns: 1, Fields: []j.DisplayField{display("permissionNames", "Полномочия")}}}}}}, Form: []j.FormField{{Field: "name", Label: "Наименование"}, {Field: "description", Label: "Описание"}, {Field: "permissions", Label: "Полномочия"}}, Actions: []string{"create", "edit", "delete"}}}
}
func definitions() []j.Definition {
	return []j.Definition{accountDefinition(true), accountDefinition(false), roleDefinition()}
}

var Module = fx.Module("jsonengine-accounts", fx.Provide(fx.Annotate(definitions, fx.ResultTags(`group:"jsonengine_definitions,flatten"`))))
