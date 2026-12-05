import { FileImage, FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ProcessingStatusBadge } from '@/components/documents/status'
import { TruncatedName } from '@/components/truncated_name'

export type FileUpload = {
  id: string
  filename: string
  filetype: string | null
  objectKey?: string
  downloadUrl: string | null
  projectIds?: string[]
  /** The receipt says `queued`; the page's file list later reports `processing`, `ready`, …. */
  processingStatus?: string
}

export type FilePreview = Omit<FileUpload, 'id'> & { id?: string }

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg']

type FileCardProps = {
  file: FilePreview
  onRemove?: () => void
  disabled?: boolean
  removeLabel?: string
}

export default function FileCard({ file, onRemove, disabled, removeLabel }: FileCardProps) {
  const isImage = file.filetype ? IMAGE_EXTENSIONS.includes(file.filetype) : false

  return (
    <div className="flex items-center gap-3 border border-border bg-card py-2.5 pr-2.5 pl-3">
      {isImage && file.downloadUrl ? (
        <img
          src={file.downloadUrl}
          alt=""
          className="size-9 shrink-0 border border-border object-cover"
        />
      ) : (
        <span className="flex size-9 shrink-0 items-center justify-center border border-border">
          {isImage ? (
            <FileImage className="size-4 text-muted-foreground" />
          ) : (
            <FileText className="size-4 text-muted-foreground" />
          )}
        </span>
      )}

      <div className="min-w-0 flex-1">
        <TruncatedName name={file.filename || 'Untitled file'} className="text-sm font-medium" />
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{file.filetype?.replace('.', '').toUpperCase() ?? 'File'}</span>
          {file.processingStatus && <ProcessingStatusBadge status={file.processingStatus} />}
        </div>
      </div>

      {onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onRemove}
          disabled={disabled}
          aria-label={removeLabel ?? `Remove ${file.filename}`}
        >
          <X />
        </Button>
      )}
    </div>
  )
}
