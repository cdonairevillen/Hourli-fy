// Series de las gráficas del panel a partir de los grupos del desglose: qué color lleva cada uno
// y cuáles se juntan en "Otros". Lo comparten las barras por día, el donut y la tabla.
import type { BreakdownGroup } from '@/lib/reports'

// Tonos de la paleta (--series-1 … --series-8 en index.css). Con más grupos, los 7 mayores
// llevan color y el resto va a "Otros": nunca se inventa un noveno tono ni se repite uno.
const PALETTE_SIZE = 8
export const OTHER_KEY = 'other'

export type Series = {
  key: string
  name: string
  color: string
  seconds: number
}

export type ChartSeries = {
  // En orden de mayor a menor (como llegan los grupos); "Otros" al final.
  series: Series[]
  // Serie en la que cae un grupo (su propia clave u OTHER_KEY).
  seriesKeyOf: (groupKey: string) => string
  colorOf: (groupKey: string) => string
}

export function buildSeries(groups: BreakdownGroup[]): ChartSeries {
  const shown = groups.length <= PALETTE_SIZE ? groups : groups.slice(0, PALETTE_SIZE - 1)
  const rest = groups.slice(shown.length)

  // El color sigue a la entidad, no a su puesto: los tonos se reparten por nombre entre los que
  // se ven, así que pasar de 2.º a 1.º no cambia el color. Los proyectos usan el suyo.
  const byName = [...shown].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const color = new Map<string, string>()
  byName.forEach((group, i) => color.set(group.key, group.color ?? `var(--series-${i + 1})`))

  const series: Series[] = shown.map((group) => ({
    key: group.key,
    name: group.name,
    color: color.get(group.key)!,
    seconds: group.total_seconds,
  }))
  if (rest.length) {
    series.push({
      key: OTHER_KEY,
      name: `Otros (${rest.length})`,
      color: 'var(--series-other)',
      seconds: rest.reduce((sum, group) => sum + group.total_seconds, 0),
    })
  }

  const seriesKeyOf = (groupKey: string) => (color.has(groupKey) ? groupKey : OTHER_KEY)
  const colorOf = (groupKey: string) => color.get(groupKey) ?? 'var(--series-other)'
  return { series, seriesKeyOf, colorOf }
}
