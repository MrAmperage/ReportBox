export function moveItem<T>(items: T[], index: number, delta: number): boolean {
    const next = index + delta;
    if (!Number.isInteger(index) || !Number.isInteger(delta) || index < 0 || index >= items.length || next < 0 || next >= items.length || next === index) return false;
    [items[index], items[next]] = [items[next], items[index]];
    return true;
}

export function removeItem<T>(items: T[], index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= items.length) return false;
    items.splice(index, 1);
    return true;
}
