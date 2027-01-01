import {
  LazyVGrid,
  LazyVStack,
  Rectangle,
  VStack,
  useEffect,
  useMemo,
  useState,
  type GridItem,
} from "scripting"
import { entryKey, type Order } from "../catalog"
import type { RegistryEntry } from "../registry"
import {
  columnSpacing,
  createGridWindow,
  gridPageHeight,
  gridRowHeight,
  rowsPerPage,
  rowSpacing,
} from "./gridWindow"
import { ScriptRow, type BrowseProps } from "../Cards"

type GridProps = BrowseProps & {
  entries: RegistryEntry[]
  scope?: string
  ranked?: boolean
  search?: boolean
  order: Order
}

type PageProps = GridProps & {
  index: number
  layout: GridItem[]
  pages: ReturnType<typeof createGridWindow>
}

function GridPage({
  entries,
  lang,
  order,
  onOpen,
  namespace,
  ranked,
  scope,
  search,
  index,
  layout,
  pages,
}: PageProps) {
  const columns = layout.length
  const [active, setActive] = useState(() => pages.active(index))
  useEffect(() => pages.subscribe(index, active, setActive), [pages, index])

  const pageSize = rowsPerPage * columns
  const start = index * pageSize
  const end = Math.min(start + pageSize, entries.length)
  const cards = useMemo(
    () =>
      active
        ? entries
            .slice(start, end)
            .map((entry, offset) => (
              <ScriptRow
                scope={scope}
                gridHeight={gridRowHeight}
                search={search}
                rank={ranked ? start + offset + 1 : undefined}
                key={entryKey(entry)}
                entry={entry}
                order={order}
                lang={lang}
                onOpen={onOpen}
                namespace={namespace}
              />
            ))
        : null,
    [active, entries, start, end, order, lang, onOpen, namespace, ranked, search, scope],
  )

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
        <Rectangle
          fill="clear"
          frame={{ height: gridPageHeight(end - start, columns) }}
          accessibilityHidden
          allowsHitTesting={false}
        />
      )}
    </VStack>
  )
}

export function WindowedGrid({ columns, ...props }: GridProps & { columns: number }) {
  const pages = useMemo(createGridWindow, [columns])
  const layout = useMemo<GridItem[]>(
    () =>
      Array.from({ length: columns }, () => ({
        size: { type: "flexible", min: 0 },
        spacing: columnSpacing,
      })),
    [columns],
  )
  const count = Math.ceil(props.entries.length / (columns * rowsPerPage))
  return (
    <LazyVStack spacing={rowSpacing}>
      {Array.from({ length: count }, (_, index) => (
        <GridPage key={index} {...props} layout={layout} pages={pages} index={index} />
      ))}
    </LazyVStack>
  )
}
