package organizations

import (
	j "github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine"
	"go.uber.org/fx"
)

func definition() j.Definition {
	return j.Definition{Code: "organizations", CreateLabel: "Создать организацию", Permission: "enterprise.read", Global: true, Fields: []j.FieldDefinition{
		{Key: "name", Label: "Наименование", Type: "string", Editable: true, Required: true, MaxLength: 200},
		{Key: "description", Label: "Описание", Type: "textarea", Editable: true, MaxLength: 2000},
		{Key: "timezone", Label: "Часовой пояс", Type: "timezone", Editable: true, Required: true},
		{Key: "isActive", Label: "Статус", Type: "status", TrueLabel: "Активна", FalseLabel: "Неактивна"},
		{Key: "createdAt", Label: "Дата создания", Type: "datetime"},
		{Key: "updatedAt", Label: "Последнее изменение", Type: "datetime"},
	}, Actions: []j.Option{{Key: "create", Label: "Создать"}, {Key: "edit", Label: "Редактировать"}, {Key: "activity", Label: "Изменить активность"}}, Relations: []j.Option{{Key: "administrators", Label: "Администраторы"}}, Default: j.Schema{
		Title: "Организации", Columns: []j.Column{{Field: "name", Label: "Наименование", Width: 300, Sortable: true}, {Field: "timezone", Label: "Часовой пояс", Width: 200, Sortable: true}, {Field: "isActive", Label: "Статус", Width: 140, Sortable: true}, {Field: "createdAt", Label: "Дата создания", Width: 180, Sortable: true}}, Search: []string{"name", "description", "timezone"}, Filters: []string{"isActive"},
		Profile: j.Profile{TitleField: "name", Tabs: []j.Tab{{ID: "main", Label: "Основные сведения", Blocks: []j.Block{{Kind: "fields", Label: "Основная информация", Columns: 2, Fields: []j.DisplayField{{Field: "name", Label: "Наименование"}, {Field: "description", Label: "Описание"}, {Field: "timezone", Label: "Часовой пояс"}, {Field: "isActive", Label: "Статус"}, {Field: "createdAt", Label: "Дата создания"}, {Field: "updatedAt", Label: "Последнее изменение"}}}}}, {ID: "administrators", Label: "Администраторы", Blocks: []j.Block{{Kind: "relation", Label: "Администраторы", Relation: "administrators", Fields: []j.DisplayField{}}}}}},
		Form:    []j.FormField{{Field: "name", Label: "Наименование"}, {Field: "description", Label: "Описание"}, {Field: "timezone", Label: "Часовой пояс"}}, Actions: []string{"create", "edit", "activity"}}}
}

var Module = fx.Module("jsonengine-organizations", fx.Provide(fx.Annotate(definition, fx.ResultTags(`group:"jsonengine_definitions"`))))
