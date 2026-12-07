import { beforeEach, expect, it } from 'vitest'
import { authApi } from '../api/auth.ts'
import { circlesApi } from '../api/circles.ts'
import { invitesApi } from '../api/invites.ts'
import { setToken } from '../api/token.ts'
import { DEMO_ACCOUNT, readDb, writeDb } from './db.ts'

const sent = { message: 'If that email belongs to a Nurture account, they’ll see your invitation.' }
const elena = { name: 'Elena Martinez', email: 'elena@example.test', password: 'password123' }

const loginMaya = async () => setToken((await authApi.login(DEMO_ACCOUNT)).token)
const loginDaniel = async () =>
  setToken((await authApi.login({ email: 'daniel@example.test', password: 'mock-only-password' })).token)
const loginElena = async () => setToken((await authApi.login(elena)).token)

beforeEach(async () => {
  await authApi.register(elena)
  await loginMaya()
})

it('lets an owner invite an account, which the invitee sees with the circle and inviter only', async () => {
  // Case and spaces don't matter, as in the API.
  await expect(circlesApi.invite('c_demo', { email: '  Elena@Example.test ' })).resolves.toEqual(sent)
  await loginElena()
  expect((await authApi.me()).circles).toEqual([])
  expect((await invitesApi.list()).invites).toEqual([
    { circleId: 'c_demo', circleName: 'Alvarez family', invitedBy: 'Maya Alvarez' },
  ])
})

it('answers the same way for unknown emails and your own, without inviting anyone', async () => {
  await expect(circlesApi.invite('c_demo', { email: 'nobody@example.test' })).resolves.toEqual(sent)
  await expect(circlesApi.invite('c_demo', { email: DEMO_ACCOUNT.email })).resolves.toEqual(sent)
  expect(readDb().invites ?? []).toEqual([])
  await expect(circlesApi.invite('c_demo', { email: 'not an email' })).rejects.toMatchObject({
    status: 400,
    code: 'validation_error',
  })
})

it('only lets owners invite, and only to their own circles', async () => {
  await loginDaniel()
  await expect(circlesApi.invite('c_demo', { email: elena.email })).rejects.toMatchObject({
    status: 403,
    code: 'forbidden',
  })
  await loginElena()
  await expect(circlesApi.invite('c_demo', { email: elena.email })).rejects.toMatchObject({ status: 404 })
})

it('joins the circle on accept, and the invite is then gone', async () => {
  await circlesApi.invite('c_demo', { email: elena.email })
  await loginElena()
  await invitesApi.accept('c_demo')
  expect((await authApi.me()).circles).toMatchObject([{ id: 'c_demo', name: 'Alvarez family', role: 'member' }])
  const { circle } = await circlesApi.detail('c_demo')
  expect(circle.members.map((member) => member.user.name)).toContain('Elena Martinez')
  expect((await invitesApi.list()).invites).toEqual([])
  await expect(invitesApi.accept('c_demo')).rejects.toMatchObject({ status: 404 })
})

it('declines without joining, and a new invite replaces the declined one', async () => {
  await circlesApi.invite('c_demo', { email: elena.email })
  await loginElena()
  await invitesApi.decline('c_demo')
  expect((await invitesApi.list()).invites).toEqual([])
  expect((await authApi.me()).circles).toEqual([])
  await expect(invitesApi.decline('c_demo')).rejects.toMatchObject({ status: 404 })

  await loginMaya()
  await circlesApi.invite('c_demo', { email: elena.email })
  await loginElena()
  expect((await invitesApi.list()).invites).toHaveLength(1)
})

it('hides expired invites and refuses to accept them', async () => {
  await circlesApi.invite('c_demo', { email: elena.email })
  const db = readDb()
  db.invites![0].expiresAt = new Date(Date.now() - 1000).toISOString()
  writeDb(db)
  await loginElena()
  expect((await invitesApi.list()).invites).toEqual([])
  await expect(invitesApi.accept('c_demo')).rejects.toMatchObject({ status: 404, code: 'not_found' })
})

it('shows no inviter once their account is gone', async () => {
  await circlesApi.invite('c_demo', { email: elena.email })
  const db = readDb()
  db.invites![0].invitedBy = 'u_deleted'
  writeDb(db)
  await loginElena()
  expect((await invitesApi.list()).invites).toEqual([
    { circleId: 'c_demo', circleName: 'Alvarez family', invitedBy: null },
  ])
})

it('rejects answering without being logged in', async () => {
  setToken('missing')
  await expect(invitesApi.list()).rejects.toMatchObject({ status: 401 })
  await expect(invitesApi.accept('c_demo')).rejects.toMatchObject({ status: 401 })
})
