import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ChartSeries, Series } from '@/lib/chartSeries'
import { daysBetween, formatDay, formatDuration } from '@/lib/time'

const PLOT_HEIGHT = 180
const TOP = 22 // hueco para el total encima de la barra más alta
const AXIS_BAND = 24 // altura reservada a las etiquetas del eje X (dentro del SVG, sin recortes)
const LEFT = 40 // ancho de las etiquetas del eje Y
const MAX_BAR = 40
const MAX_DAYS = 62
const GAP = 2 // hueco del color del fondo entre segmentos apilados
// El total encima de cada barra solo cabe con columnas anchas y no demasiados días.
const TOTALS_MAX_DAYS = 31
const TOTALS_MIN_BAND = 34

// "Horas por día" del panel: columnas apiladas por la agrupación elegida (los mismos colores que
// la tabla y el donut), con el total del día encima. Pasar el ratón o el foco del teclado por un
// día muestra su desglose; "Ver como tabla" da los mismos valores sin depender del tooltip.
export function DailyHoursChart({
  from,
  to,
  byDay,
  chart,
  dimmed,
}: {
  from: string
  to: string
  byDay: { day: string; key: string; total_seconds: number }[]
  chart: ChartSeries
  dimmed: boolean
}) {
  const [width, ref] = useElementWidth<HTMLDivElement>()
  const [hovered, setHovered] = useState<number | null>(null)
  const [asTable, setAsTable] = useState(false)
  const days = daysBetween(from, to)

  // Horas de cada día por serie (los grupos que no tienen color propio suman en "Otros"). La API
  // solo devuelve días con horas: los demás valen 0.
  const perDay = new Map<string, Map<string, number>>()
  for (const row of byDay) {
    const seriesKey = chart.seriesKeyOf(row.key)
    const day = perDay.get(row.day) ?? new Map<string, number>()
    day.set(seriesKey, (day.get(seriesKey) ?? 0) + row.total_seconds / 3600)
    perDay.set(row.day, day)
  }
  // Segmentos de cada día en el orden de las series (abajo el grupo mayor del periodo).
  const stacks = days.map((day) =>
    chart.series
      .map((series) => ({ series, hours: perDay.get(day)?.get(series.key) ?? 0 }))
      .filter((segment) => segment.hours > 0),
  )
  const totals = stacks.map((segments) => segments.reduce((sum, s) => sum + s.hours, 0))

  if (days.length > MAX_DAYS) {
    return (
      <p className="text-sm text-muted-foreground">
        La gráfica por días se muestra para rangos de hasta {MAX_DAYS} días.
      </p>
    )
  }

  const { max, ticks } = niceScale(Math.max(...totals, 0))
  const plotWidth = Math.max(width - LEFT, 0)
  const band = plotWidth / days.length
  const barWidth = Math.min(MAX_BAR, band * 0.6)
  const y = (hours: number) => TOP + PLOT_HEIGHT - (hours / max) * PLOT_HEIGHT
  // Etiquetas del eje X con al menos ~28px entre ellas: con muchos días, una de cada n.
  const labelEvery = Math.max(1, Math.ceil(28 / Math.max(band, 1)))
  const showTotals = days.length <= TOTALS_MAX_DAYS && band >= TOTALS_MIN_BAND

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Horas por día</h3>
        <Button size="sm" variant="ghost" onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Ver gráfica' : 'Ver como tabla'}
        </Button>
      </div>
      <SeriesLegend series={chart.series} />

      {asTable ? (
        <table className="w-full text-sm">
          <tbody>
            {days.map((day, i) => (
              <tr key={day} className="border-b align-top">
                <td className="py-1 pr-3 whitespace-nowrap capitalize">{formatDay(day)}</td>
                <td className="py-1 pr-3 text-muted-foreground">
                  {stacks[i].map((s) => `${s.series.name} ${formatDuration(s.hours * 3600)}`).join(' · ')}
                </td>
                <td className="py-1 text-right font-mono tabular-nums">
                  {totals[i] ? formatDuration(totals[i] * 3600) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={ref} className={`relative transition-opacity ${dimmed ? 'opacity-60' : ''}`}>
          {width > 0 && (
            <svg
              width={width}
              height={TOP + PLOT_HEIGHT + AXIS_BAND}
              role="img"
              aria-label="Horas por día del periodo"
              onPointerLeave={() => setHovered(null)}
            >
              {/* Cuadrícula: líneas finas y continuas, un tono por encima del fondo. */}
              {ticks.map((tick) => (
                <g key={tick}>
                  <line
                    x1={LEFT}
                    x2={width}
                    y1={y(tick)}
                    y2={y(tick)}
                    stroke="var(--border)"
                    strokeWidth={1}
                  />
                  <text
                    x={LEFT - 6}
                    y={y(tick)}
                    textAnchor="end"
                    dominantBaseline="middle"
                    className="fill-muted-foreground text-[11px] tabular-nums"
                  >
                    {tick} h
                  </text>
                </g>
              ))}
              {days.map((day, i) => {
                const x = LEFT + i * band
                const barX = x + (band - barWidth) / 2
                const faded = hovered !== null && hovered !== i
                let base = TOP + PLOT_HEIGHT
                return (
                  <g key={day}>
                    <g opacity={faded ? 0.55 : 1}>
                      {stacks[i].map((segment, k) => {
                        const height = (segment.hours / max) * PLOT_HEIGHT
                        const top = base - height
                        // Hueco del color del fondo bajo cada segmento salvo el primero.
                        const bottom = k === 0 ? base : base - Math.min(GAP, height)
                        base = top
                        const isTop = k === stacks[i].length - 1
                        const h = bottom - top
                        if (h <= 0) return null
                        return isTop ? (
                          <path
                            key={segment.series.key}
                            d={roundedTopBar(barX, top, barWidth, h, Math.min(4, barWidth / 2, h))}
                            fill={segment.series.color}
                          />
                        ) : (
                          <rect
                            key={segment.series.key}
                            x={barX}
                            y={top}
                            width={barWidth}
                            height={h}
                            fill={segment.series.color}
                          />
                        )
                      })}
                    </g>
                    {showTotals && totals[i] > 0 && (
                      <text
                        x={x + band / 2}
                        y={y(totals[i]) - 6}
                        textAnchor="middle"
                        className="fill-foreground text-[11px] tabular-nums"
                      >
                        {formatDuration(totals[i] * 3600)}
                      </text>
                    )}
                    {i % labelEvery === 0 && (
                      <text
                        x={x + band / 2}
                        y={TOP + PLOT_HEIGHT + 16}
                        textAnchor="middle"
                        className="fill-muted-foreground text-[11px] tabular-nums"
                      >
                        {Number(day.slice(8))}
                      </text>
                    )}
                    {/* Zona de hover/foco: toda la columna del día, no solo la barra pintada. */}
                    <rect
                      x={x}
                      y={TOP}
                      width={band}
                      height={PLOT_HEIGHT + AXIS_BAND}
                      fill="transparent"
                      tabIndex={0}
                      aria-label={`${formatDay(day)}: ${formatDuration(totals[i] * 3600)} h`}
                      className="outline-none"
                      onPointerMove={() => setHovered(i)}
                      onFocus={() => setHovered(i)}
                      onBlur={() => setHovered(null)}
                    />
                  </g>
                )
              })}
              {/* Línea base, algo más marcada que la cuadrícula. */}
              <line
                x1={LEFT}
                x2={width}
                y1={TOP + PLOT_HEIGHT}
                y2={TOP + PLOT_HEIGHT}
                stroke="var(--muted-foreground)"
                strokeOpacity={0.5}
                strokeWidth={1}
              />
            </svg>
          )}
          {hovered !== null && width > 0 && (
            <div
              className="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-2 py-1 text-xs shadow-sm"
              style={{
                left: Math.min(Math.max(LEFT + (hovered + 0.5) * band, 90), width - 90),
                top: Math.max(y(totals[hovered]) - 8, 60),
              }}
            >
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground capitalize">{formatDay(days[hovered])}</span>
                <span className="font-semibold tabular-nums">{formatDuration(totals[hovered] * 3600)} h</span>
              </div>
              {/* De arriba abajo, como se ven en la barra. */}
              {[...stacks[hovered]].reverse().map((segment) => (
                <div key={segment.series.key} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: segment.series.color }} />
                    <span className="truncate">{segment.series.name}</span>
                  </span>
                  <span className="tabular-nums">{formatDuration(segment.hours * 3600)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Leyenda de las series: muestra de color + nombre (el texto, en color de texto normal).
export function SeriesLegend({ series }: { series: Series[] }) {
  if (series.length < 2) return null
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {series.map((s) => (
        <li key={s.key} className="flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
          {s.name}
        </li>
      ))}
    </ul>
  )
}

// Columna con las esquinas de arriba redondeadas y la base recta (apoyada en el eje).
function roundedTopBar(x: number, y: number, w: number, h: number, r: number): string {
  return [
    `M${x},${y + h}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    `H${x + w - r}`,
    `Q${x + w},${y} ${x + w},${y + r}`,
    `V${y + h}`,
    'Z',
  ].join(' ')
}

// Máximo y marcas del eje Y en números redondos de horas (1, 2, 5, 10...).
function niceScale(maxValue: number): { max: number; ticks: number[] } {
  if (maxValue <= 0) return { max: 1, ticks: [0, 1] }
  const steps = [0.5, 1, 2, 4, 5, 10, 20, 25, 50, 100]
  const step = steps.find((s) => maxValue / s <= 4) ?? Math.ceil(maxValue / 4)
  const max = Math.ceil(maxValue / step) * step
  const ticks: number[] = []
  for (let t = 0; t <= max + 1e-9; t += step) ticks.push(Number(t.toFixed(2)))
  return { max, ticks }
}

// Ancho real del contenedor (y se actualiza al redimensionar): el SVG se dibuja a ese ancho
// en vez de escalarse, para que el texto no se deforme.
function useElementWidth<T extends HTMLElement>(): [number, (node: T | null) => void] {
  const [width, setWidth] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((node: T | null) => {
    observer.current?.disconnect()
    if (!node) return
    observer.current = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.current.observe(node)
  }, [])
  useEffect(() => () => observer.current?.disconnect(), [])
  return [width, ref]
}
