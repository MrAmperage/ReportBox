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
export type EntityComparator<T> = (a: T, b: T) => number;

/** A sorted snapshot remains sorted after a point update, without re-sorting the dictionary.
 * The array is immutable for consumers; a copy/removal is still O(n), comparisons O(log n).
 */
export function mergeEntity<T extends Identified>(rows: readonly T[], id: string, value: T | null, compare?: EntityComparator<T>): T[] {
    if (value && value.id !== id) throw new Error('Entity response identity mismatch');
    const index = rows.findIndex(row => row.id === id);
    const result = [...rows];
    if (!compare) {
        if (index >= 0) {
            if (value) result[index] = value;
            else result.splice(index, 1);
        } else if (value) result.push(value);
        return result;
    }
    if (index >= 0) result.splice(index, 1);
    if (!value) return result;
    let low = 0, high = result.length;
    while (low < high) {
        const middle = low + Math.floor((high - low) / 2);
        if (compare(result[middle], value) <= 0) low = middle + 1;
        else high = middle;
    }
    result.splice(low, 0, value);
    return result;
}
export function uniqueEntities<T extends Identified>(rows: readonly T[]): T[] {
    return [...new Map(rows.map(row => [row.id,row])).values()];
}
