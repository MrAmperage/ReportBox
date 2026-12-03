import { InjectionToken, inject, type Provider } from '@angular/core';
import { createJsonEngineSourceRegistry, type JsonEngineSourceRegistry } from './source-registry';
import type { JsonEngineSourceDefinition } from './source.types';

// Register descriptions, not stores. The registry is built in the session workspace injector.
const SOURCE_DEFINITIONS = new InjectionToken<readonly (readonly JsonEngineSourceDefinition[])[]>('JsonEngine source definitions');
export const JSON_ENGINE_SOURCE_REGISTRY = new InjectionToken<JsonEngineSourceRegistry>('JsonEngine source registry');
export function provideJsonEngineSources(definitions: readonly JsonEngineSourceDefinition[]): Provider {
    return { provide: SOURCE_DEFINITIONS, multi: true, useValue: definitions };
}
export function provideJsonEngineSourceRegistry(): Provider {
    return {
        provide: JSON_ENGINE_SOURCE_REGISTRY,
        useFactory: () => createJsonEngineSourceRegistry(inject(SOURCE_DEFINITIONS, { optional: true })?.flat() ?? []),
    };
}
