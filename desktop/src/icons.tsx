import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { iconFor } from '@/components/media/icon-set'
import { useMediaTypeMap } from '@/hooks/queries/media-types/use-media-type-map'

/** Só os traços: quem pinta é `style.color`, o SVG entra como máscara. */
const paths = {
  star: '<path fill="#000" d="M10 1l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1L4.6 17l1.3-6L1.3 7.2l6.1-.6L10 1z"/>',
  check:
    '<path fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M4.5 10.5l3.6 3.6L15.5 6.5"/>',
  plus: '<path fill="none" stroke="#000" stroke-width="1.6" d="M10 4.8v10.4M4.8 10h10.4"/>',
  minus: '<path fill="none" stroke="#000" stroke-width="1.6" d="M5 10h10"/>',
  search:
    '<g fill="none" stroke="#000" stroke-width="1.7" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="5"/><path d="M12.4 12.4l4.1 4.1"/></g>',
  close:
    '<path fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>',
  home: '<path fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M4 10.5L10 5l6 5.5M6 9.5V16h8V9.5"/>',
  library:
    '<g fill="none" stroke="#000" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="4" width="4" height="12" rx="1"/><rect x="8.5" y="4" width="4" height="12" rx="1"/><path d="M14.6 4.9l2.6 11.2"/></g>',
  piles:
    '<g fill="#000"><rect x="3" y="3" width="6" height="6" rx="1.5"/><rect x="11" y="3" width="6" height="6" rx="1.5"/><rect x="3" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/></g>',
}

export type GlyphName = keyof typeof paths

export function Glyph({
  name,
  size = 14,
  tint,
}: {
  name: GlyphName
  size?: number
  tint: string
}) {
  return (
    <svg
      source={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">${paths[name]}</svg>`}
      style={{ width: size, height: size, color: tint, pointerEvents: 'none' }}
    />
  )
}

/**
 * O acervo de 94 glifos é o do client web, sem cópia: o componente do Lucide é
 * renderizado para texto uma vez por ícone e entregue ao GPUI como fonte de SVG.
 */
const sources = new Map<string, string>()

function sourceOf(icon: string, strokeWidth: number): string {
  const key = `${icon}:${strokeWidth}`
  let source = sources.get(key)
  if (!source) {
    source = renderToStaticMarkup(
      createElement(iconFor(icon), { strokeWidth, color: '#000' }),
    )
    sources.set(key, source)
  }
  return source
}

export function MediaTypeIcon({
  type,
  size = 12,
  strokeWidth = 1.8,
  tint,
}: {
  type: string
  size?: number
  strokeWidth?: number
  tint: string
}) {
  const { map } = useMediaTypeMap()
  return (
    <svg
      source={sourceOf(map.get(type)?.icon ?? '', strokeWidth)}
      style={{ width: size, height: size, color: tint, pointerEvents: 'none' }}
    />
  )
}
