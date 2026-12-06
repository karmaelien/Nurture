import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { File as NodeFile } from 'node:buffer'
import { FormData as NodeFormData, Request as NodeRequest } from 'undici'
import { authApi } from '../../api/auth.ts'
import { documentsApi } from '../../api/documents.ts'
import { request } from '../../api/client.ts'
import { setToken } from '../../api/token.ts'
import { DEMO_ACCOUNT, readDb, writeDb } from '../../mocks/db.ts'
import { createDocumentSchema } from './schemas.ts'

// Install matching multipart constructors before MSW starts for this test file.
// jsdom File/FormData mixed with Node Request cannot round-trip binary uploads.
vi.stubGlobal('File', NodeFile)
vi.stubGlobal('FormData', NodeFormData)
vi.stubGlobal('Request', NodeRequest)
afterAll(() => vi.unstubAllGlobals())

beforeEach(async () => {
  setToken((await authApi.login(DEMO_ACCOUNT)).token)
})
const loginDaniel = async () =>
  setToken((await authApi.login({ email: 'daniel@example.test', password: 'mock-only-password' })).token)
it('filters inaccessible documents and denies file access and management to readers', async () => {
  await loginDaniel()
  const list = (await documentsApi.list('c_demo')).documents
  expect(list.map((d) => d.id)).toContain('doc_demo_0')
  expect(list.map((d) => d.id)).not.toContain('doc_demo_2')
  expect(list.every((d) => !d.canManage)).toBe(true)
  await expect(documentsApi.file('c_demo', 'doc_demo_2')).rejects.toMatchObject({ status: 404 })
  await expect(documentsApi.update('c_demo', 'doc_demo_0', { version: 1, title: 'Changed' })).rejects.toMatchObject({
    status: 403,
  })
  await expect(documentsApi.remove('c_demo', 'doc_demo_0')).rejects.toMatchObject({ status: 403 })
})
it('changes sharing and deletes files while enforcing current membership', async () => {
  await documentsApi.update('c_demo', 'doc_demo_2', {
    version: 1,
    sharing: { mode: 'selected', memberIds: ['u_daniel'] },
  })
  await loginDaniel()
  expect((await documentsApi.file('c_demo', 'doc_demo_2')).size).toBeGreaterThan(0)
  const db = readDb()
  db.circles[0].members = db.circles[0].members.filter((m) => m.user.id !== 'u_daniel')
  writeDb(db)
  await expect(documentsApi.file('c_demo', 'doc_demo_2')).rejects.toMatchObject({ status: 404 })
  setToken((await authApi.login(DEMO_ACCOUNT)).token)
  await documentsApi.remove('c_demo', 'doc_demo_2')
  await expect(documentsApi.file('c_demo', 'doc_demo_2')).rejects.toMatchObject({ status: 404 })
})
it('rejects invalid sharing and out-of-circle member IDs without changing data', async () => {
  expect(
    createDocumentSchema.safeParse({
      recipientId: 'r_rose',
      title: 'Test',
      category: 'medical',
      sharing: { mode: 'circle', memberIds: ['u_daniel'] },
    }).success,
  ).toBe(false)
  await expect(
    documentsApi.update('c_demo', 'doc_demo_0', { version: 1, sharing: { mode: 'selected', memberIds: ['outsider'] } }),
  ).rejects.toMatchObject({ status: 404 })
  const result = await request<{ document: { title: string } }>('/api/circles/c_demo/documents/doc_demo_0')
  expect(result.document.title).toBe('November visit summary')
})

it('rejects stale edits instead of restoring revoked sharing', async () => {
  const original = (await documentsApi.list('c_demo')).documents.find((d) => d.id === 'doc_demo_0')!
  const updated = await documentsApi.update('c_demo', original.id, {
    version: original.version,
    sharing: { mode: 'selected', memberIds: [] },
  })
  expect(updated.document.version).toBe(original.version + 1)
  await expect(
    documentsApi.update('c_demo', original.id, {
      version: original.version,
      title: 'Stale title',
      sharing: original.sharing,
    }),
  ).rejects.toMatchObject({ status: 409, code: 'document_conflict' })
  const saved = (await documentsApi.list('c_demo')).documents.find((d) => d.id === original.id)!
  expect(saved.title).toBe(original.title)
  expect(saved.sharing.memberIds).toEqual([])
})

it('only managers can retry processing', async () => {
  await loginDaniel()
  await expect(documentsApi.process('c_demo', 'doc_demo_0')).rejects.toMatchObject({ status: 403 })
  await expect(documentsApi.process('c_demo', 'doc_demo_2')).rejects.toMatchObject({ status: 404 })
  setToken((await authApi.login(DEMO_ACCOUNT)).token)
  const result = await documentsApi.process('c_demo', 'doc_demo_0')
  expect(result.document.processingStatus).toBe('ready')
  expect(result.document.version).toBe(1)
})

it('stores images without search processing and rejects processing attempts', async () => {
  const file = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'photo.png', { type: 'image/png' })
  const { document } = await documentsApi.upload('c_demo', file, {
    recipientId: 'r_rose',
    title: 'Photo',
    category: 'medical',
    sharing: { mode: 'circle', memberIds: [] },
  })
  expect(document.processingStatus).toBe('not_applicable')
  expect((await documentsApi.file('c_demo', document.id)).size).toBe(file.size)
  await expect(documentsApi.process('c_demo', document.id)).rejects.toMatchObject({ status: 415 })
})

it('preserves document access and rejects invalid or stale care-profile moves', async () => {
  const original = (await documentsApi.list('c_demo')).documents.find((doc) => doc.id === 'doc_demo_0')!
  const { document: moved } = await documentsApi.update('c_demo', original.id, {
    recipientId: 'r_frank',
    version: original.version,
  })
  expect(moved).toMatchObject({ ...original, recipientId: 'r_frank', version: original.version + 1 })
  await expect(
    documentsApi.update('c_demo', original.id, { recipientId: 'foreign-profile', version: moved.version }),
  ).rejects.toMatchObject({ status: 404 })
  await expect(
    documentsApi.update('c_demo', original.id, { recipientId: 'r_rose', version: original.version }),
  ).rejects.toMatchObject({ status: 409 })
  await loginDaniel()
  expect((await documentsApi.list('c_demo')).documents.find((doc) => doc.id === original.id)?.recipientId).toBe(
    'r_frank',
  )
  await expect(
    documentsApi.update('c_demo', original.id, { recipientId: 'r_rose', version: moved.version }),
  ).rejects.toMatchObject({ status: 403 })
})
