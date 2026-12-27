import {
  EmptyView, GeometryReader, LazyVGrid, LazyVStack, Rectangle, VStack,
  useEffect, useMemo, useState, type GridItem,
} from "scripting";
import { entryKey, type Order } from "../catalog";
import type { Lang } from "../i18n";
import type { RegistryEntry } from "../registry";
import { columnSpacing, createGridWindow, rowsPerPage, rowSpacing } from "./gridWindow";
import { MacScriptRow } from "./Cards";

export type GridProps = {
  entries: RegistryEntry[];
  order: Order;
  lang: Lang;
  onOpen: (entry: RegistryEntry) => void;
};

const estimatedRowHeight = 87;

type PageProps = GridProps & {
  index: number;
  layout: GridItem[];
  pages: ReturnType<typeof createGridWindow>;
};

function GridPage({ entries, lang, order, onOpen, index, layout, pages }: PageProps) {
  const columns = layout.length;
  const [active, setActive] = useState(() => pages.active(index));
  const measurement = useMemo(() => ({ height: 0 }), [entries, columns, order, lang]);
  useEffect(() => pages.subscribe(index, active, setActive), [pages, index]);

  const pageSize = rowsPerPage * columns;
  const start = index * pageSize;
  const end = Math.min(start + pageSize, entries.length);
  const rows = Math.ceil((end - start) / columns);
  const estimate = rows * (estimatedRowHeight + rowSpacing) - rowSpacing;
  const cards = useMemo(() => active ? entries.slice(start, end).map(entry => (
    <MacScriptRow key={entryKey(entry)} entry={entry} order={order} lang={lang} onOpen={onOpen} />
  )) : null, [active, entries, start, end, order, lang, onOpen]);

  return (
    <VStack
      spacing={0}
      onAppear={() => pages.update(index, true)}
      onDisappear={() => pages.update(index, false)}
    >
      {cards ? (
        <LazyVGrid
          columns={layout}
          spacing={rowSpacing}
          background={
            <GeometryReader allowsHitTesting={false}>
              {({ size }) => {
                // Retain only the measured height once cards leave the window.
                if (size.height > 0) measurement.height = size.height;
                return <EmptyView />;
              }}
            </GeometryReader>
          }
        >
          {cards}
        </LazyVGrid>
      ) : (
        <Rectangle fill="clear" frame={{ height: measurement.height || estimate }}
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
