import { HttpResponse } from 'msw'
import type { Invite } from '../api/types.ts'
import { inviteSchema } from '../features/invites/schemas.ts'
import { readDb, toUser, writeDb, type Db, type DbInvite } from './db.ts'
import { delayedHttp as http } from './http.ts'
import { bearerToken, error, unauthorized } from './responses.ts'

// Mirrors the real API (nurture-api/src/controllers/invites.controller.js and docs/api-contract.md, "Invites").

const INVITE_DAYS = 7
const sentMessage = 'If that email belongs to a Nurture account, they’ll see your invitation.'
const inviteNotFound = () => error(404, 'not_found', 'Invite not found.')

function signedInUserId(db: Db, request: Request) {
  const token = bearerToken(request)
  const userId = token ? db.sessions[token] : undefined
  return userId && db.users.some((user) => user.id === userId) ? userId : undefined
}

const isPending = (invite: DbInvite) => invite.status === 'pending' && Date.parse(invite.expiresAt) > Date.now()

function findPending(db: Db, circleId: unknown, userId: string) {
  return db.invites?.find((item) => item.circleId === circleId && item.inviteeId === userId && isPending(item))
}

export const inviteHandlers = [
  http.post('/api/circles/:circleId/invites', async ({ request, params }) => {
    const db = readDb()
    const userId = signedInUserId(db, request)
    if (!userId) return unauthorized()
    const circle = db.circles.find((item) => item.id === params.circleId)
    const member = circle?.members.find((item) => item.user.id === userId)
    if (!circle || !member) return error(404, 'not_found', 'Circle not found.')
    if (member.role !== 'owner') return error(403, 'forbidden', "You don't have permission to do that.")
    const parsed = inviteSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return error(400, 'validation_error', 'Enter an email address.')

    // Unknown emails and your own do nothing, with the same answer, so inviting can't reveal accounts.
    const invitee = db.users.find((user) => user.email.toLowerCase() === parsed.data.email)
    if (invitee && invitee.id !== userId) {
      const now = new Date()
      const invite: DbInvite = {
        circleId: circle.id,
        inviteeId: invitee.id,
        invitedBy: userId,
        status: 'pending',
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString(),
      }
      // Inviting again replaces the earlier invite, whatever its status.
      db.invites = [
        ...(db.invites ?? []).filter((item) => !(item.circleId === circle.id && item.inviteeId === invitee.id)),
        invite,
      ]
      writeDb(db)
    }
    return HttpResponse.json({ message: sentMessage }, { status: 201 })
  }),

  http.get('/api/invites', async ({ request }) => {
    const db = readDb()
    const userId = signedInUserId(db, request)
    if (!userId) return unauthorized()
    const invites: Invite[] = (db.invites ?? [])
      .filter((item) => item.inviteeId === userId && isPending(item))
      .flatMap((item) => {
        const circle = db.circles.find((circle) => circle.id === item.circleId)
        if (!circle) return []
        return [
          {
            circleId: circle.id,
            circleName: circle.name,
            invitedBy: db.users.find((user) => user.id === item.invitedBy)?.name ?? null,
            createdAt: item.createdAt,
          },
        ]
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(({ createdAt: _createdAt, ...invite }) => invite)
    return HttpResponse.json({ invites })
  }),

  http.post('/api/invites/:circleId/accept', async ({ request, params }) => {
    const db = readDb()
    const userId = signedInUserId(db, request)
    if (!userId) return unauthorized()
    const invite = findPending(db, params.circleId, userId)
    const circle = db.circles.find((item) => item.id === params.circleId)
    if (!invite || !circle) return inviteNotFound()
    // Joining and answering happen together, as in the real transaction.
    if (!circle.members.some((item) => item.user.id === userId)) {
      const user = toUser(db.users.find((item) => item.id === userId)!)
      circle.members.push({ user, role: 'member', joinedAt: new Date().toISOString(), relationships: {} })
    }
    invite.status = 'accepted'
    writeDb(db)
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('/api/invites/:circleId/decline', async ({ request, params }) => {
    const db = readDb()
    const userId = signedInUserId(db, request)
    if (!userId) return unauthorized()
    const invite = findPending(db, params.circleId, userId)
    if (!invite) return inviteNotFound()
    invite.status = 'declined'
    writeDb(db)
    return new HttpResponse(null, { status: 204 })
  }),
]
