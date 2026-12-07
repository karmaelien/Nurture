import { fireEvent, screen, within, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '../../test/setup.ts'
import userEvent from '@testing-library/user-event'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { authApi } from '../../api/auth.ts'
import { setToken } from '../../api/token.ts'
import { DEMO_ACCOUNT } from '../../mocks/db.ts'
import { renderApp } from '../../test/renderApp.tsx'

beforeEach(async () => {
  setToken((await authApi.login(DEMO_ACCOUNT)).token)
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:test')
      static revokeObjectURL = vi.fn()
    },
  )
})
afterEach(() => vi.unstubAllGlobals())
it('keeps save feedback when an edited title no longer matches the search', async () => {
  const user = userEvent.setup()
  renderApp('/app/documents')
  await screen.findByRole('button', { name: /November visit summary/ })
  await user.type(screen.getByLabelText('Search documents'), 'November visit summary')
  await user.click(screen.getByRole('button', { name: 'Edit details & sharing' }))
  const form = within(screen.getByRole('dialog', { name: 'Edit document' }))
  await user.clear(form.getByLabelText('Document title'))
  await user.type(form.getByLabelText('Document title'), 'Renamed visit')
  await user.click(form.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByText('Document saved. Clear filters if it is not shown.')).toBeInTheDocument()
  expect(screen.getByLabelText('Search documents')).toHaveValue('November visit summary')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'No documents found' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(await screen.findByRole('button', { name: /Renamed visit/ })).toBeInTheDocument()
})

it('shows layout C, filters documents, edits sharing and deletes a document', async () => {
  const user = userEvent.setup()
  renderApp('/app/documents?circleId=c_demo')
  await screen.findByRole('heading', { name: 'Care documents' })
  await screen.findByRole('button', { name: /November visit summary/ })
  expect(screen.getByRole('link', { name: 'Documents' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('link', { name: 'Expenses' })).toHaveAttribute('href', '/app/expenses?circleId=c_demo')
  expect(screen.getByRole('button', { name: 'Care circle: Alvarez family' })).toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Filter by category'), 'financial')
  expect(screen.queryByRole('button', { name: /November visit summary/ })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Edit details & sharing' }))
  await user.selectOptions(screen.getByLabelText('Who can access'), 'circle')
  await user.click(screen.getByRole('button', { name: 'Save changes' }))
  await screen.findByText('Document saved. Clear filters if it is not shown.')
  expect(
    within(screen.getByRole('complementary', { name: 'Document details' })).getByText('Everyone in this circle'),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Delete document' }))
  await user.click(
    within(screen.getByRole('dialog', { name: 'Delete document?' })).getByRole('button', { name: 'Delete document' }),
  )
  await screen.findByText('Document deleted.')
  expect(screen.getByRole('heading', { name: 'No documents found' })).toBeInTheDocument()
})
it('opens an upload form and validates missing file selection', async () => {
  const user = userEvent.setup()
  renderApp('/app/documents')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Upload document' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Upload document' }))
  await user.type(screen.getByLabelText('Document title'), 'Test upload')
  await user.click(
    within(screen.getByRole('dialog', { name: 'Upload a document' })).getByRole('button', { name: 'Upload document' }),
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a file to upload.')
  expect(screen.getByLabelText('Who can access')).toHaveValue('selected')
})

it('shows a conflict without replacing a stale form or restoring access', async () => {
  const { documentsApi } = await import('../../api/documents.ts')
  const user = userEvent.setup()
  renderApp('/app/documents?circleId=c_demo')
  await screen.findByRole('button', { name: /November visit summary/ })
  await user.click(screen.getByRole('button', { name: 'Edit details & sharing' }))
  const original = (await documentsApi.list('c_demo')).documents.find((d) => d.id === 'doc_demo_0')!
  await documentsApi.update('c_demo', original.id, {
    version: original.version,
    sharing: { mode: 'selected', memberIds: [] },
  })
  await user.clear(screen.getByLabelText('Document title'))
  await user.type(screen.getByLabelText('Document title'), 'My unsaved edit')
  await user.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This document changed.')
  expect(screen.getByLabelText('Document title')).toHaveValue('My unsaved edit')
  const saved = (await documentsApi.list('c_demo')).documents.find((d) => d.id === original.id)!
  expect(saved.title).toBe(original.title)
  expect(saved.sharing.memberIds).toEqual([])
})

it('closes upload/edit popups on click-away without changing documents', async () => {
  const user = userEvent.setup()
  renderApp('/app/documents')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Upload document' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Upload document' }))
  fireEvent.click(screen.getByRole('dialog', { name: 'Upload a document' }), { clientX: -10, clientY: -10 })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Edit details & sharing' }))
  const edit = screen.getByRole('dialog', { name: 'Edit document' })
  await user.clear(within(edit).getByLabelText('Document title'))
  await user.type(within(edit).getByLabelText('Document title'), 'Unsaved title')
  fireEvent.click(edit, { clientX: -10, clientY: -10 })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.queryByText('Unsaved title')).not.toBeInTheDocument()
})

it('keeps document upload open while saving and shows a failed upload inside the popup', async () => {
  let release!: () => void
  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })
  server.use(
    http.post('/api/circles/:circleId/documents', async () => {
      await waiting
      return HttpResponse.json({ error: { code: 'unavailable', message: 'Upload unavailable.' } }, { status: 503 })
    }),
  )
  const user = userEvent.setup()
  renderApp('/app/documents')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Upload document' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Upload document' }))
  const dialog = screen.getByRole('dialog', { name: 'Upload a document' })
  await user.type(within(dialog).getByLabelText('Document title'), 'Upload test')
  await user.upload(
    within(dialog).getByLabelText('File'),
    new File(['%PDF sample'], 'sample.pdf', { type: 'application/pdf' }),
  )
  try {
    await user.click(within(dialog).getByRole('button', { name: 'Upload document' }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled())
    fireEvent.click(dialog, { clientX: -10, clientY: -10 })
    expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false)
    expect(dialog).toBeInTheDocument()
    release()
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Upload unavailable.')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Close' })).toBeEnabled())
  } finally {
    release()
  }
})

it('shows failed processing, preserves preview access, and retries without re-uploading', async () => {
  const { documentsApi } = await import('../../api/documents.ts')
  const { server } = await import('../../test/setup.ts')
  const { http, HttpResponse } = await import('msw')
  const initial = await documentsApi.list('c_demo')
  let ready = false
  let retries = 0
  server.use(
    http.get('/api/circles/c_demo/documents', () =>
      HttpResponse.json({
        documents: initial.documents.map((d) => ({
          ...d,
          processingStatus: ready ? 'ready' : 'failed',
          processingError: ready ? null : 'embedding_unavailable',
        })),
      }),
    ),
    http.post('/api/circles/c_demo/documents/:id/process', ({ params }) => {
      retries++
      ready = true
      return HttpResponse.json({
        document: {
          ...initial.documents.find((d) => d.id === params.id),
          processingStatus: 'ready',
          processingError: null,
        },
      })
    }),
  )
  renderApp('/app/documents?circleId=c_demo')
  const user = userEvent.setup()
  await screen.findByText('The search service was unavailable. You can retry processing.')
  expect(await screen.findByRole('link', { name: 'Download original' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry processing' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Retry processing' })).not.toBeInTheDocument())
  expect(retries).toBe(1)
  await user.click(await screen.findByRole('button', { name: 'Reprocess PDF' }))
  await waitFor(() => expect(retries).toBe(2))
  expect(screen.getByRole('complementary', { name: 'Document details' })).toHaveTextContent('Ready for search')
})

it('accepts PDFs and images and displays PDF processing progress during the request', async () => {
  const { documentsApi } = await import('../../api/documents.ts')
  const { server } = await import('../../test/setup.ts')
  const { http, HttpResponse, delay } = await import('msw')
  const initial = (await documentsApi.list('c_demo')).documents[0]
  server.use(
    http.post('/api/circles/c_demo/documents', async () => {
      await delay(100)
      return HttpResponse.json(
        { document: { ...initial, processingStatus: 'ready', processingError: null } },
        { status: 201 },
      )
    }),
  )
  renderApp('/app/documents?circleId=c_demo')
  const user = userEvent.setup()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Upload document' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Upload document' }))
  expect(screen.getByLabelText('File')).toHaveAttribute(
    'accept',
    'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png',
  )
  await user.upload(screen.getByLabelText('File'), new File(['%PDF-test'], 'report.pdf', { type: 'application/pdf' }))
  await user.click(
    within(screen.getByRole('dialog', { name: 'Upload a document' })).getByRole('button', { name: 'Upload document' }),
  )
  expect(screen.getByRole('button', { name: 'Uploading and processing…' })).toBeDisabled()
  await screen.findByText('Document uploaded and ready for search.')
})

it('moves a document to another care profile while preserving the current list filter', async () => {
  const updates: Record<string, unknown>[] = []
  server.use(
    http.patch('/api/circles/:circleId/documents/:documentId', async ({ request }) => {
      updates.push((await request.clone().json()) as Record<string, unknown>)
      return undefined
    }),
  )
  const user = userEvent.setup()
  renderApp('/app/documents')
  await screen.findByRole('button', { name: /November visit summary/ })
  await user.selectOptions(screen.getByLabelText('Care profile'), 'r_rose')
  await user.click(screen.getByRole('button', { name: 'Edit details & sharing' }))
  const form = within(screen.getByRole('dialog', { name: 'Edit document' }))
  expect(form.getByLabelText('Care profile')).toHaveValue('r_rose')
  await user.selectOptions(form.getByLabelText('Care profile'), 'r_frank')
  await user.click(form.getByRole('button', { name: 'Save changes' }))
  await screen.findByText('Document saved. Clear filters if it is not shown.')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Care profile')).toHaveValue('r_rose')
  expect(screen.queryByRole('button', { name: /November visit summary/ })).not.toBeInTheDocument()
  await user.selectOptions(screen.getByLabelText('Care profile'), 'r_frank')
  expect(await screen.findByRole('button', { name: /November visit summary/ })).toBeInTheDocument()
  const { documentsApi } = await import('../../api/documents.ts')
  const moved = (await documentsApi.list('c_demo')).documents.find((doc) => doc.id === 'doc_demo_0')!
  expect(updates[0]).toMatchObject({ recipientId: 'r_frank', version: 1 })
  expect(updates[0]).not.toHaveProperty('sharing')
  expect(moved).toMatchObject({
    recipientId: 'r_frank',
    version: 2,
    processingStatus: 'ready',
    fileName: 'november-visit-summary.pdf',
    sharing: { mode: 'selected', memberIds: ['u_daniel'] },
  })
})

it('keeps ordinary metadata edits compatible without sending an unchanged care profile', async () => {
  const updates: Record<string, unknown>[] = []
  server.use(
    http.patch('/api/circles/:circleId/documents/:documentId', async ({ request }) => {
      updates.push((await request.clone().json()) as Record<string, unknown>)
      return undefined
    }),
  )
  const user = userEvent.setup()
  renderApp('/app/documents')
  await screen.findByRole('button', { name: /November visit summary/ })
  await user.click(screen.getByRole('button', { name: 'Edit details & sharing' }))
  const form = within(screen.getByRole('dialog', { name: 'Edit document' }))
  await user.clear(form.getByLabelText('Document title'))
  await user.type(form.getByLabelText('Document title'), 'Updated metadata only')
  await user.selectOptions(form.getByLabelText('Document category'), 'personal')
  await user.click(form.getByRole('button', { name: 'Save changes' }))
  await screen.findByText('Document saved. Clear filters if it is not shown.')
  expect(updates).toHaveLength(1)
  expect(updates[0]).not.toHaveProperty('recipientId')
  expect(updates[0]).not.toHaveProperty('sharing')
  expect(updates[0]).toMatchObject({ title: 'Updated metadata only', category: 'personal', version: 1 })
})
