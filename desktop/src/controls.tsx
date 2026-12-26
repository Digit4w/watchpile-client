import { type ReactNode, useState } from 'react'
import { Glyph } from './icons'
import { color, column, oneLine, radius, row } from './theme'

export function Chip({
  on,
  onClick,
  children,
}: {
  on: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <div
      role="button"
      onClick={onClick}
      style={{
        ...row,
        height: 36,
        gap: 6,
        paddingLeft: 12,
        paddingRight: 12,
        flexShrink: 0,
        borderWidth: 1,
        borderRadius: radius.sm,
        borderColor: on ? color.ink : color.line,
        backgroundColor: on ? color.ink : 'transparent',
        cursor: 'pointer',
        hover: on ? undefined : { backgroundColor: color.raised },
      }}
    >
      {children}
    </div>
  )
}

export function Label({ on, children }: { on: boolean; children: string }) {
  return (
    <text style={{ color: on ? color.surface : color.muted, fontSize: 14 }}>
      {children}
    </text>
  )
}

/** Menu de uma escolha. `<anchored deferred>` é o que pinta sobre a lista. */
export function Menu<Value extends string>({
  label,
  value,
  options,
  onChoose,
}: {
  label: string
  value: Value | null
  options: { value: Value | null; label: string }[]
  onChoose: (next: Value | null) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <div
        testId={`menu-${label}`}
        role="button"
        aria-label={label}
        onClick={() => setOpen((was) => !was)}
        style={{
          ...row,
          height: 36,
          paddingLeft: 12,
          paddingRight: 12,
          borderRadius: radius.md,
          cursor: 'pointer',
          hover: { backgroundColor: color.raised },
        }}
      >
        <text style={{ color: color.muted, fontSize: 14, ...oneLine }}>
          {options.find((option) => option.value === value)?.label ?? label}
        </text>
      </div>
      {open && (
        <anchored
          deferred
          side="bottom"
          align="end"
          style={{ backgroundColor: color.card, borderRadius: radius.md }}
        >
          <div
            onMouseDownOutside={() => setOpen(false)}
            style={{
              ...column,
              width: 208,
              padding: 8,
              borderWidth: 1,
              borderColor: color.line,
              borderRadius: radius.md,
              backgroundColor: color.card,
            }}
          >
            {options.map((option) => (
              <div
                key={option.value ?? ''}
                role="button"
                onClick={() => {
                  onChoose(option.value)
                  setOpen(false)
                }}
                style={{
                  ...row,
                  height: 32,
                  justifyContent: 'space-between',
                  paddingLeft: 8,
                  paddingRight: 8,
                  borderRadius: radius.sm,
                  cursor: 'pointer',
                  hover: { backgroundColor: color.raised },
                }}
              >
                <text style={{ color: color.ink, fontSize: 13 }}>
                  {option.label}
                </text>
                {option.value === value && (
                  <Glyph name="check" size={12} tint={color.ink} />
                )}
              </div>
            ))}
          </div>
        </anchored>
      )}
    </div>
  )
}
