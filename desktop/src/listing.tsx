import { type PublicInstance, useGpuixRequired } from '@gpuix/react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { ViewMode } from '@/domain/library-view'
import type { Entry } from '@/domain/media'
import { libraryCopy } from '@/routes/-library.copy'
import { EntryCard, EntryRow } from './entry'
import { color, poster, posterSmall, row } from './theme'

const PADDING = 32
/** Linhas montadas além da que está no topo, para cima e para baixo. */
const MARGIN = 2

/**
 * A lista virtual do GPUIX recebe só a janela visível (`itemCount` +
 * `windowStart`). Montar as 1.443 linhas funcionaria, mas cada carta montada
 * segura a própria capa decodificada.
 */
function Rows({
  count,
  height,
  viewport,
  renderRow,
}: {
  count: number
  height: number
  viewport: number
  renderRow: (index: number) => ReactNode
}) {
  const [first, setFirst] = useState(0)
  const list = useRef<PublicInstance>(null)
  const renderer = useGpuixRequired()

  useEffect(() => {
    globalThis.benchScroll = (fraction) => {
      const target = Math.round((count - 1) * fraction)
      setFirst(target)
      if (list.current) {
        renderer.scrollToItem?.(list.current.id, target)
      }
    }
  }, [count, renderer])

  const span = Math.ceil(viewport / height) + 1 + MARGIN * 2
  const start = Math.max(0, Math.min(first - MARGIN, count - span))
  const rows: ReactNode[] = []
  for (let index = start; index < Math.min(count, start + span); index += 1) {
    rows.push(renderRow(index))
  }

  return (
    <virtual-list
      ref={list}
      itemCount={count}
      windowStart={start}
      estimatedItemHeight={height}
      overdraw={height}
      onVisibleRange={(event) => setFirst(Math.floor(event.startIndex ?? 0))}
      style={{
        flexGrow: 1,
        minHeight: 0,
        scrollbarColor: color.line,
        paddingLeft: PADDING,
        paddingRight: PADDING,
      }}
    >
      {rows}
    </virtual-list>
  )
}

function Grid({
  entries,
  width,
  viewport,
  small,
}: {
  entries: Entry[]
  width: number
  viewport: number
  small: boolean
}) {
  const size = small ? posterSmall : poster
  const inner = width - PADDING * 2
  const columns = Math.max(
    1,
    Math.floor((inner + size.gap) / (size.min + size.gap)),
  )
  const slot = (inner - size.gap * (columns - 1)) / columns
  const card = Math.min(size.max, slot)
  return (
    <Rows
      key={columns}
      count={Math.ceil(entries.length / columns)}
      height={size.height + size.gap}
      viewport={viewport}
      renderRow={(index) => (
        <div
          key={index}
          style={{
            ...row,
            alignItems: 'start',
            gap: size.gap,
            height: size.height + size.gap,
          }}
        >
          {entries
            .slice(index * columns, (index + 1) * columns)
            .map((entry) => (
              <div
                key={entry.id}
                style={{ ...row, width: slot, justifyContent: 'center' }}
              >
                <EntryCard
                  entry={entry}
                  width={card}
                  height={size.height}
                  small={small}
                />
              </div>
            ))}
        </div>
      )}
    />
  )
}

const heading = { color: color.faint, fontSize: 11 } as const

function List({
  entries,
  viewport,
  compact,
}: {
  entries: Entry[]
  viewport: number
  compact: boolean
}) {
  const copy = libraryCopy.columns
  return (
    <>
      <div
        style={{
          ...row,
          height: 32,
          gap: 12,
          marginLeft: PADDING,
          marginRight: PADDING,
          paddingLeft: 8,
          paddingRight: 8,
          borderBottomWidth: 1,
          borderColor: color.line,
        }}
      >
        <div style={{ width: compact ? 18 : 66 }} />
        <div style={{ flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
          <text style={heading}>{copy.title.toUpperCase()}</text>
        </div>
        <div style={{ width: 80 }}>
          <text style={heading}>{copy.status.toUpperCase()}</text>
        </div>
        <div style={{ width: 96 }}>
          <text style={heading}>{copy.added.toUpperCase()}</text>
        </div>
        <div style={{ width: 48 }}>
          <text style={heading}>{copy.rating.toUpperCase()}</text>
        </div>
        <div style={{ ...row, width: 144, justifyContent: 'center' }}>
          <text style={heading}>{copy.progress.toUpperCase()}</text>
        </div>
      </div>
      <Rows
        key={compact ? 'compact' : 'full'}
        count={entries.length}
        height={compact ? 36 : 56}
        viewport={viewport}
        renderRow={(index) => {
          const entry = entries[index]
          return (
            entry && <EntryRow key={entry.id} entry={entry} compact={compact} />
          )
        }}
      />
    </>
  )
}

export function Listing({
  entries,
  view,
  width,
  viewport,
}: {
  entries: Entry[]
  view: ViewMode
  width: number
  viewport: number
}) {
  if (view === 'list' || view === 'compact-list') {
    return (
      <List
        entries={entries}
        viewport={viewport}
        compact={view === 'compact-list'}
      />
    )
  }
  return (
    <Grid
      entries={entries}
      width={width}
      viewport={viewport}
      small={view === 'compact-grid'}
    />
  )
}
