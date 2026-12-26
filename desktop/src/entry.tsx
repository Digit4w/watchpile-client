import type { LinearGradientBackground } from '@gpuix/react'
import { memo, useState } from 'react'
import type { Entry } from '@/domain/media'
import { showsCounter } from '@/domain/shows-counter'
import { useAddProgress } from '@/hooks/mutations/entries/use-add-progress'
import { useCountsProgress } from '@/hooks/queries/media-types/use-counts-progress'
import { appCopy } from '@/lib/copy'
import { formatDate } from '@/lib/format'
import { Art } from './art'
import { Glyph, MediaTypeIcon } from './icons'
import { color, column, DISABLED, oneLine, radius, row } from './theme'

const seal = {
  ...row,
  justifyContent: 'center',
  borderRadius: radius.sm,
  backgroundColor: color.glass,
  padding: 4,
} as const

function Step({
  name,
  label,
  disabled,
  onClick,
}: {
  name: 'plus' | 'minus'
  label: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <div
      role="button"
      aria-label={label}
      onClick={disabled ? undefined : onClick}
      style={{
        ...row,
        justifyContent: 'center',
        width: 28,
        height: 28,
        borderRadius: radius.sm,
        opacity: disabled ? DISABLED : 1,
        cursor: disabled ? 'default' : 'pointer',
        hover: disabled ? undefined : { backgroundColor: color.raised },
      }}
    >
      <Glyph name={name} tint={color.muted} />
    </div>
  )
}

function Progress({ entry, wide }: { entry: Entry; wide: boolean }) {
  const addProgress = useAddProgress(entry.id)
  const typeCounts = useCountsProgress()(entry.mediaType)
  if (typeCounts === null) {
    return <div style={{ height: 28 }} />
  }
  if (!showsCounter({ typeCounts, total: entry.total })) {
    return (
      <div style={{ ...row, height: 28, justifyContent: 'center' }}>
        <text style={{ color: color.muted, fontSize: 11 }}>
          {wide ? '' : appCopy.statuses[entry.status]}
        </text>
      </div>
    )
  }
  const total = entry.total ?? appCopy.progress.unknownTotal
  return (
    <div style={{ ...row, height: 28 }}>
      <Step
        name="minus"
        label={appCopy.progress.decrease}
        disabled={entry.progress <= 0 || addProgress.isPending}
        onClick={() => addProgress.mutate({ delta: -1 })}
      />
      <div
        style={{ ...row, flexGrow: 1, minWidth: 0, justifyContent: 'center' }}
      >
        <text
          style={{
            color: wide ? color.ink : color.muted,
            fontSize: wide ? 12 : 11,
            fontFamily: 'Menlo',
            ...oneLine,
          }}
        >
          {`${entry.progress} / ${total}`}
        </text>
      </div>
      <Step
        name="plus"
        label={appCopy.progress.increase}
        disabled={
          (entry.total !== null && entry.progress >= entry.total) ||
          addProgress.isPending
        }
        onClick={() => addProgress.mutate({ delta: 1 })}
      />
    </div>
  )
}

/** Some para a PRÓPRIA cor sem alfa: `transparent` é preto, e sujaria o meio. */
const scrim: LinearGradientBackground = {
  type: 'linear-gradient',
  angle: 0,
  stops: [
    { color: color.surface, position: 0.35 },
    { color: color.surface.replace(')', ' / 0%)'), position: 1 },
  ],
}

export const EntryCard = memo(function EntryCard({
  entry,
  width,
  height,
  small,
}: {
  entry: Entry
  width: number
  height: number
  small: boolean
}) {
  const [hovered, setHovered] = useState(false)
  return (
    <div
      testId="entry-card"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ position: 'relative', width, height, borderRadius: radius.md }}
    >
      <Art
        src={entry.art}
        title={entry.title}
        width={width}
        height={height}
        borderRadius={radius.md}
        fontSize={small ? 24 : 30}
      />
      <div
        style={{ ...column, position: 'absolute', top: 6, right: 6, gap: 4 }}
      >
        <div style={seal}>
          <MediaTypeIcon
            type={entry.mediaType}
            size={small ? 11 : 12}
            tint={color.ink}
          />
        </div>
        {small && entry.status === 'completed' && (
          <div style={seal}>
            <Glyph name="check" size={10} tint={color.ink} />
          </div>
        )}
      </div>
      {!small && (
        <div style={{ ...row, position: 'absolute', top: 6, left: 6, gap: 4 }}>
          {entry.rating !== null && (
            <div style={{ ...seal, gap: 2, paddingLeft: 6, paddingRight: 6 }}>
              <Glyph name="star" size={9} tint={color.ink} />
              <text style={{ color: color.ink, fontSize: 10, lineHeight: 12 }}>
                {entry.rating.toFixed(1)}
              </text>
            </div>
          )}
          {entry.status === 'completed' && (
            <div style={seal}>
              <Glyph name="check" size={10} tint={color.ink} />
            </div>
          )}
        </div>
      )}
      {(!small || hovered) && (
        <div
          style={{
            ...column,
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            gap: 2,
            paddingLeft: 8,
            paddingRight: 8,
            paddingTop: small ? 24 : 32,
            paddingBottom: small ? 6 : 8,
            borderBottomLeftRadius: radius.md,
            borderBottomRightRadius: radius.md,
            background: scrim,
          }}
        >
          <text
            style={{
              color: color.ink,
              fontSize: small ? 11 : 12,
              lineHeight: 16,
              fontWeight: 500,
              textDecoration: hovered && !small ? 'underline' : 'none',
              ...oneLine,
            }}
          >
            {entry.title}
          </text>
          {!small && <Progress entry={entry} wide={false} />}
        </div>
      )}
    </div>
  )
})

const cell = { fontSize: 12, color: color.muted, ...oneLine } as const

export const EntryRow = memo(function EntryRow({
  entry,
  compact,
}: {
  entry: Entry
  compact: boolean
}) {
  return (
    <div
      testId="entry-row"
      style={{
        ...row,
        // A lista virtual mede a linha pelo conteúdo; sem isto ela encolhe.
        width: '100%',
        height: compact ? 36 : 56,
        gap: 12,
        paddingLeft: 8,
        paddingRight: 8,
        borderRadius: compact ? radius.sm : radius.md,
        hover: { backgroundColor: color.card },
      }}
    >
      <MediaTypeIcon
        type={entry.mediaType}
        size={18}
        strokeWidth={1.6}
        tint={color.faint}
      />
      {!compact && (
        <Art
          src={entry.art}
          title={entry.title}
          width={36}
          height={54}
          borderRadius={radius.sm}
          fontSize={12}
        />
      )}
      <div style={{ flexGrow: 1, flexBasis: 0, minWidth: 0 }}>
        <text style={{ color: color.ink, fontSize: 14, ...oneLine }}>
          {entry.title}
        </text>
      </div>
      <div style={{ width: 80 }}>
        <text style={cell}>{appCopy.statuses[entry.status]}</text>
      </div>
      <div style={{ width: 96 }}>
        <text style={{ ...cell, color: color.faint }}>
          {formatDate(entry.createdAt)}
        </text>
      </div>
      <div style={{ width: 48 }}>
        <text style={cell}>{entry.rating?.toFixed(1) ?? ''}</text>
      </div>
      <div style={{ width: 144 }}>
        <Progress entry={entry} wide />
      </div>
    </div>
  )
})
