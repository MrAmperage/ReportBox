interface Disposable { dispose(): void }
interface Entry<T> { value: T; references: number; contract: string }
/** Scope-local ownership independent of Angular/HTTP. Last release cancels and clears the store. */
export class StoreLeases<T extends Disposable> {
    private readonly entries = new Map<string, Entry<T>>();
    private closed = false;
    acquire(key: string, contract: string, create: () => T): {value: T; release: () => void} | null {
        if (this.closed) return null;
        let entry = this.entries.get(key);
        if (entry && entry.contract !== contract) throw new Error('DataStore source contract mismatch');
        if (!entry) {
            entry = {value: create(), references: 0, contract};
            this.entries.set(key, entry);
        }
        entry.references++;
        const acquired = entry;
        let released = false;
        return {value:acquired.value, release:() => {
            if (released) return;
            released = true;
            if (--acquired.references === 0 && this.entries.get(key) === acquired) {
                this.entries.delete(key);
                acquired.value.dispose();
            }
        }};
    }
    dispose(): void {
        this.closed = true;
        const entries = [...this.entries.values()];
        this.entries.clear();
        for (const entry of entries) entry.value.dispose();
    }
}
