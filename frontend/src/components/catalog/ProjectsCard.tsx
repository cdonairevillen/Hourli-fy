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
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api'
import { PALETTE } from '@/lib/palette'
import type { Project, Workspace } from '@/lib/types'

// Proyectos del espacio. Cada uno será la puerta a su hoja de tareas (fase 3).
export function ProjectsCard({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient()
  const [showArchived, setShowArchived] = useState(false)
  const [color, setColor] = useState(PALETTE[0])
  const canEdit = workspace.is_owner && !workspace.archived
  const base = `/workspaces/${workspace.id}/projects`

  const projects = useQuery({
    queryKey: ['projects', workspace.id, showArchived],
    queryFn: () => apiGet<Project[]>(`${base}?include_archived=${showArchived}`),
  })
  // Prefijo ['projects', wid]: invalida la lista con y sin archivados.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['projects', workspace.id] })
  const create = useMutation({
    mutationFn: (name: string) => apiPost<Project>(base, { name, color }),
    onSuccess: refresh,
  })
  const update = useMutation({
    mutationFn: ({ id, ...body }: Partial<Project> & { id: string }) =>
      apiPatch<Project>(`${base}/${id}`, body),
    onSuccess: refresh,
  })
  // Solo se puede si no tiene horas; si las tiene, la API responde 409 y se muestra el motivo.
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete(`${base}/${id}`),
    onSuccess: refresh,
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Proyectos</CardTitle>
        <CardDescription>
          Cada proyecto tendrá su hoja de tareas. Archivar uno lo oculta, pero no borra sus horas.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {canEdit && (
          <div className="flex flex-col gap-2">
            <CreateByName placeholder="Nombre del proyecto" onCreate={create.mutateAsync} />
            <ColorPicker value={color} onChange={setColor} />
          </div>
        )}
        {workspace.is_owner && <ShowArchivedToggle checked={showArchived} onChange={setShowArchived} />}
        {(create.isError || update.isError || remove.isError) && (
          <p className="text-sm text-destructive">{(create.error ?? update.error ?? remove.error)?.message}</p>
        )}

        <div className="flex flex-col gap-2">
          {projects.isSuccess && projects.data.length === 0 && (
            <p className="text-sm text-muted-foreground">Aún no hay proyectos.</p>
          )}
          {projects.data?.map((project) => (
            <div key={project.id} className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-1 items-center gap-2">
                <span className="size-3 shrink-0 rounded-full" style={{ background: project.color }} />
                <EditableName
                  name={project.name}
                  canEdit={canEdit}
                  className={project.archived ? 'text-muted-foreground line-through' : 'font-medium'}
                  onRename={(name) => update.mutate({ id: project.id, name })}
                />
                {project.archived && <Badge variant="secondary">Archivado</Badge>}
              </div>
              {canEdit && (
                <div className="flex items-center gap-2">
                  <ColorPicker
                    value={project.color}
                    onChange={(newColor) => update.mutate({ id: project.id, color: newColor })}
                    small
                  />
                  <ArchiveButton
                    archived={project.archived}
                    onToggle={() => update.mutate({ id: project.id, archived: !project.archived })}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs text-destructive"
                    onClick={() =>
                      confirm(`¿Borrar «${project.name}»? Solo se puede si no tiene horas registradas.`) &&
                      remove.mutate(project.id)
                    }
                  >
                    Borrar
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
