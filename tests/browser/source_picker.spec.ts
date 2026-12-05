import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import drive from '@adonisjs/drive/services/main'
import { account, reset } from '../helpers/workspaces.ts'

test.group('Source picker: uploads', (group) => {
  group.each.setup(async (current) => {
    // The create form's own Bee tour is a non-modal dialog that would cover the controls.
    await current.context.browserContext.addInitScript(() => {
      try {
        localStorage.setItem('codecanvas:bee-tour-create', 'done')
      } catch {
        // storage blocked: the tour simply shows
      }
    })
    await reset()
    drive.fake()
  })
  group.each.teardown(() => drive.restore())

  test('an upload stops showing "Queued" once its file is prepared', async ({
    browserContext,
    visit,
    assert,
  }) => {
    const a = await account()
    await browserContext.loginAs(a.user)
    const page = await visit(`/workspaces/${a.workspace.id}/documents/create`)
    await page.locator('[data-tour="create-sources"] [data-slot=dialog-trigger]').click()
    const picker = page.getByRole('dialog', { name: 'Add source files' })
    await picker.getByRole('tab', { name: 'Upload' }).click()
    await picker.locator('input[type=file]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Project evidence'),
    })
    await picker.getByRole('button', { name: 'Upload 1 file', exact: true }).click()
    const receipt = picker.getByRole('listitem').filter({ hasText: 'notes.txt' })
    await receipt.getByText('Queued', { exact: true }).waitFor()

    // The worker finishes preparing the file; nobody reloads the page.
    const run = await db
      .from('processing_runs')
      .join('file_revisions', 'file_revisions.id', 'processing_runs.file_revision_id')
      .join('files', 'files.id', 'file_revisions.file_id')
      .where('files.filename', 'notes.txt')
      .where('files.workspace_id', a.workspace.id)
      .select('processing_runs.id')
      .firstOrFail()
    await db.from('processing_runs').where('id', run.id).update({ status: 'ready' })

    // Both the upload receipt and the library row pick up the new status.
    await receipt.getByText('Prepared', { exact: true }).waitFor({ timeout: 10000 })
    await picker.getByRole('tab', { name: 'Library' }).click()
    const row = picker.locator('label').filter({ hasText: 'notes.txt' })
    await row.getByText('Prepared', { exact: true }).waitFor()
    assert.equal(await picker.getByText('Queued', { exact: true }).count(), 0)
  })
})
