// Series de las gráficas del panel a partir de los grupos del desglose: qué color lleva cada uno
// y cuáles se juntan en "Otros". Lo comparten las barras por día, el donut y la tabla.
import type { BreakdownGroup } from '@/lib/reports'

// Tonos de la paleta (--series-1 … --series-8 en index.css). Con más grupos, los 7 mayores
// llevan color y el resto va a "Otros": nunca se inventa un noveno tono.
const PALETTE_SIZE = 8
export const OTHER_KEY = 'other'
const OTHER_COLOR = 'var(--series-other)'
// Cuánto se aclara (mezclando con el fondo de la tarjeta) el 2.º, 3.º y 4.º grupo que comparten
// color: las sublabels de una misma label, o dos proyectos a los que se dio el mismo.
const TINTS = [0, 35, 55, 70]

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
  // Color de un subgrupo (segundo nivel): el mismo en todos los grupos donde aparece.
  childColorOf: (childKey: string) => string
  // Anillo exterior del donut: los subgrupos de cada serie, en el mismo orden que el interior.
  outer: Series[]
}

export function buildSeries(groups: BreakdownGroup[]): ChartSeries {
  const shown = groups.length <= PALETTE_SIZE ? groups : groups.slice(0, PALETTE_SIZE - 1)
  const rest = groups.slice(shown.length)
  const color = assignColors(shown)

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
      color: OTHER_COLOR,
      seconds: rest.reduce((sum, group) => sum + group.total_seconds, 0),
    })
  }

  // Subgrupos: cada uno con un color propio (el mismo bajo cualquier grupo).
  const children = new Map<string, BreakdownGroup>()
  for (const group of groups) for (const child of group.children) children.set(child.key, child)
  const childColor = assignColors([...children.values()])
  const childColorOf = (key: string) => childColor.get(key) ?? OTHER_COLOR

  const outer: Series[] = []
  for (const group of shown) {
    for (const child of group.children) {
      outer.push({
        key: `${group.key}/${child.key}`,
        name: `${group.name} › ${child.name}`,
        color: childColorOf(child.key),
        seconds: child.total_seconds,
      })
    }
  }
  if (rest.length && rest.some((group) => group.children.length)) {
    outer.push({ key: `${OTHER_KEY}/${OTHER_KEY}`, name: 'Otros', color: OTHER_COLOR, seconds: series.at(-1)!.seconds })
  }

  const seriesKeyOf = (groupKey: string) => (color.has(groupKey) ? groupKey : OTHER_KEY)
  const colorOf = (groupKey: string) => color.get(groupKey) ?? OTHER_COLOR
  return { series, seriesKeyOf, colorOf, childColorOf, outer }
}

// Color de cada grupo. Los que traen el suyo (proyectos, labels, sublabels con el de su label) lo
// usan; los que no (personas) toman la paleta. Se reparte por nombre y no por puesto, para que el
// color siga a la persona o la label aunque cambie de posición al filtrar.
function assignColors(groups: { key: string; name: string; color: string | null }[]): Map<string, string> {
  const byName = [...groups].sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const result = new Map<string, string>()
  const repeats = new Map<string, number>()
  let paletteIndex = 0
  for (const group of byName) {
    const base = group.color ?? `var(--series-${(paletteIndex++ % PALETTE_SIZE) + 1})`
    const seen = repeats.get(base) ?? 0
    repeats.set(base, seen + 1)
    const tint = TINTS[seen % TINTS.length]
    result.set(group.key, tint ? `color-mix(in oklab, ${base}, var(--card) ${tint}%)` : base)
  }
  return result
}
