import { ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { BreakdownGroup } from '@/lib/reports'
import { formatDuration } from '@/lib/time'

// Tabla del desglose: un grupo por fila (nº de tareas, color, nombre, horas y % del total). Con
// segundo nivel, cada fila se despliega para ver sus subgrupos.
export function GroupedTable({
  groups,
  total,
  colorOf,
  childColorOf,
}: {
  groups: BreakdownGroup[]
  total: number
  colorOf: (key: string) => string
  childColorOf: (key: string) => string
}) {
  const [open, setOpen] = useState<Set<string>>(new Set())
  const expandable = groups.some((g) => g.children.length > 0)
  const percent = (seconds: number) => (total ? `${Math.round((seconds / total) * 100)}%` : '—')

  function toggle(key: string) {
    const next = new Set(open)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setOpen(next)
  }

  if (groups.length === 0) return <p className="text-sm text-muted-foreground">Sin horas.</p>

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-muted-foreground">
          <th className="py-2 pr-3 font-medium">
            {expandable && (
              <button
                type="button"
                className="mr-2 align-middle text-muted-foreground hover:text-foreground"
                aria-label={open.size ? 'Plegar todo' : 'Desplegar todo'}
                onClick={() => setOpen(open.size ? new Set() : new Set(groups.map((g) => g.key)))}
              >
                {open.size ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
              </button>
            )}
            Nombre
          </th>
          <th className="py-2 pr-3 text-right font-medium">Horas</th>
          <th className="w-14 py-2 text-right font-medium">%</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((group) => {
          const isOpen = open.has(group.key)
          return [
            <tr
              key={group.key}
              className={`border-b ${group.children.length ? 'cursor-pointer hover:bg-muted/50' : ''}`}
              onClick={group.children.length ? () => toggle(group.key) : undefined}
            >
              <td className="py-2 pr-3">
                <span className="flex items-center gap-2">
                  {expandable &&
                    (isOpen ? (
                      <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    ))}
                  <span
                    className="min-w-7 shrink-0 rounded bg-muted px-1.5 text-center text-xs tabular-nums text-muted-foreground"
                    title="Tareas"
                  >
                    {group.entry_count}
                  </span>
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(group.key) }} />
                  <span className="truncate">{group.name}</span>
                </span>
              </td>
              <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatDuration(group.total_seconds)}</td>
              <td className="py-2 text-right text-muted-foreground tabular-nums">{percent(group.total_seconds)}</td>
            </tr>,
            ...(isOpen
              ? group.children.map((child) => (
                  <tr key={`${group.key}/${child.key}`} className="border-b bg-muted/30 text-muted-foreground">
                    <td className="py-1.5 pr-3 pl-12">
                      <span className="flex items-center gap-2">
                        <span className="min-w-7 shrink-0 text-center text-xs tabular-nums">{child.entry_count}</span>
                        <span className="size-2 shrink-0 rounded-full" style={{ background: childColorOf(child.key) }} />
                        <span className="truncate text-foreground">{child.name}</span>
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{formatDuration(child.total_seconds)}</td>
                    <td className="py-1.5 text-right tabular-nums">{percent(child.total_seconds)}</td>
                  </tr>
                ))
              : []),
          ]
        })}
      </tbody>
    </table>
  )
}
