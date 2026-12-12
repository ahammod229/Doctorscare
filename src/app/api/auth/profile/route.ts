import { db } from '@/lib/db'
import { NextResponse } from 'next/server'
import { hash, compare } from 'bcryptjs'
import { getSessionUser, setSessionCookie } from '@/lib/auth'

export async function PUT(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { name, email, phone, currentPassword, newPassword } = await req.json()

    const user = await db.user.findUnique({ where: { id: sessionUser.id } })
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    let hashedPassword: string | undefined = undefined
    if (newPassword && newPassword.trim() !== '') {
      if (!currentPassword) {
        return NextResponse.json({ error: 'Current password is required to set a new password' }, { status: 400 })
      }
      const valid = await compare(currentPassword, user.password)
      if (!valid) {
        return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 })
      }
      if (newPassword.length < 6) {
        return NextResponse.json({ error: 'New password must be at least 6 characters' }, { status: 400 })
      }
      hashedPassword = await hash(newPassword, 10)
    }

    if (email && email !== user.email) {
      const existing = await db.user.findUnique({ where: { email } })
      if (existing) {
        return NextResponse.json({ error: 'Email already in use' }, { status: 409 })
      }
    }

    const updated = await db.user.update({
      where: { id: sessionUser.id },
      data: {
        ...(name && { name }),
        ...(email && { email }),
        ...(phone !== undefined && { phone }),
        ...(hashedPassword && { password: hashedPassword }),
      },
      select: { id: true, name: true, email: true, phone: true, role: true },
    })

    const res = NextResponse.json(updated)
    setSessionCookie(res, { id: updated.id, role: updated.role, email: updated.email })
    return res
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update profile' }, { status: 500 })
  }
}
