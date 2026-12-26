function token(name: string): string {
  const value = __TOKENS__[name]
  if (!value) {
    throw new Error(`Token --color-${name} is missing from tokens.css`)
  }
  return value
}

export const color = {
  surface: token('surface'),
  card: token('card'),
  raised: token('raised'),
  line: token('line'),
  ink: token('ink'),
  muted: token('muted'),
  faint: token('faint'),
  glass: token('glass'),
  accent: token('accent'),
}

/** `--opacity-disabled`, `--radius-*` e as medidas da carta, em px. */
export const DISABLED = 0.7
export const radius = { sm: 10, md: 12 }
export const poster = { min: 133.33, max: 150, height: 200, gap: 16 }
export const posterSmall = { min: 100, max: 112.5, height: 150, gap: 12 }

export const row = {
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
} as const
export const column = { display: 'flex', flexDirection: 'column' } as const
export const oneLine = {
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
} as const
