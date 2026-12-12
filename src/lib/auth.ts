import crypto from 'crypto'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

const COOKIE_NAME = 'dc_session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface SessionPayload {
  id: string
  role: string
  email: string
  exp: number
}

export interface AuthenticatedUser {
  id: string
  name: string
  email: string
  role: string
  phone: string | null
  doctor: {
    id: string
    specialty: string
    qualification: string | null
    experience: number
    fee: number
    departmentId: string
    department: { id: string; name: string }
    availableDays: string
    startTime: string
    endTime: string
  } | null
}

function getSecret(): string {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET
  if (process.env.NEXTAUTH_SECRET) return process.env.NEXTAUTH_SECRET
  const seed = process.env.DATABASE_URL || 'doctors-care-local-dev-secret-change-in-prod'
  return crypto.createHash('sha256').update(`dc-auth:${seed}`).digest('hex')
}

export function createSessionToken(payload: { id: string; role: string; email: string }): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  }
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url')
  const sig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url')
  return `${encoded}.${sig}`
}

export function verifySessionToken(token: string | undefined | null): SessionPayload | null {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(encoded).digest('base64url')

  const sigBuf = Buffer.from(sig)
  const expectedBuf = Buffer.from(expectedSig)
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload
    if (!parsed?.id || !parsed?.exp || Date.now() > parsed.exp) return null
    return parsed
  } catch {
    return null
  }
}

export function setSessionCookie(res: NextResponse, user: { id: string; role: string; email: string }): void {
  const token = createSessionToken(user)
  res.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  })
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  })
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  const pairs = cookieHeader.split(';')
  for (const pair of pairs) {
    const idx = pair.indexOf('=')
    if (idx === -1) continue
    const k = pair.slice(0, idx).trim()
    if (k === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim())
    }
  }
  return null
}

export async function getSessionUser(req?: Request): Promise<AuthenticatedUser | null> {
  let token: string | null | undefined = null

  if (req) {
    token = parseCookieHeader(req.headers.get('cookie'), COOKIE_NAME)
  }
  if (!token) {
    try {
      const cookieStore = await cookies()
      token = cookieStore.get(COOKIE_NAME)?.value
    } catch {
      // ignore outside request scope
    }
  }

  const payload = verifySessionToken(token)
  if (!payload) return null

  const user = await db.user.findUnique({
    where: { id: payload.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      phone: true,
      doctor: {
        select: {
          id: true,
          specialty: true,
          qualification: true,
          experience: true,
          fee: true,
          departmentId: true,
          department: { select: { id: true, name: true } },
          availableDays: true,
          startTime: true,
          endTime: true,
        },
      },
    },
  })

  return user
}

export function escapeHtml(str: string | null | undefined): string {
  if (!str) return ''
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
