import { Head } from '@inertiajs/react'
import { Link } from '@adonisjs/inertia/react'
import type { Data } from '@generated/data'
import { Plus, FolderOpen } from 'lucide-react'
import { urlFor } from '@/client'
import { CaseStudyList } from '@/components/documents/case_study_list'
import { useWorkspaceId } from '@/providers/workspace_provider'
import { Button } from '@/components/ui/button'
import { ProjectDialog } from '@/components/projects_dialog'
import { ProjectFiles } from '@/components/projects/project_files'
import { RichTextEditor, textToRichText } from '@/components/rich_text_editor'
import { EmptyState } from '@/components/empty_state'
export default function Show({
  project,
  documents,
  files = [],
  attachableFiles = [],
}: {
  project: Data.Project
  documents: Data.Document[]
  files?: Data.File[]
  attachableFiles?: Data.File[]
}) {
  const workspaceId = useWorkspaceId()
  const createUrl = `${urlFor('documents.create', { workspaceId })}?projectId=${project.id}`
  return (
    <div className="minimal-page max-w-5xl">
      <Head title={project.name} />
      <nav aria-label="Breadcrumb" className="mb-10 text-xs text-muted-foreground">
        <Link
          route="projects.index"
          routeParams={{ workspaceId }}
          className="hover:text-foreground"
        >
          Projects
        </Link>
        <span className="mx-2">/</span>
        {project.name}
      </nav>
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <FolderOpen className="mb-4 size-6 text-muted-foreground" />
          <h1 className="page-title break-words text-2xl">{project.name}</h1>
        </div>
        <ProjectDialog project={project} />
      </header>
      {(project.description || project.descriptionContent) && (
        <RichTextEditor
          key={project.updatedAt}
          value={project.descriptionContent ?? textToRichText(project.description ?? '')}
          readOnly
          label="Project description"
          className="mt-6 max-w-3xl"
        />
      )}
      <ProjectFiles project={project} files={files} attachableFiles={attachableFiles} />
      <section className="mt-12">
        <div className="mb-4 flex items-center justify-between gap-3 border-b pb-4">
          <h2 className="text-sm font-medium">
            Case studies <span className="ml-2 text-muted-foreground">{documents.length}</span>
          </h2>
          <Button asChild size="sm">
            <Link href={createUrl}>
              <Plus className="size-3.5" />
              New case study
            </Link>
          </Button>
        </div>
        {documents.length ? (
          <CaseStudyList documents={documents} />
        ) : (
          <EmptyState
            size="compact"
            title="No case studies yet"
            description="Start with a brief and optional files."
            action={
              <Button asChild>
                <Link href={createUrl}>
                  <Plus aria-hidden="true" />
                  New case study
                </Link>
              </Button>
            }
          />
        )}
      </section>
    </div>
  )
}
