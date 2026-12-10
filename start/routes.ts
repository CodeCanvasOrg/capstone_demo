import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'
import {
  aiThrottle,
  loginIpThrottle,
  loginThrottle,
  passwordResetIpThrottle,
  passwordResetThrottle,
  renderThrottle,
  signupThrottle,
  verificationResendThrottle,
} from '#start/limiter'

router
  .get('/invitations/:token', [controllers.InvitationAcceptances, 'show'])
  .as('invitationAcceptances.show')
router
  .post('/invitations/:token/accept', [controllers.InvitationAcceptances, 'store'])
  .use([middleware.auth(), middleware.verified()])
  .as('invitationAcceptances.store')
// Public probes: no session, auth or guest middleware.
router.get('/health/live', [controllers.HealthChecks, 'live'])
router.get('/health/ready', [controllers.HealthChecks, 'ready'])
router.get('/', [controllers.Entry, 'handle']).as('home')
router
  .group(() => {
    router.get('signup', [controllers.NewAccount, 'create'])
    router.post('signup', [controllers.NewAccount, 'store']).use(signupThrottle)
    router.get('login', [controllers.Session, 'create'])
    router.post('login', [controllers.Session, 'store']).use([loginIpThrottle, loginThrottle])
    router.get('forgot-password', [controllers.PasswordReset, 'create']).as('password_reset.create')
    router
      .post('forgot-password', [controllers.PasswordReset, 'store'])
      .use([passwordResetIpThrottle, passwordResetThrottle])
      .as('password_reset.store')
  })
  .use(middleware.guest())
// A mailed reset link may be opened while signed in, so the form carries no guest middleware.
router.get('reset-password/:token', [controllers.PasswordReset, 'edit']).as('password_reset.edit')
router
  .post('reset-password/:token', [controllers.PasswordReset, 'update'])
  .use(passwordResetIpThrottle)
  .as('password_reset.update')
// The verification link may be opened in another browser, so it carries no auth middleware.
router
  .get('/verify-email/:token', [controllers.EmailVerification, 'verify'])
  .as('email_verification.verify')
router
  .group(() => {
    router.post('logout', [controllers.Session, 'destroy'])
    router
      .get('/verify-email', [controllers.EmailVerification, 'notice'])
      .as('email_verification.notice')
    router
      .post('/verify-email/resend', [controllers.EmailVerification, 'resend'])
      .use(verificationResendThrottle)
      .as('email_verification.resend')
    router
      .group(() => {
        router.get('/', [controllers.Settings, 'show']).as('settings.show')
        router.patch('/profile', [controllers.Settings, 'profile']).as('settings.profile')
        router
          .patch('/preferences', [controllers.Settings, 'preferences'])
          .as('settings.preferences')
        router.put('/password', [controllers.Settings, 'password']).as('settings.password')
        router
          .put('/credentials/:kind/:provider', [controllers.Settings, 'storeCredential'])
          .where('kind', /^(model|connector)$/)
          .as('settings.credentials.store')
        router
          .delete('/credentials/:kind/:provider', [controllers.Settings, 'destroyCredential'])
          .where('kind', /^(model|connector)$/)
          .as('settings.credentials.destroy')
      })
      .prefix('/settings')
    router
      .group(() => {
        router.get('/workspaces', [controllers.Workspaces, 'index']).as('workspaces.index')
        router.post('/workspaces', [controllers.Workspaces, 'store']).as('workspaces.store')
        router
          .group(() => {
            router.get('/', [controllers.Workspaces, 'show']).as('workspaces.show')
            router.patch('/', [controllers.Workspaces, 'update']).as('workspaces.update')
            router.post('/selection', [controllers.Workspaces, 'select']).as('workspaces.select')
            router
              .get('/members', [controllers.WorkspaceMembers, 'index'])
              .as('workspace_members.index')
            router
              .delete('/members/:membershipId', [controllers.WorkspaceMembers, 'destroy'])
              .as('workspace_members.destroy')
            router
              .post('/invitations', [controllers.WorkspaceInvitations, 'store'])
              .as('workspaceInvitations.store')
            router
              .post('/invitations/:invitationId/resend', [
                controllers.WorkspaceInvitations,
                'resend',
              ])
              .as('workspaceInvitations.resend')
            router
              .delete('/invitations/:invitationId', [controllers.WorkspaceInvitations, 'destroy'])
              .as('workspaceInvitations.destroy')
            router
              .post('/documents/:documentId/issues', [controllers.DocumentIssues, 'store'])
              .as('documentIssues.store')
            router
              .patch('/documents/:documentId/issues/:issueId', [
                controllers.DocumentIssues,
                'update',
              ])
              .as('documentIssues.update')
            router
              .get('/documents/:documentId/preview', [controllers.ExportPdfs, 'htmlPreview'])
              .as('documentPreview.show')
            router
              .get('/documents/:documentId/preview/web', [controllers.ExportPdfs, 'webPreview'])
              .as('documentPreview.web')
            router.get('/templates', [controllers.Templates, 'index']).as('templates.index')
            router
              .get('/layout/catalog', [controllers.LayoutCatalog, 'show'])
              .as('layoutCatalog.show')
            router
              .get('/documents/:documentId/layout', [controllers.DocumentLayouts, 'show'])
              .use(renderThrottle)
              .as('documentLayouts.show')
            router
              .put('/documents/:documentId/layout', [controllers.DocumentLayouts, 'update'])
              .use(renderThrottle)
              .as('documentLayouts.update')
            router
              .post('/documents/:documentId/layout/preset', [
                controllers.DocumentLayouts,
                'applyPreset',
              ])
              .as('documentLayouts.applyPreset')
            router
              .get('/layout-presets', [controllers.LayoutPresets, 'index'])
              .as('layoutPresets.index')
            router
              .post('/layout-presets', [controllers.LayoutPresets, 'store'])
              .as('layoutPresets.store')
            router
              .patch('/layout-presets/:presetId', [controllers.LayoutPresets, 'update'])
              .as('layoutPresets.update')
            router
              .post('/layout-presets/:presetId/duplicate', [controllers.LayoutPresets, 'duplicate'])
              .as('layoutPresets.duplicate')
            router
              .delete('/layout-presets/:presetId', [controllers.LayoutPresets, 'destroy'])
              .as('layoutPresets.destroy')
            router.get('/collections', [controllers.Collections, 'index']).as('collections.index')
            router.post('/collections', [controllers.Collections, 'store']).as('collections.store')
            router
              .get('/collections/:collectionId', [controllers.Collections, 'show'])
              .as('collections.show')
            router
              .patch('/collections/:collectionId', [controllers.Collections, 'update'])
              .as('collections.update')
            router
              .post('/collections/:collectionId/arrange', [controllers.Collections, 'arrange'])
              .as('collections.arrange')
            router
              .post('/collections/:collectionId/approval', [controllers.Collections, 'approve'])
              .as('collections.approve')
            router
              .get('/collections/:collectionId/preview', [controllers.Collections, 'preview'])
              .use(renderThrottle)
              .as('collections.preview')
            router
              .get('/collections/:collectionId/download', [controllers.Collections, 'download'])
              .use(renderThrottle)
              .as('collections.download')
            router.get('/projects', [controllers.Projects, 'index']).as('projects.index')
            router.post('/projects', [controllers.Projects, 'store']).as('projects.store')
            router.get('/projects/:projectId', [controllers.Projects, 'show']).as('projects.show')
            router
              .patch('/projects/:projectId', [controllers.Projects, 'update'])
              .as('projects.update')
            router
              .get('/documents/:documentId/issues', [controllers.DocumentIssues, 'index'])
              .as('documentIssues.index')
            router
              .post('/documents/:documentId/reviews', [controllers.DocumentReviews, 'store'])
              .as('documentReviews.store')
            router
              .post('/documents/:documentId/approvals', [controllers.DocumentReviews, 'approve'])
              .as('documentReviews.approve')
            router
              .get('/documents/:documentId/versions/:versionId/preview/:format', [
                controllers.ExportPdfs,
                'legacyPreview',
              ])
              .as('documentPreviews.legacy')
            router
              .get('/documents/:documentId/preview/pdf', [controllers.ExportPdfs, 'preview'])
              .use(renderThrottle)
              .as('exportPdfs.preview')
            router
              .post('/documents/:documentId/exports/pdf', [controllers.ExportPdfs, 'handle'])
              .use(renderThrottle)
              .as('exportPdfs.store')
            router
              .post('/documents/:documentId/exports/web', [controllers.ExportPdfs, 'web'])
              .use(renderThrottle)
              .as('exportPdfs.web')
            router
              .get('/documents/:documentId/exports/:taskId/download', [
                controllers.ExportPdfs,
                'download',
              ])
              .as('exportPdfs.download')
            router
              .get('/files/:id/revisions/:revisionId/assets/:assetId', [
                controllers.Assets,
                'derived',
              ])
              .as('assets.derived')
            router.resource('documents', controllers.Documents).except(['show'])
            router.post('/briefs', [controllers.Briefs, 'store']).use(aiThrottle).as('briefs.store')
            router
              .get('/documents/:documentId/images', [controllers.DocumentImages, 'index'])
              .as('documentImages.index')
            router
              .post('/documents/:documentId/images', [controllers.DocumentImages, 'store'])
              .as('documentImages.store')
            router
              .get('/documents/:documentId/images/:imageId', [controllers.DocumentImages, 'show'])
              .as('documentImages.show')
            router
              .patch('/documents/:documentId/images/:imageId', [
                controllers.DocumentImages,
                'update',
              ])
              .as('documentImages.update')
            // Template thumbnails for the New case study form, which has no document yet (404 without the pilot).
            router
              .get('/canvas-templates', [controllers.CanvasTemplates, 'workspaceIndex'])
              .as('canvasTemplates.workspaceIndex')
            router
              .get('/canvas-templates/:templateId/preview', [
                controllers.CanvasTemplates,
                'workspacePreview',
              ])
              .as('canvasTemplates.workspacePreview')
            // Canvas editor (CANVAS_EDITOR=pilot; 404 otherwise).
            router
              .get('/documents/:documentId/canvas', [controllers.DocumentCanvases, 'show'])
              .as('documentCanvases.show')
            router
              .get('/documents/:documentId/canvas/project', [
                controllers.DocumentCanvases,
                'project',
              ])
              .as('documentCanvases.project')
            router
              .post('/documents/:documentId/canvas/enable', [
                controllers.DocumentCanvases,
                'enable',
              ])
              .as('documentCanvases.enable')
            router
              .post('/documents/:documentId/canvas/disable', [
                controllers.DocumentCanvases,
                'disable',
              ])
              .as('documentCanvases.disable')
            router
              .put('/documents/:documentId/canvas/draft', [controllers.DocumentCanvases, 'draft'])
              .as('documentCanvases.draft')
            router
              .post('/documents/:documentId/canvas/versions', [
                controllers.DocumentCanvases,
                'save',
              ])
              .as('documentCanvases.save')
            router
              .get('/documents/:documentId/canvas/templates', [
                controllers.CanvasTemplates,
                'index',
              ])
              .as('canvasTemplates.index')
            router
              .get('/documents/:documentId/canvas/templates/:templateId/preview', [
                controllers.CanvasTemplates,
                'preview',
              ])
              .as('canvasTemplates.preview')
            // Portfolio page generation for the canvas (CANVAS_EDITOR=pilot and CANVAS_GENERATION=on; 404 otherwise).
            router
              .post('/documents/:documentId/canvas/generate', [
                controllers.CanvasGenerations,
                'store',
              ])
              .use(aiThrottle)
              .as('canvasGenerations.store')
            router
              .get('/documents/:documentId/canvas/generation', [
                controllers.CanvasGenerations,
                'show',
              ])
              .as('canvasGenerations.show')
            router
              .post('/documents/:documentId/canvas/pages/:index/regenerate', [
                controllers.CanvasGenerations,
                'regenerate',
              ])
              .where('index', router.matchers.number())
              .use(aiThrottle)
              .as('canvasGenerations.regenerate')
            router
              .post('/documents/:documentId/versions', [controllers.DocumentVersions, 'handle'])
              .as('documentVersions.store')
            router
              .post('/documents/:documentId/revisions', [controllers.DocumentRevisions, 'handle'])
              .as('documentRevisions.store')
            router
              .post('/documents/:documentId/generation', [controllers.DocumentTasks, 'generate'])
              .use(aiThrottle)
              .as('documentTasks.generate')
            router
              .put('/documents/:documentId/sources', [controllers.DocumentTasks, 'sources'])
              .as('documentTasks.sources')
            router
              .get('/tasks/:taskId', [controllers.DocumentTasks, 'show'])
              .as('documentTasks.show')
            router
              .get('/files/:id/download', [controllers.Assets, 'download'])
              .as('assets.download')
            router.post('/files/:id/retry', [controllers.DocumentTasks, 'retry']).as('files.retry')
            router
              .get('/documents/:documentId/evidence/:chunkId', [controllers.Assets, 'evidence'])
              .as('assets.evidence')
            router
              .get('/documents/:documentId/evidence/:chunkId/asset', [controllers.Assets, 'asset'])
              .as('assets.evidenceAsset')
            router.post('files/uploads', [controllers.Uploads, 'handle'])
            router
              .post('/files/:id/projects', [controllers.FileProjects, 'store'])
              .as('fileProjects.store')
            router
              .delete('/files/:id/projects/:projectId', [controllers.FileProjects, 'destroy'])
              .as('fileProjects.destroy')
            router.resource('files', controllers.Files).except(['show']).as('files')
          })
          .prefix('/workspaces/:workspaceId')
          .use(middleware.resolveWorkspace())

        // GET compatibility is authorized against the resource's actual workspace.
        router
          .get('/documents/:id/edit', [controllers.LegacyResources, 'document'])
          .as('legacy.document')
        router
          .get('/documents/:documentId/export/pdf', [controllers.LegacyResources, 'document'])
          .as('legacy.export')
        router.get('/files/:id/edit', [controllers.LegacyResources, 'file']).as('legacy.file')
        router.get('/documents', [controllers.Entry, 'handle']).as('legacy.entry0')
        router.get('/documents/create', [controllers.Entry, 'handle']).as('legacy.entry1')
        router.get('/documents/shares', [controllers.Entry, 'handle']).as('legacy.entry2')
        router.get('/files', [controllers.Entry, 'handle']).as('legacy.entry3')
        router.get('/files/create', [controllers.Entry, 'handle']).as('legacy.entry4')
        router
          .post('/documents/:documentId/shares', [controllers.LegacyResources, 'retired'])
          .as('shares.store')
        router
          .put('/documents/:documentId/shares/:id', [controllers.LegacyResources, 'retired'])
          .as('shares.update')
        router
          .delete('/documents/:documentId/shares/:id', [controllers.LegacyResources, 'retired'])
          .as('shares.destroy')
        for (const prefix of ['documents', 'files']) {
          router
            .route(
              `/${prefix}`,
              ['POST', 'PUT', 'PATCH', 'DELETE'],
              [controllers.LegacyResources, 'retired']
            )
            .as(`legacy.${prefix}.collection`)
          router
            .route(
              `/${prefix}/*`,
              ['POST', 'PUT', 'PATCH', 'DELETE'],
              [controllers.LegacyResources, 'retired']
            )
            .as(`legacy.${prefix}.mutation`)
        }
      })
      .use(middleware.verified())
  })
  .use(middleware.auth())
