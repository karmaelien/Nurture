import { beforeEach, expect, it } from 'vitest'
import { authApi } from '../api/auth.ts'
import { careApi } from '../api/care.ts'
import { circlesApi } from '../api/circles.ts'
import { documentsApi } from '../api/documents.ts'
import { setToken } from '../api/token.ts'
import { DEMO_ACCOUNT, readDb } from './db.ts'

// Mirrors nurture-api's DELETE /api/circles/:circleId/members/:userId and its database cascades.

const loginMaya = async () => setToken((await authApi.login(DEMO_ACCOUNT)).token)
const loginDaniel = async () =>
  setToken((await authApi.login({ email: 'daniel@example.test', password: 'mock-only-password' })).token)

beforeEach(loginMaya)

it('lets the owner remove a member, who then loses access to the circle', async () => {
  await loginDaniel()
  expect((await authApi.me()).circles.map((circle) => circle.id)).toEqual(['c_demo'])
  await loginMaya()

  await expect(circlesApi.removeMember('c_demo', 'u_daniel')).resolves.toBeUndefined()
  const { circle } = await circlesApi.detail('c_demo')
  expect(circle.members.map((member) => member.user.id)).toEqual(['u_demo'])

  await loginDaniel()
  expect((await authApi.me()).circles).toEqual([])
  await expect(circlesApi.detail('c_demo')).rejects.toMatchObject({ status: 404 })
})

it('unassigns their work instead of deleting it, and drops their document sharing', async () => {
  const assigned = (await careApi.tasks('c_demo', {})).tasks.filter((task) => task.assignedCaregiverId === 'u_daniel')
  expect(assigned.length).toBeGreaterThan(0)
  const shared = (await documentsApi.list('c_demo')).documents.filter(
    (document) => document.sharing.mode === 'selected' && document.sharing.memberIds.includes('u_daniel'),
  )
  expect(shared.length).toBeGreaterThan(0)

  await circlesApi.removeMember('c_demo', 'u_daniel')

  const tasks = (await careApi.tasks('c_demo', {})).tasks
  for (const task of assigned) expect(tasks.find((item) => item.id === task.id)?.assignedCaregiverId).toBeNull()
  const db = readDb()
  for (const record of [...db.care.appointments, ...db.care.medications, ...db.care.tasks])
    expect(record.assignedCaregiverId).not.toBe('u_daniel')
  const documents = (await documentsApi.list('c_demo')).documents
  for (const document of shared) {
    // Still there, just no longer shared with Daniel.
    expect(documents.find((item) => item.id === document.id)?.sharing).toEqual({ mode: 'selected', memberIds: [] })
  }
})

it('only lets the owner remove, and never removes the owner', async () => {
  await expect(circlesApi.removeMember('c_demo', 'u_demo')).rejects.toMatchObject({
    status: 403,
    code: 'forbidden',
    message: "The owner can't be removed.",
  })
  await loginDaniel()
  await expect(circlesApi.removeMember('c_demo', 'u_demo')).rejects.toMatchObject({ status: 403, code: 'forbidden' })
})

it('returns 404 for someone who isn’t a member, or a circle you aren’t in', async () => {
  await expect(circlesApi.removeMember('c_demo', 'u_nobody')).rejects.toMatchObject({ status: 404 })
  await circlesApi.removeMember('c_demo', 'u_daniel')
  await expect(circlesApi.removeMember('c_demo', 'u_daniel')).rejects.toMatchObject({ status: 404 })
  await loginDaniel()
  await expect(circlesApi.removeMember('c_demo', 'u_demo')).rejects.toMatchObject({ status: 404 })
})
