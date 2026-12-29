export const gridPadding = 16;
export const columnSpacing = 8;
export const rowSpacing = 12;
export const rowVerticalPadding = 12;
// One title line, two summary lines and up to two lines of activity.
export const homeRowContentHeight = 80;
export const minColumnWidth = 270;
export const rowsPerPage = 4;

export function gridPageHeight(count: number, columns: number) {
  const rows = Math.ceil(count / columns);
  const rowHeight = homeRowContentHeight + 2 * rowVerticalPadding;
  return rows * rowHeight + Math.max(0, rows - 1) * rowSpacing;
}

export function columnCount(width: number) {
  const available = width - 2 * gridPadding + columnSpacing;
  return Math.max(1, Math.floor(available / (minColumnWidth + columnSpacing)));
}

// Keep one page on either side ready. Scrolling only notifies pages crossing
// the window boundary, even when the visible pages share a neighbor.
export function createGridWindow() {
  const visible = new Set<number>();
  const listeners = new Map<number, () => void>();
  let initial = true;

  function active(index: number) {
    return (initial && index === 0) || visible.has(index) ||
      visible.has(index - 1) || visible.has(index + 1);
  }

  function update(index: number, shown: boolean) {
    if (visible.has(index) === shown) return;
    if (shown) visible.add(index);
    else visible.delete(index);
    if (initial) {
      initial = false;
      if (index > 1) listeners.get(0)?.();
    }
    for (let i = index - 1; i <= index + 1; i++) listeners.get(i)?.();
  }

  function subscribe(index: number, current: boolean, setActive: (active: boolean) => void) {
    function sync() {
      const next = active(index);
      if (current === next) return;
      current = next;
      setActive(next);
    }
    listeners.set(index, sync);
    sync();
    return () => {
      listeners.delete(index);
      update(index, false);
    };
  }

  return { active, subscribe, update };
}
