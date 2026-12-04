import { ChevronDown } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import type { Category } from '@/lib/types'

// Filtros del panel con casillas: se marcan varias personas, proyectos o labels a la vez.
// Sin nada marcado no se filtra (es lo mismo que "todos").

type Option = { id: string; name: string }

// Lista plana con casillas (personas, proyectos).
export function CheckListFilter({
  label,
  allText,
  countText,
  options,
  selected,
  onChange,
}: {
  label: string
  allText: string
  countText: (count: number) => string
  options: Option[]
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const [search, setSearch] = useState('')
  const visible = options.filter((o) => matches(o.name, search))
  const names = options.filter((o) => selected.includes(o.id)).map((o) => o.name)

  function toggle(id: string, checked: boolean) {
    onChange(checked ? [...selected, id] : selected.filter((s) => s !== id))
  }

  return (
    <FilterPopover
      label={label}
      summary={summarize(names, allText, countText)}
      active={selected.length > 0}
      search={options.length > 8 ? search : undefined}
      onSearch={setSearch}
      onAll={() => onChange(options.map((o) => o.id))}
      onNone={() => onChange([])}
    >
      {visible.map((option) => (
        <CheckRow
          key={option.id}
          checked={selected.includes(option.id)}
          onChange={(checked) => toggle(option.id, checked)}
        >
          {option.name}
        </CheckRow>
      ))}
      {visible.length === 0 && <p className="px-2 py-1 text-muted-foreground">Nada coincide.</p>}
    </FilterPopover>
  )
}

// Árbol de labels con sus sublabels. Marcar una label la incluye entera (todas sus sublabels y
// los registros sin sublabel); también se pueden marcar solo algunas sublabels. Con todas sus
// sublabels marcadas, pasa a contar como la label entera.
export function LabelTreeFilter({
  categories,
  categoryIds,
  subcategoryIds,
  onChange,
}: {
  categories: Category[]
  categoryIds: string[]
  subcategoryIds: string[]
  onChange: (categoryIds: string[], subcategoryIds: string[]) => void
}) {
  const [search, setSearch] = useState('')
  const names: string[] = []
  for (const category of categories) {
    if (categoryIds.includes(category.id)) names.push(category.name)
    else
      for (const sub of category.subcategories)
        if (subcategoryIds.includes(sub.id)) names.push(`${category.name} › ${sub.name}`)
  }

  function setCategory(category: Category, checked: boolean) {
    const ownSubs = category.subcategories.map((s) => s.id)
    const subs = subcategoryIds.filter((id) => !ownSubs.includes(id))
    const cats = categoryIds.filter((id) => id !== category.id)
    onChange(checked ? [...cats, category.id] : cats, subs)
  }

  function setSubcategory(category: Category, subId: string, checked: boolean) {
    const ownSubs = category.subcategories.map((s) => s.id)
    // Si la label estaba entera, quitar una sublabel deja marcadas las demás.
    const current = categoryIds.includes(category.id)
      ? ownSubs
      : subcategoryIds.filter((id) => ownSubs.includes(id))
    const next = checked ? [...current, subId] : current.filter((id) => id !== subId)
    const others = subcategoryIds.filter((id) => !ownSubs.includes(id))
    const cats = categoryIds.filter((id) => id !== category.id)
    if (next.length === ownSubs.length) onChange([...cats, category.id], others)
    else onChange(cats, [...others, ...next])
  }

  const visible = categories.filter(
    (c) => matches(c.name, search) || c.subcategories.some((s) => matches(s.name, search)),
  )

  return (
    <FilterPopover
      label="Labels"
      summary={summarize(names, 'Todas las labels', (n) => `${n} labels`)}
      active={names.length > 0}
      search={categories.length > 6 ? search : undefined}
      onSearch={setSearch}
      onAll={() => onChange(categories.map((c) => c.id), [])}
      onNone={() => onChange([], [])}
    >
      {visible.map((category) => {
        const whole = categoryIds.includes(category.id)
        const some = category.subcategories.some((s) => subcategoryIds.includes(s.id))
        return (
          <div key={category.id}>
            <CheckRow
              checked={whole}
              indeterminate={!whole && some}
              onChange={(checked) => setCategory(category, checked)}
            >
              <span className="font-medium">{category.name}</span>
            </CheckRow>
            {category.subcategories
              .filter((s) => matches(category.name, search) || matches(s.name, search))
              .map((sub) => (
                <CheckRow
                  key={sub.id}
                  className="pl-7"
                  checked={whole || subcategoryIds.includes(sub.id)}
                  onChange={(checked) => setSubcategory(category, sub.id, checked)}
                >
                  {sub.name}
                </CheckRow>
              ))}
          </div>
        )
      })}
      {visible.length === 0 && <p className="px-2 py-1 text-muted-foreground">Nada coincide.</p>}
    </FilterPopover>
  )
}

// Botón con el resumen de lo marcado que abre la lista (se cierra al hacer clic fuera o con Esc).
function FilterPopover({
  label,
  summary,
  active,
  search,
  onSearch,
  onAll,
  onNone,
  children,
}: {
  label: string
  summary: string
  active: boolean
  search?: string
  onSearch: (value: string) => void
  onAll: () => void
  onNone: () => void
  children: ReactNode
}) {
  return (
    <Popover.Root onOpenChange={(open) => !open && onSearch('')}>
      <Popover.Trigger
        aria-label={label}
        // El resumen se corta si no cabe: al pasar el ratón se ve entero.
        title={summary}
        className={`flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border px-3 text-left text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 ${
          active ? 'border-foreground/40 font-medium' : 'border-input'
        }`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="size-4 shrink-0 opacity-50" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          className="z-50 flex max-h-96 w-(--radix-popover-trigger-width) min-w-64 flex-col gap-2 rounded-lg border bg-popover p-2 text-sm text-popover-foreground shadow-md"
        >
          {search !== undefined && (
            <Input
              autoFocus
              value={search}
              placeholder="Buscar…"
              className="h-8"
              onChange={(e) => onSearch(e.target.value)}
            />
          )}
          <div className="flex gap-3 px-2 text-xs">
            <button type="button" className="underline underline-offset-2" onClick={onAll}>
              Marcar todo
            </button>
            <button type="button" className="underline underline-offset-2" onClick={onNone}>
              Quitar filtro
            </button>
          </div>
          <div className="flex flex-col overflow-y-auto">{children}</div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function CheckRow({
  checked,
  indeterminate = false,
  onChange,
  className = '',
  children,
}: {
  checked: boolean
  indeterminate?: boolean
  onChange: (checked: boolean) => void
  className?: string
  children: ReactNode
}) {
  // "A medias" (algunas sublabels marcadas) no existe como atributo HTML: se pone por JS.
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    <label className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1 hover:bg-muted ${className}`}>
      <input ref={ref} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="truncate">{children}</span>
    </label>
  )
}

// "Todas las personas" si no hay nada, los nombres si son 1 o 2, si no "3 personas".
function summarize(names: string[], allText: string, countText: (count: number) => string): string {
  if (names.length === 0) return allText
  if (names.length <= 2) return names.join(', ')
  return countText(names.length)
}

// Búsqueda sin mayúsculas ni tildes.
function matches(name: string, search: string): boolean {
  const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  return normalize(name).includes(normalize(search.trim()))
}
