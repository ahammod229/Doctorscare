import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export async function GET(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ notifications: [], unreadCount: 0 })
    }

    const notifications = await db.notification.findMany({
      where: { userId: sessionUser.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    })

    const unreadCount = notifications.filter((n) => !n.isRead).length
    return NextResponse.json({ notifications, unreadCount })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load notifications' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { id } = await req.json().catch(() => ({}))
    if (id) {
      await db.notification.updateMany({
        where: { id, userId: sessionUser.id },
        data: { isRead: true },
      })
    } else {
      await db.notification.updateMany({
        where: { userId: sessionUser.id, isRead: false },
        data: { isRead: true },
      })
    }

    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update notifications' }, { status: 500 })
  }
}
