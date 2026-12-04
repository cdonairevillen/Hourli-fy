import { useState } from 'react'
import type { Series } from '@/lib/chartSeries'
import { formatDuration } from '@/lib/time'

const SIZE = 216
const HALF = SIZE / 2
// Un anillo (sin segundo nivel) o dos: dentro el primer nivel, fuera el segundo.
const SINGLE = { outer: HALF, inner: HALF - 30 }
const INNER_RING = { outer: HALF - 30, inner: HALF - 54 }
const OUTER_RING = { outer: HALF, inner: HALF - 26 }
const GAP = 2 // hueco del color de la tarjeta entre porciones

// Reparto del total, con el total en el centro. Con segundo nivel lleva dos anillos: cada trozo
// de fuera (p. ej. una label) cae dentro del hueco de su grupo de dentro (su proyecto). Al pasar el
// ratón (o el foco) por una porción, el centro muestra su nombre, horas y %; la tabla de al lado da
// los mismos datos sin depender del color.
export function DonutChart({ series, outer = [], total }: { series: Series[]; outer?: Series[]; total: number }) {
  const [hovered, setHovered] = useState<string | null>(null)
  const active = [...series, ...outer].find((s) => s.key === hovered)
  const nested = outer.length > 0
  const innerRadii = nested ? INNER_RING : SINGLE

  return (
    <div className="relative mx-auto" style={{ width: SIZE, height: SIZE }}>
      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`${-HALF} ${-HALF} ${SIZE} ${SIZE}`}
        role="img"
        aria-label="Reparto de las horas"
        onPointerLeave={() => setHovered(null)}
      >
        {total === 0 && (
          <circle
            r={(SINGLE.outer + SINGLE.inner) / 2}
            fill="none"
            stroke="var(--border)"
            strokeWidth={SINGLE.outer - SINGLE.inner}
          />
        )}
        <Ring slices={series} total={total} radii={innerRadii} hovered={hovered} onHover={setHovered} />
        {nested && <Ring slices={outer} total={total} radii={OUTER_RING} hovered={hovered} onHover={setHovered} />}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-16 text-center">
        {active ? (
          <>
            <span className="line-clamp-3 text-xs leading-tight text-muted-foreground">{active.name}</span>
            <span className="text-base font-semibold tabular-nums">{formatDuration(active.seconds)} h</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {Math.round((active.seconds / total) * 100)}%
            </span>
          </>
        ) : (
          <>
            <span className="text-lg font-semibold tabular-nums">{formatDuration(total)} h</span>
            <span className="text-xs text-muted-foreground">total</span>
          </>
        )}
      </div>
    </div>
  )
}

function Ring({
  slices,
  total,
  radii,
  hovered,
  onHover,
}: {
  slices: Series[]
  total: number
  radii: { outer: number; inner: number }
  hovered: string | null
  onHover: (key: string | null) => void
}) {
  const visible = slices.filter((s) => s.seconds > 0)
  // Cada porción empieza donde acaban las anteriores (ángulos en radianes, 0 = arriba).
  const fraction = (seconds: number) => (total ? (seconds / total) * Math.PI * 2 : 0)
  return visible.map((s, i) => {
    const start = fraction(visible.slice(0, i).reduce((sum, prev) => sum + prev.seconds, 0))
    // Al señalar un trozo de un anillo se atenúa todo lo demás salvo su grupo (o sus subgrupos).
    const related = hovered === null || hovered === s.key || hovered.startsWith(`${s.key}/`) || s.key.startsWith(`${hovered}/`)
    return (
      <path
        key={s.key}
        d={donutSlice(start, start + fraction(s.seconds), radii.outer, radii.inner)}
        fill={s.color}
        // El borde del color de la tarjeta hace de hueco entre porciones.
        stroke={visible.length > 1 ? 'var(--card)' : 'none'}
        strokeWidth={GAP}
        opacity={related ? 1 : 0.4}
        tabIndex={0}
        aria-label={`${s.name}: ${formatDuration(s.seconds)} h`}
        className="outline-none"
        onPointerMove={() => onHover(s.key)}
        onFocus={() => onHover(s.key)}
        onBlur={() => onHover(null)}
      />
    )
  })
}

// Porción de anillo entre dos ángulos (0 = arriba, en el sentido de las agujas del reloj).
function donutSlice(start: number, end: number, outer: number, inner: number): string {
  // Una sola porción de 360°: un arco SVG no puede empezar y acabar en el mismo punto.
  const sweep = Math.min(end - start, Math.PI * 2 - 1e-4)
  const stop = start + sweep
  const point = (radius: number, a: number) => `${radius * Math.sin(a)},${-radius * Math.cos(a)}`
  const large = sweep > Math.PI ? 1 : 0
  return [
    `M${point(outer, start)}`,
    `A${outer},${outer} 0 ${large} 1 ${point(outer, stop)}`,
    `L${point(inner, stop)}`,
    `A${inner},${inner} 0 ${large} 0 ${point(inner, start)}`,
    'Z',
  ].join(' ')
}
