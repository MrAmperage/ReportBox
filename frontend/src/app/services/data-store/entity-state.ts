export interface Identified { id: string }
export type ReadTask = { kind: 'snapshot' } | { kind: 'entity'; id: string };
/** Work arriving during a read remains pending. A snapshot supersedes older IDs. */
export class ReadQueue {
    private snapshot = false;
    private readonly ids = new Set<string>();
    get needsSnapshot(): boolean { return this.snapshot; }
    all(): void { this.snapshot = true; this.ids.clear(); }
    entity(id: string): void {
        if (this.snapshot) return;
        this.ids.add(id);
        if (this.ids.size > 256) this.all();
    }
    take(): ReadTask | undefined {
        if (this.snapshot) { this.snapshot = false; return {kind:'snapshot'}; }
        const id = this.ids.values().next().value;
        if (id === undefined) return undefined;
        this.ids.delete(id);
        return {kind:'entity',id};
    }
    clear(): void { this.snapshot=false; this.ids.clear(); }
}
export function mergeEntity<T extends Identified>(rows: readonly T[], id: string, value: T | null): T[] {
    if (value && value.id !== id) throw new Error('Entity response identity mismatch');
    const index = rows.findIndex(row => row.id === id);
    if (index < 0) return value ? [...rows,value] : [...rows];
    return value ? rows.map(row => row.id === id ? value : row) : rows.filter(row => row.id !== id);
}
export function uniqueEntities<T extends Identified>(rows: readonly T[]): T[] {
    return [...new Map(rows.map(row => [row.id,row])).values()];
}
