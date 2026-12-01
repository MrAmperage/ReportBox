export const PAGE_SIZE = 100;
export interface Identified { id: string }
/** Offsets advance by server rows, not distinct IDs. An exact full page does not prove EOF. */
export function appendPage<T extends Identified>(rows: readonly T[], offset: number, page: readonly T[], limit: number) {
    const byId = new Map(rows.map(row => [row.id, row]));
    for (const row of page) byId.set(row.id, row);
    return { rows: [...byId.values()], offset: offset + page.length, done: page.length < limit };
}
export function shouldLoadMore(end: number, count: number): boolean { return end >= Math.max(0, count - 12); }
