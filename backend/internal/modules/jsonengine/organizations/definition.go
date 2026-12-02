package organizations

import (
	j "github.com/MrAmperage/ReportBox/backend/internal/modules/jsonengine"
	"go.uber.org/fx"
)

func definition() j.Definition {
	return j.Definition{Code: "organizations", Name: "Организации", CreateLabel: "Создать организацию", Permission: "enterprise.read", Global: true, Fields: []j.FieldDefinition{
		{Key: "name", Label: "Наименование", Type: "string", Editable: true, Required: true, MaxLength: 200},
		{Key: "description", Label: "Описание", Type: "textarea", Editable: true, MaxLength: 2000},
		{Key: "timezone", Label: "Часовой пояс", Type: "timezone", Editable: true, Required: true},
		{Key: "isActive", Label: "Статус", Type: "status", TrueLabel: "Активна", FalseLabel: "Неактивна"},
		{Key: "createdAt", Label: "Дата создания", Type: "datetime"}, {Key: "updatedAt", Label: "Последнее изменение", Type: "datetime"},
	}, Actions: []j.Option{{Key: "create", Label: "Создать"}, {Key: "edit", Label: "Редактировать"}, {Key: "activity", Label: "Изменить активность"}}, Relations: []j.Option{{Key: "administrators", Label: "Администраторы", Source: "administrators"}}}
}

var Module = fx.Module("jsonengine-organizations", fx.Provide(fx.Annotate(definition, fx.ResultTags(`group:"jsonengine_definitions"`))))
