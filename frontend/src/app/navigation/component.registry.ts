import { createComponentRegistry, type ComponentDefinition } from './menu';

// Register implemented Angular features here; do not register future placeholders.
// Keep key, scope and minimum permissions in sync with backend/internal/modules/navigation/components.go.
// System recovery sections remain in the static navigation independently of this registry.
export const componentDefinitions: readonly ComponentDefinition[] = [
    {key:'schema-designer',name:'Конструктор схем',scope:'global',permissions:['schema.manage'],loadComponent:()=>import('../modules/json-engine/schema-designer.component').then(m=>m.SchemaDesignerComponent)},
];
export const componentRegistry = createComponentRegistry(componentDefinitions);
