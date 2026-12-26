import { useWindowSize } from '@gpuix/react'
import { useState } from 'react'
import {
  DEFAULT_SORT,
  DEFAULT_VIEW,
  ENTRY_SORTS,
  type EntrySort,
  STATUS_ORDER,
  VIEW_MODES,
  type ViewMode,
} from '@/domain/library-view'
import type { EntryStatus } from '@/domain/media'
import { useEntries } from '@/hooks/queries/entries/use-entries'
import { useOfferedMediaTypes } from '@/hooks/queries/media-types/use-offered-media-types'
import { useDebounced } from '@/hooks/use-debounced'
import { appCopy } from '@/lib/copy'
import { countOf } from '@/lib/format'
import { libraryCopy } from '@/routes/-library.copy'
import { Chip, Label, Menu } from './controls'
import { Glyph, MediaTypeIcon } from './icons'
import { Listing } from './listing'
import { color, column, radius, row } from './theme'

const SIDEBAR = 240
const HEADER = 72 + 56

function Sidebar({ username }: { username: string }) {
  const items = [
    ['home', appCopy.nav.home],
    ['library', appCopy.nav.library],
    ['piles', appCopy.nav.piles],
    ['search', appCopy.nav.search],
  ] as const
  return (
    <div
      style={{
        ...column,
        width: SIDEBAR,
        flexShrink: 0,
        padding: 12,
        gap: 4,
        borderRightWidth: 1,
        borderColor: color.line,
      }}
    >
      <div style={{ ...row, height: 48, paddingLeft: 12 }}>
        <text style={{ color: color.ink, fontSize: 16, fontWeight: 600 }}>
          Watchpile
        </text>
      </div>
      {items.map(([name, label]) => {
        const on = name === 'library'
        const tint = on ? color.ink : color.muted
        return (
          <div
            key={name}
            style={{
              ...row,
              height: 40,
              gap: 12,
              paddingLeft: 12,
              borderRadius: radius.md,
              backgroundColor: on ? color.raised : 'transparent',
            }}
          >
            <Glyph name={name} size={18} tint={tint} />
            <text style={{ color: tint, fontSize: 14 }}>{label}</text>
          </div>
        )
      })}
      <div style={{ flexGrow: 1 }} />
      <text style={{ color: color.faint, fontSize: 13, paddingLeft: 12 }}>
        {username}
      </text>
    </div>
  )
}

export function Library({ username }: { username: string }) {
  const [search, setSearch] = useState('')
  const [type, setType] = useState<string | null>(null)
  const [status, setStatus] = useState<EntryStatus | null>(null)
  const [sort, setSort] = useState<EntrySort>(DEFAULT_SORT)
  const [view, setView] = useState<ViewMode>(DEFAULT_VIEW)
  const q = useDebounced(search)
  const types = useOfferedMediaTypes(type)
  const window = useWindowSize()

  const narrowed = search !== '' || type !== null || status !== null
  const all = useEntries()
  const list = useEntries(
    narrowed
      ? {
          mediaType: type ?? undefined,
          status: status ?? undefined,
          q: q || undefined,
          sort,
        }
      : { sort },
  )
  const entries = list.data ?? []
  const total = all.data?.length
  const count =
    total === undefined
      ? ''
      : narrowed
        ? `${entries.length} ${libraryCopy.countFiltered} ${countOf(total, libraryCopy.count)}`
        : countOf(total, libraryCopy.count)

  return (
    <div style={{ ...row, alignItems: 'stretch', flexGrow: 1, minHeight: 0 }}>
      <Sidebar username={username} />
      <div style={{ ...column, flexGrow: 1, minWidth: 0 }}>
        <div
          style={{
            ...column,
            height: HEADER,
            flexShrink: 0,
            paddingLeft: 32,
            paddingRight: 32,
            borderBottomWidth: 1,
            borderColor: color.line,
          }}
        >
          <div style={{ ...row, height: 72, gap: 8 }}>
            <text style={{ color: color.ink, fontSize: 20, fontWeight: 600 }}>
              {libraryCopy.title}
            </text>
            <text style={{ color: color.faint, fontSize: 14 }}>{count}</text>
            <div style={{ flexGrow: 1 }} />
            <div
              style={{
                ...row,
                width: 224,
                height: 36,
                gap: 8,
                paddingLeft: 10,
                paddingRight: 10,
                borderWidth: 1,
                borderColor: color.line,
                borderRadius: radius.md,
              }}
            >
              <Glyph name="search" size={15} tint={color.faint} />
              <input
                testId="search"
                value={search}
                placeholder={libraryCopy.search}
                onChange={(event) => setSearch(event.value ?? '')}
                style={{
                  flexGrow: 1,
                  minWidth: 0,
                  height: 20,
                  fontSize: 14,
                  color: color.ink,
                }}
              />
            </div>
            <Menu
              label={libraryCopy.filters.sectionStatus}
              value={status}
              options={[
                { value: null, label: libraryCopy.filters.anyStatus },
                ...STATUS_ORDER.map((value) => ({
                  value,
                  label: appCopy.statuses[value],
                })),
              ]}
              onChoose={setStatus}
            />
            <Menu
              label={libraryCopy.filters.sectionSort}
              value={sort}
              options={ENTRY_SORTS.map((value) => ({
                value,
                label: libraryCopy.sorts[value],
              }))}
              onChoose={(next) => setSort(next ?? DEFAULT_SORT)}
            />
            <Menu
              label={libraryCopy.filters.sectionView}
              value={view}
              options={VIEW_MODES.map((value) => ({
                value,
                label: libraryCopy.views[value],
              }))}
              onChoose={(next) => setView(next ?? DEFAULT_VIEW)}
            />
          </div>
          <div style={{ ...row, height: 56, gap: 8, overflow: 'hidden' }}>
            <Chip on={type === null} onClick={() => setType(null)}>
              <Label on={type === null}>{libraryCopy.filters.all}</Label>
            </Chip>
            {types.map((info) => (
              <Chip
                key={info.slug}
                on={type === info.slug}
                onClick={() => setType(info.slug)}
              >
                <MediaTypeIcon
                  type={info.slug}
                  size={14}
                  strokeWidth={1.7}
                  tint={type === info.slug ? color.surface : color.muted}
                />
                <Label on={type === info.slug}>{info.plural}</Label>
              </Chip>
            ))}
          </div>
        </div>
        <div style={{ ...column, flexGrow: 1, minHeight: 0, paddingTop: 16 }}>
          {list.isError && (
            <text style={{ color: color.muted, fontSize: 14, paddingLeft: 32 }}>
              {list.error.message}
            </text>
          )}
          {list.isSuccess && entries.length === 0 && (
            <text style={{ color: color.muted, fontSize: 14, paddingLeft: 32 }}>
              {narrowed ? libraryCopy.noMatch.title : libraryCopy.empty.title}
            </text>
          )}
          {entries.length > 0 && (
            <Listing
              // Outra lista começa do topo; a mesma lista não se mexe.
              key={`${q}|${type}|${status}|${sort}|${view}`}
              entries={entries}
              view={view}
              width={window.width - SIDEBAR}
              viewport={window.height - HEADER}
            />
          )}
        </div>
      </div>
    </div>
  )
}
