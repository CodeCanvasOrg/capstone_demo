import { useState, useRef, useEffect } from 'react'
import { router } from '@inertiajs/react'
import { Paperclip, Search, Library, Upload, Check } from 'lucide-react'
import type { Data } from '@generated/data'
import { useWorkspace } from '@/providers/workspace_provider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import FileUploadForm from './form'
import type { FileUpload } from './card'
import { ProcessingStatusBadge } from '@/components/documents/status'
import { TruncatedName } from '@/components/truncated_name'
export type SourceChoice = Pick<Data.File, 'id' | 'filename' | 'processingStatus' | 'projects'>
/** Workspace files suit every case study; project files only suit their projects. */
export function selectable(file: SourceChoice, projectId: string | null) {
  return (
    !file.projects?.length ||
    (!!projectId && file.projects.some((project) => project.id === projectId))
  )
}
function toChoice(file: FileUpload): SourceChoice {
  return {
    id: file.id,
    filename: file.filename,
    processingStatus: file.processingStatus,
    projects: (file.projectIds ?? []).map((id) => ({ id, name: '' })),
  }
}
const PREPARING = ['uploaded', 'queued', 'processing']
export function SourcePicker({
  files,
  filesProp,
  selected,
  onChange,
  onUploaded,
  projectId = null,
  disabled = false,
}: {
  files: SourceChoice[]
  /** The page prop that `files` comes from, reloaded while an upload is being prepared. */
  filesProp: string
  selected: string[]
  onChange: (ids: string[]) => void
  onUploaded?: (file: SourceChoice) => void
  projectId?: string | null
  disabled?: boolean
}) {
  const latestSelection = useRef(selected)
  useEffect(() => {
    latestSelection.current = selected
  }, [selected])
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState('library')
  const [query, setQuery] = useState('')
  const [uploaded, setUploaded] = useState<FileUpload[]>([])
  const { dirtyKeys } = useWorkspace()
  // An upload receipt is a snapshot from the moment of upload ("queued"). Once the page's file
  // list includes the file, its status is the current one, so it replaces the receipt's.
  const latest = new Map(files.map((file) => [file.id, file]))
  const receipts = uploaded.map((file) => ({
    ...file,
    processingStatus: latest.get(file.id)?.processingStatus ?? file.processingStatus,
  }))
  const options = [
    ...new Map([...receipts.map(toChoice), ...files].map((file) => [file.id, file])).values(),
  ].filter((file) => selectable(file, projectId))
  // Refresh the page's file list while the dialog shows a file that is still being prepared.
  const preparing = open && options.some((file) => PREPARING.includes(file.processingStatus ?? ''))
  useEffect(() => {
    if (!preparing) return
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') router.reload({ only: [filesProp] })
    }, 2500)
    return () => clearInterval(interval)
  }, [preparing, filesProp])
  const matches = options.filter((file) =>
    (file.filename ?? '').toLowerCase().includes(query.toLowerCase())
  )
  const groups = [
    { label: 'This project', files: matches.filter((file) => file.projects?.length) },
    { label: 'Workspace library', files: matches.filter((file) => !file.projects?.length) },
  ].filter((group) => group.files.length)
  function allowLeave() {
    return (
      !dirtyKeys.includes('file-upload') ||
      window.confirm('Leave the staged upload? Files already uploaded remain in the library.')
    )
  }
  function changeOpen(next: boolean) {
    if (next || allowLeave()) setOpen(next)
  }
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" disabled={disabled}>
          <Paperclip className="size-3.5" />
          {selected.length ? `${selected.length} sources` : 'Sources'}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add source files</DialogTitle>
          <DialogDescription>Choose files or upload new ones.</DialogDescription>
        </DialogHeader>
        <Tabs
          className="min-w-0"
          value={tab}
          onValueChange={(next) => {
            if (tab !== 'upload' || allowLeave()) setTab(next)
          }}
        >
          <TabsList>
            <TabsTrigger value="library">
              <Library aria-hidden="true" className="size-4" />
              Library
            </TabsTrigger>
            <TabsTrigger value="upload">
              <Upload aria-hidden="true" className="size-4" />
              Upload
            </TabsTrigger>
          </TabsList>
          <TabsContent value="library" className="space-y-3 pt-3">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
              <Input
                aria-label="Search source library"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a file…"
                className="pl-9"
              />
            </div>
            <div className="max-h-80 overflow-y-auto">
              {groups.map((group) => (
                <section key={group.label} aria-label={group.label}>
                  {projectId && <h3 className="eyebrow pt-3 pb-1">{group.label}</h3>}
                  <div className="divide-y">
                    {group.files.map((file) => (
                      <label
                        key={file.id}
                        className="flex cursor-pointer items-center gap-3 py-3 text-sm"
                      >
                        <Checkbox
                          checked={selected.includes(file.id)}
                          onCheckedChange={(checked) =>
                            onChange(
                              checked
                                ? [...selected, file.id]
                                : selected.filter((id) => id !== file.id)
                            )
                          }
                        />
                        <TruncatedName name={file.filename ?? ''} className="flex-1" />
                        <ProcessingStatusBadge status={file.processingStatus} />
                      </label>
                    ))}
                  </div>
                </section>
              ))}
              {!options.length && (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No files yet. Upload a source.
                </p>
              )}
              {!!options.length && !matches.length && (
                <p className="py-6 text-sm text-muted-foreground">No matching files.</p>
              )}
            </div>
          </TabsContent>
          <TabsContent value="upload" className="space-y-3 pt-3">
            <FileUploadForm
              projectId={projectId}
              files={receipts}
              onSubmit={(file) => {
                setUploaded((current) => [...current, file])
                onUploaded?.(toChoice(file))
                latestSelection.current = [...latestSelection.current, file.id]
                onChange(latestSelection.current)
              }}
              onRemove={(index) => {
                const file = uploaded[index]
                onChange(selected.filter((id) => id !== file.id))
                setUploaded((current) => current.filter((_, i) => i !== index))
              }}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {projectId
                ? "Uploads are saved to this case study's project, even if you cancel this draft."
                : 'Uploads are saved to the library, even if you cancel this draft.'}
            </p>
          </TabsContent>
        </Tabs>
        <div className="flex items-center justify-between border-t pt-4">
          <span className="text-xs text-muted-foreground">{selected.length} selected</span>
          <Button type="button" size="sm" onClick={() => changeOpen(false)}>
            <Check aria-hidden="true" />
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
