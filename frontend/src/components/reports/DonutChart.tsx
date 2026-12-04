import { useState } from 'react'
import type { Series } from '@/lib/chartSeries'
import { formatDuration } from '@/lib/time'

const SIZE = 200
const OUTER = SIZE / 2
const INNER = OUTER - 30
const GAP = 2 // hueco del color de la tarjeta entre porciones

// Reparto del total entre las series, con el total en el centro. Al pasar el ratón (o el foco)
// por una porción, el centro muestra su nombre, horas y %; la tabla de al lado da los mismos
// datos sin depender del color.
export function DonutChart({ series, total }: { series: Series[]; total: number }) {
  const [hovered, setHovered] = useState<string | null>(null)
  const active = series.find((s) => s.key === hovered)
  const slices = series.filter((s) => s.seconds > 0)

  // Cada porción empieza donde acaban las anteriores (ángulos en radianes, 0 = arriba).
  const fraction = (seconds: number) => (total ? (seconds / total) * Math.PI * 2 : 0)
  const arcs = slices.map((s, i) => {
    const start = fraction(slices.slice(0, i).reduce((sum, prev) => sum + prev.seconds, 0))
    return { series: s, start, end: start + fraction(s.seconds) }
  })

  return (
    <div className="relative mx-auto" style={{ width: SIZE, height: SIZE }}>
      <svg
        width={SIZE}
        height={SIZE}
        viewBox={`${-OUTER} ${-OUTER} ${SIZE} ${SIZE}`}
        role="img"
        aria-label="Reparto de las horas"
        onPointerLeave={() => setHovered(null)}
      >
        {total === 0 && <circle r={(OUTER + INNER) / 2} fill="none" stroke="var(--border)" strokeWidth={OUTER - INNER} />}
        {arcs.map(({ series: s, start, end }) => (
          <path
            key={s.key}
            d={donutSlice(start, end)}
            fill={s.color}
            // El borde del color de la tarjeta hace de hueco entre porciones.
            stroke={arcs.length > 1 ? 'var(--card)' : 'none'}
            strokeWidth={GAP}
            opacity={hovered === null || hovered === s.key ? 1 : 0.45}
            tabIndex={0}
            aria-label={`${s.name}: ${formatDuration(s.seconds)} h`}
            className="outline-none"
            onPointerMove={() => setHovered(s.key)}
            onFocus={() => setHovered(s.key)}
            onBlur={() => setHovered(null)}
          />
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
        {active ? (
          <>
            <span className="line-clamp-2 text-xs text-muted-foreground">{active.name}</span>
            <span className="text-lg font-semibold tabular-nums">{formatDuration(active.seconds)} h</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {Math.round((active.seconds / total) * 100)}%
            </span>
          </>
        ) : (
          <>
            <span className="text-xl font-semibold tabular-nums">{formatDuration(total)} h</span>
            <span className="text-xs text-muted-foreground">total</span>
          </>
        )}
      </div>
    </div>
  )
}

// Porción de anillo entre dos ángulos (0 = arriba, en el sentido de las agujas del reloj).
function donutSlice(start: number, end: number): string {
  // Una sola porción de 360°: un arco SVG no puede empezar y acabar en el mismo punto.
  const sweep = Math.min(end - start, Math.PI * 2 - 1e-4)
  const stop = start + sweep
  const point = (radius: number, a: number) => `${radius * Math.sin(a)},${-radius * Math.cos(a)}`
  const large = sweep > Math.PI ? 1 : 0
  return [
    `M${point(OUTER, start)}`,
    `A${OUTER},${OUTER} 0 ${large} 1 ${point(OUTER, stop)}`,
    `L${point(INNER, stop)}`,
    `A${INNER},${INNER} 0 ${large} 0 ${point(INNER, start)}`,
    'Z',
  ].join(' ')
}
