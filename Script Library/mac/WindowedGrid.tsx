import {
  LazyVGrid, LazyVStack, Rectangle, VStack,
  useEffect, useMemo, useState, type GridItem,
} from "scripting";
import { entryKey, type Order } from "../catalog";
import type { Lang } from "../i18n";
import type { RegistryEntry } from "../registry";
import { columnSpacing, createGridWindow, gridPageHeight, rowsPerPage, rowSpacing } from "./gridWindow";
import { MacScriptRow } from "./Cards";

export type GridProps = {
  entries: RegistryEntry[];
  order: Order;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
};

type PageProps = GridProps & {
  index: number;
  layout: GridItem[];
  pages: ReturnType<typeof createGridWindow>;
};

function GridPage({ entries, lang, order, onOpen, index, layout, pages }: PageProps) {
  const columns = layout.length;
  const [active, setActive] = useState(() => pages.active(index));
  useEffect(() => pages.subscribe(index, active, setActive), [pages, index]);

  const pageSize = rowsPerPage * columns;
  const start = index * pageSize;
  const end = Math.min(start + pageSize, entries.length);
  const cards = useMemo(() => active ? entries.slice(start, end).map(entry => (
    <MacScriptRow key={entryKey(entry)} homeTab entry={entry} order={order} lang={lang} onOpen={onOpen} />
  )) : null, [active, entries, start, end, order, lang, onOpen]);

  return (
    <VStack
      spacing={0}
      onAppear={() => pages.update(index, true)}
      onDisappear={() => pages.update(index, false)}
    >
      {cards ? (
        <LazyVGrid columns={layout} spacing={rowSpacing}>
          {cards}
        </LazyVGrid>
      ) : (
        <Rectangle fill="clear" frame={{ height: gridPageHeight(end - start, columns) }}
          accessibilityHidden allowsHitTesting={false} />
      )}
    </VStack>
  );
}

export function WindowedGrid({ columns, ...props }: GridProps & { columns: number }) {
  const pages = useMemo(createGridWindow, []);
  const layout = useMemo<GridItem[]>(() => Array.from({ length: columns }, () => ({
    size: { type: "flexible", min: 0 }, spacing: columnSpacing,
  })), [columns]);
  const count = Math.ceil(props.entries.length / (columns * rowsPerPage));
  return (
    <LazyVStack spacing={rowSpacing}>
      {Array.from({ length: count }, (_, index) => (
        <GridPage key={index} {...props} layout={layout} pages={pages} index={index} />
      ))}
    </LazyVStack>
  );
}
