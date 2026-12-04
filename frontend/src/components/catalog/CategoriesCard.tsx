import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  ArchiveButton,
  CreateByName,
  EditableName,
  ShowArchivedToggle,
} from '@/components/catalog/ItemActions'
import { ColorPicker } from '@/components/catalog/ColorPicker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { apiGet, apiPatch, apiPost, apiPut } from '@/lib/api'
import type { Category, Member, Subcategory, Workspace } from '@/lib/types'

type CatalogChange = { name?: string; archived?: boolean; color?: string }

// Labels (tipologías) del espacio con sus sublabels. Las crea el dueño y todos las usan al
// registrar tareas en cualquier proyecto: "Acto 1 › Personajes 3D", "Gestión"...
export function CategoriesCard({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient()
  const [showArchived, setShowArchived] = useState(false)
  const canEdit = workspace.is_owner && !workspace.archived
  const base = `/workspaces/${workspace.id}/categories`

  const categories = useQuery({
    queryKey: ['categories', workspace.id, showArchived],
    queryFn: () => apiGet<Category[]>(`${base}?include_archived=${showArchived}`),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['categories', workspace.id] })
  const createCategory = useMutation({
    mutationFn: (name: string) => apiPost<Category>(base, { name }),
    onSuccess: refresh,
  })
  const updateCategory = useMutation({
    mutationFn: ({ id, ...body }: CatalogChange & { id: string }) =>
      apiPatch<Category>(`${base}/${id}`, body),
    onSuccess: refresh,
  })
  const createSubcategory = useMutation({
    mutationFn: ({ categoryId, name }: { categoryId: string; name: string }) =>
      apiPost<Subcategory>(`${base}/${categoryId}/subcategories`, { name }),
    onSuccess: refresh,
  })
  // Miembros del espacio, para asignar labels (la misma consulta que la pestaña Miembros).
  const members = useQuery({
    queryKey: ['members', workspace.id],
    queryFn: () => apiGet<Member[]>(`/workspaces/${workspace.id}/members`),
    enabled: workspace.is_owner,
  })
  const updatePeople = useMutation({
    mutationFn: ({ id, userIds }: { id: string; userIds: string[] }) =>
      apiPut<Category>(`${base}/${id}/members`, { user_ids: userIds }),
    onSuccess: refresh,
  })
  const updateSubcategory = useMutation({
    mutationFn: ({ sub, ...body }: CatalogChange & { sub: Subcategory }) =>
      apiPatch<Subcategory>(`${base}/${sub.category_id}/subcategories/${sub.id}`, body),
    onSuccess: refresh,
  })
  const error =
    createCategory.error ??
    updateCategory.error ??
    createSubcategory.error ??
    updateSubcategory.error ??
    updatePeople.error

  return (
    <Card>
      <CardHeader>
        <CardTitle>Labels</CardTitle>
        <CardDescription>
          Las partes del trabajo que se eligen al registrar una tarea. Cada label puede tener
          sublabels para concretar (opcionales).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canEdit && (
          <CreateByName
            placeholder="Nueva label (p. ej. Acto 1, Gestión…)"
            onCreate={createCategory.mutateAsync}
          />
        )}
        {workspace.is_owner && <ShowArchivedToggle checked={showArchived} onChange={setShowArchived} />}
        {error && <p className="text-sm text-destructive">{error.message}</p>}

        {categories.isSuccess && categories.data.length === 0 && (
          <p className="text-sm text-muted-foreground">Aún no hay labels.</p>
        )}
        {categories.data?.map((category) => (
          <div key={category.id} className="flex flex-col gap-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-1 items-center gap-2">
                <span className="size-3 shrink-0 rounded-full" style={{ background: category.color }} />
                <EditableName
                  name={category.name}
                  canEdit={canEdit}
                  className={category.archived ? 'text-muted-foreground line-through' : 'font-medium'}
                  onRename={(name) => updateCategory.mutate({ id: category.id, name })}
                />
                {category.archived && <Badge variant="secondary">Archivada</Badge>}
              </div>
              {workspace.is_owner && (
                <div className="flex flex-wrap items-center gap-2">
                  {canEdit && (
                    <ColorPicker
                      small
                      value={category.color}
                      onChange={(color) => updateCategory.mutate({ id: category.id, color })}
                    />
                  )}
                  <LabelPeople
                    userIds={category.user_ids}
                    members={members.data ?? []}
                    canEdit={canEdit}
                    saving={updatePeople.isPending}
                    onSave={(userIds) => updatePeople.mutateAsync({ id: category.id, userIds })}
                  />
                  {canEdit && (
                    <ArchiveButton
                      archived={category.archived}
                      onToggle={() =>
                        updateCategory.mutate({ id: category.id, archived: !category.archived })
                      }
                    />
                  )}
                </div>
              )}
            </div>

            <div className="ml-4 flex flex-col gap-1 border-l pl-3">
              {category.subcategories.map((sub) => (
                <div key={sub.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div className="flex flex-1 items-center gap-2">
                    <EditableName
                      name={sub.name}
                      canEdit={canEdit}
                      className={sub.archived ? 'text-muted-foreground line-through' : ''}
                      onRename={(name) => updateSubcategory.mutate({ sub, name })}
                    />
                    {sub.archived && <Badge variant="secondary">Archivada</Badge>}
                  </div>
                  {canEdit && (
                    <ArchiveButton
                      archived={sub.archived}
                      onToggle={() => updateSubcategory.mutate({ sub, archived: !sub.archived })}
                    />
                  )}
                </div>
              ))}
              {canEdit && (
                <CreateByName
                  placeholder={`Nueva sublabel de ${category.name}`}
                  onCreate={(name) => createSubcategory.mutateAsync({ categoryId: category.id, name })}
                />
              )}
              {!canEdit && category.subcategories.length === 0 && (
                <p className="text-sm text-muted-foreground">Sin sublabels.</p>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

// Quién puede usar la label (solo lo ve el dueño). Solo la ven las personas marcadas; sin nadie
// marcado, nadie más que el dueño (que siempre puede usarlas todas). Las sublabels van
// con su label.
function LabelPeople({
  userIds,
  members,
  canEdit,
  saving,
  onSave,
}: {
  userIds: string[]
  members: Member[]
  canEdit: boolean
  saving: boolean
  onSave: (userIds: string[]) => Promise<unknown>
}) {
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>(userIds)
  // El dueño no se asigna: ya usa todas las labels.
  const people = members.filter((m) => !m.is_owner)
  const names = userIds.map((id) => members.find((m) => m.user_id === id)?.name ?? '¿?')
  const summary =
    userIds.length === 0 ? 'nadie' : names.length <= 2 ? names.join(', ') : `${names.length} personas`

  function toggle(id: string, checked: boolean) {
    setSelected(checked ? [...selected, id] : selected.filter((s) => s !== id))
  }

  return (
    <div className="relative">
      <Button
        size="sm"
        variant="outline"
        className="h-7 max-w-48 text-xs"
        disabled={!canEdit}
        title="Quién puede usar esta label"
        onClick={() => {
          setSelected(userIds)
          setOpen(!open)
        }}
      >
        <span className="truncate">Personas: {summary}</span>
      </Button>
      {open && (
        <div className="absolute right-0 z-10 mt-1 flex w-64 flex-col gap-2 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md">
          <p className="text-xs text-muted-foreground">
            Solo la ven las personas marcadas (tú siempre la ves).
          </p>
          {people.length === 0 && <p className="text-muted-foreground">Aún no hay más miembros.</p>}
          {people.length > 1 && (
            <button
              type="button"
              className="self-start text-xs underline underline-offset-2"
              onClick={() =>
                setSelected(selected.length === people.length ? [] : people.map((m) => m.user_id))
              }
            >
              {selected.length === people.length ? 'Desmarcar a todos' : 'Marcar a todos'}
            </button>
          )}
          <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
            {people.map((m) => (
              <label key={m.user_id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.includes(m.user_id)}
                  onChange={(event) => toggle(m.user_id, event.target.checked)}
                />
                <span className="truncate">{m.name}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button
              size="sm"
              className="h-7 text-xs"
              disabled={saving}
              onClick={() => onSave(selected).then(() => setOpen(false), () => {})}
            >
              Guardar
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
