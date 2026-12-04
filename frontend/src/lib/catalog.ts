import { useQuery } from '@tanstack/react-query'
import { apiGet } from '@/lib/api'
import { useMe } from '@/lib/auth'
import type { Category, Project, Subcategory, Workspace } from '@/lib/types'

// Catálogo completo del espacio (archivados incluidos) con búsquedas por id.
// Los archivados hacen falta para poner nombre a registros antiguos; los desplegables
// usan solo los activos.
export function useCatalog(wid: string) {
  const projects = useQuery({
    queryKey: ['projects', wid, true],
    queryFn: () => apiGet<Project[]>(`/workspaces/${wid}/projects?include_archived=true`),
  })
  const categories = useQuery({
    queryKey: ['categories', wid, true],
    queryFn: () => apiGet<Category[]>(`/workspaces/${wid}/categories?include_archived=true`),
  })
  // Para saber qué labels me tocan: quién soy y si soy el dueño (misma caché que el resto).
  const me = useMe()
  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => apiGet<Workspace[]>('/workspaces'),
  })
  const isOwner = !!workspaces.data?.find((w) => w.id === wid)?.is_owner

  const projectById = new Map((projects.data ?? []).map((p) => [p.id, p]))
  const categoryById = new Map((categories.data ?? []).map((c) => [c.id, c]))
  const subcategoryById = new Map<string, Subcategory>(
    (categories.data ?? []).flatMap((c) => c.subcategories.map((s) => [s.id, s] as const)),
  )
  // Para los desplegables: solo labels activas y, dentro, solo sublabels activas.
  const activeCategories = (categories.data ?? [])
    .filter((c) => !c.archived)
    .map((c) => ({ ...c, subcategories: c.subcategories.filter((s) => !s.archived) }))
  // Las que puedo elegir al registrar: el dueño todas; los demás, las abiertas (sin nadie
  // asignado) y las asignadas a mí. La API lo vuelve a comprobar al guardar.
  const myCategories = activeCategories.filter(
    (c) => isOwner || c.user_ids.length === 0 || (!!me.data && c.user_ids.includes(me.data.id)),
  )

  // "Acto 1 › Personajes" o solo "Gestión".
  function labelText(categoryId: string, subcategoryId: string | null): string {
    const category = categoryById.get(categoryId)?.name ?? '¿?'
    const sub = subcategoryId ? subcategoryById.get(subcategoryId)?.name : null
    return sub ? `${category} › ${sub}` : category
  }

  return {
    isLoading: projects.isLoading || categories.isLoading,
    projects: projects.data ?? [],
    projectById,
    activeCategories,
    labelText,
    myCategories,
  }
}
