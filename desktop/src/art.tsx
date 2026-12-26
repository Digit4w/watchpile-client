import type { ImgInstance } from '@gpuix/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { color } from './theme'

/**
 * A arte entra por BYTES (`setImage`) e não por `src`, e é a decisão que
 * sustenta o piloto inteiro.
 *
 * Medido em 25/12/2026 com 1.443 capas: por `src`, o GPUI guarda toda imagem que
 * já pintou e não oferece como soltar — 2,8 GB no fim da rolagem. Por bytes a
 * imagem é do elemento, e desmontar a carta a solta — 272 MB.
 */
/** Capas na tela agora — a prova, na medição, de que elas carregaram. */
export const shown = { count: 0 }

const LANES = 4
let active = 0
const waiting: (() => void)[] = []

async function inLane<T>(work: () => Promise<T>): Promise<T> {
  if (active >= LANES) {
    await new Promise<void>((resolve) => waiting.push(resolve))
  }
  active += 1
  try {
    return await work()
  } finally {
    active -= 1
    waiting.shift()?.()
  }
}

async function download(src: string, signal: AbortSignal) {
  return inLane(async () => {
    signal.throwIfAborted()
    const response = await fetch(src, { signal })
    return response.ok ? Buffer.from(await response.arrayBuffer()) : null
  })
}

export function Art({
  src,
  title,
  width,
  height,
  borderRadius,
  fontSize = 30,
}: {
  src: string | null
  title: string
  width: number
  height: number
  borderRadius: number
  fontSize?: number
}) {
  const image = useRef<ImgInstance>(null)
  const bytes = useRef<Buffer | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!src) {
      return
    }
    const controller = new AbortController()
    download(src, controller.signal).then(
      (buffer) => {
        if (buffer && !controller.signal.aborted) {
          bytes.current = buffer
          setReady(true)
        }
      },
      // Arte que não veio é o ladrilho, como no client web. Não é erro de tela.
      () => undefined,
    )
    return () => controller.abort()
  }, [src])

  useLayoutEffect(() => {
    if (!ready || !bytes.current) {
      return
    }
    image.current?.setImage(bytes.current)
    bytes.current = null
    shown.count += 1
    return () => {
      shown.count -= 1
    }
  }, [ready])

  const box = { width, height, borderRadius } as const
  if (ready) {
    return <img ref={image} objectFit="cover" alt={title} style={box} />
  }
  return (
    <div
      style={{
        ...box,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: {
          type: 'linear-gradient',
          angle: 135,
          stops: [
            { color: color.raised, position: 0 },
            { color: color.line, position: 1 },
          ],
        },
      }}
    >
      <text style={{ color: color.faint, fontSize, fontWeight: 500 }}>
        {title.slice(0, 1).toUpperCase()}
      </text>
    </div>
  )
}
