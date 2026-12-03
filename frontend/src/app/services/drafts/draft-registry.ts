/** Tracks live editors without retaining their drafts or any sensitive data. */
export class DraftRegistry {
    private readonly checks = new Set<() => boolean>();
    register(check: () => boolean): () => void {
        this.checks.add(check);
        return () => { this.checks.delete(check); };
    }
    hasPending(): boolean { return [...this.checks].some(check => check()); }
    confirmLeave(confirm: () => boolean): boolean { return !this.hasPending() || confirm(); }
}
