import { Head } from '@inertiajs/react'
import { Link } from '@adonisjs/inertia/react'
import type { Data } from '@generated/data'
import { FolderOpen, ChevronRight } from 'lucide-react'
import {
  CollectionSearch,
  PaginationControls,
  type Pagination,
} from '@/components/collection_controls'
import { useWorkspaceId } from '@/providers/workspace_provider'
import { ProjectDialog } from '@/components/projects_dialog'
import { EmptyState } from '@/components/empty_state'
import { ListRowsSkeleton } from '@/components/skeletons'
import { useVisitPending } from '@/hooks/use_visit_pending'
export default function Index({
  projects,
  pagination,
  filters = { q: '' },
}: {
  projects: Data.Project[]
  pagination?: Pagination
  filters?: { q: string }
}) {
  const workspaceId = useWorkspaceId()
  const pending = useVisitPending()
  return (
    <div className="minimal-page">
      <Head title="Projects" />
      <header className="flex items-end justify-between gap-4">
        <div>
          <span aria-hidden="true" className="page-bar" />
          <h1 className="page-title text-3xl">Projects</h1>
        </div>
        <ProjectDialog />
      </header>
      <div className="mt-8 max-w-sm">
        <CollectionSearch collection="projects" q={filters.q} />
      </div>
      {pending ? (
        <ListRowsSkeleton className="mt-6 rounded-none border-x-0 bg-transparent" />
      ) : projects.length ? (
        <div className="mt-6 divide-y border-y">
          {projects.map((project) => (
            <Link
              key={project.id}
              route="projects.show"
              routeParams={{ workspaceId, projectId: project.id }}
              className="group flex items-center gap-4 px-2 py-5 transition-colors hover:bg-muted/50"
            >
              <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-medium">{project.name}</h2>
                {project.description && (
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    {project.description}
                  </p>
                )}
              </div>
              <ChevronRight className="size-4 text-muted-foreground opacity-0 group-hover:opacity-100" />
            </Link>
          ))}
        </div>
      ) : (
        <div className="mt-6">
          <EmptyState
            icon={FolderOpen}
            title={filters.q ? 'No matching projects' : 'No projects yet'}
            description={filters.q ? 'Try a different search.' : 'Group related case studies.'}
            action={!filters.q && <ProjectDialog />}
          />
        </div>
      )}
      <PaginationControls pagination={pagination} collection="projects" query={filters} />
    </div>
  )
}
