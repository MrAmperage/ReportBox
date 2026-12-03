import type { AuthenticationPrincipal } from '../../../services/authentication/authentication.types';
import type { DataStoreSource } from '../../../services/data-store/data-store';
import type { Definition, Entity, Draft, FormMode, FormOptions } from '../schema';

/** A registration is only a description and a factory. It never acquires a DataStore. */
export interface JsonEngineSourceContext {
    readonly principal: AuthenticationPrincipal | null;
    /** Only for a related System directory, derived from the selected parent entity. */
    readonly organizationId?: string;
}
export interface JsonEngineAction {
    readonly key: string;
    readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    readonly target: 'collection' | 'item';
    readonly suffix?: string;
    readonly permissions: readonly string[] | ((body: unknown) => readonly string[] | null);
}
export interface JsonEngineRelation {
    readonly key: string;
    readonly source: string;
    readonly scope?: 'organization';
    readonly context: (parent: JsonEngineSourceContext, itemId: string) => JsonEngineSourceContext;
}
export interface JsonEngineSourceDefinition {
    readonly key: string;
    readonly name: string;
    readonly scope: 'global' | 'enterprise' | 'organization';
    readonly permission: string;
    /** Trusted code resolves the canonical same-origin collection URL, not the JSON schema. */
    readonly resource: (organizationId: string | null) => string;
    readonly events: DataStoreSource['events'];
    readonly schemaEvent?: DataStoreSource['events'][number];
    readonly order?: DataStoreSource['order'];
    readonly entityReads: boolean;
    readonly actions: readonly JsonEngineAction[];
    readonly relations: readonly JsonEngineRelation[];
    /** A supporting lookup is not a directory offered by the constructor. */
    readonly lookupOnly?: boolean;
    readonly behavior?: JsonEngineSourceBehavior;
    readonly metadata?: Definition;
    readonly preview?: () => PreviewFixture;
    /** Optional System context for the same resource in a selected organization. */
    readonly organization?: Omit<JsonEngineSourceDefinition, 'organization'>;
}
export interface JsonEngineRequest {
    readonly method: JsonEngineAction['method'];
    readonly url: string;
    readonly body: unknown;
}
// Source-specific rules are trusted code. They contain no Angular components or store instances.
export interface JsonEngineLookup {
    readonly rows: readonly Entity[];
    readonly ready: boolean;
    readonly busy: boolean;
    readonly error: string;
}
export interface JsonEngineBehaviorContext extends JsonEngineSourceContext {
    readonly parent: Entity | null;
    readonly parentReady: boolean;
    readonly lookups: Readonly<Record<string, JsonEngineLookup>>;
}
export interface JsonEngineRowAction { id: string; label: string; danger?: boolean }
export interface JsonEngineDialog {
    title: string; ok: string; success: string; danger?: boolean;
    mode?: FormMode; text?: string; hint?: string; hidden?: readonly string[];
}
export type JsonEnginePrepared = { body: unknown } | { error: string };
export interface JsonEngineSourceBehavior {
    readonly lookupKeys?: readonly string[];
    readonly activeLookups?: (context: JsonEngineBehaviorContext, action: string | null) => readonly string[];
    project: (row: Entity, context: JsonEngineBehaviorContext) => Entity;
    canCreate: (context: JsonEngineBehaviorContext) => boolean;
    actions: (row: Entity, context: JsonEngineBehaviorContext) => JsonEngineRowAction[];
    draft: (row: Entity | null) => Draft;
    dialog: (action: string, row: Entity | null, context: JsonEngineBehaviorContext) => JsonEngineDialog | null;
    prepare: (action: string, row: Entity | null, draft: Draft, context: JsonEngineBehaviorContext) => JsonEnginePrepared;
    checkTarget?: (action: string, snapshot: Entity, current: Entity) => string | undefined;
    options?: (context: JsonEngineBehaviorContext) => FormOptions;
    notice?: (context: JsonEngineBehaviorContext) => string;
}

/** Optional synthetic fixtures, never application data. */
export interface PreviewFixture {
    rows: Entity[];
    options: FormOptions;
    project: (row: Entity) => Entity;
}
