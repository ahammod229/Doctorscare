import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export async function GET(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ conversations: [], messages: [] })
    }

    const { searchParams } = new URL(req.url)
    const conversationId = searchParams.get('conversationId')

    if (conversationId) {
      const conv = await db.aiConversation.findFirst({
        where: { id: conversationId, userId: sessionUser.id },
        include: {
          messages: { orderBy: { createdAt: 'asc' } },
        },
      })
      if (!conv) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 })
      }
      return NextResponse.json({ conversation: conv })
    }

    const conversations = await db.aiConversation.findMany({
      where: { userId: sessionUser.id },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      select: {
        id: true,
        title: true,
        userRole: true,
        updatedAt: true,
        _count: { select: { messages: true } },
      },
    })

    return NextResponse.json({ conversations })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load conversations' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const conversationId = searchParams.get('id')
    if (!conversationId) {
      return NextResponse.json({ error: 'Conversation id is required' }, { status: 400 })
    }

    await db.aiConversation.deleteMany({
      where: { id: conversationId, userId: sessionUser.id },
    })

    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to delete conversation' }, { status: 500 })
  }
}
