import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { runDoctorsCareAgent } from '@/lib/ai/gemini'

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    const body = await req.json()
    const message = String(body?.message || '').trim()
    const conversationId = body?.conversationId ? String(body.conversationId) : null
    const currentView = body?.currentView ? String(body.currentView) : 'landing'
    const attachment = body?.attachment || null

    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 })
    }

    if (message.length > 4000) {
      return NextResponse.json({ error: 'Message is too long (max 4000 characters)' }, { status: 400 })
    }

    if (attachment?.base64Data && attachment.base64Data.length > 5_500_000) {
      return NextResponse.json({ error: 'Attachment too large (max ~4MB)' }, { status: 400 })
    }

    const result = await runDoctorsCareAgent({
      user: sessionUser,
      message,
      conversationId,
      currentView,
      attachment,
    })

    return NextResponse.json(result)
  } catch (error: any) {
    console.error('AI Chat Error:', error)
    const rawMsg = error?.message || 'Failed to process AI request'
    const friendly =
      rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('API key not valid')
        ? 'আপনার দেওয়া Gemini API Key টি সঠিক নয়। দয়া করে Admin AI Settings অথবা .env-এ বৈধ API Key দিন।'
        : rawMsg
    return NextResponse.json({ error: friendly }, { status: 500 })
  }
}
