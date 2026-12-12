import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { ALLOWED_GEMINI_MODELS, getAiConfig, saveAiConfig, testGeminiConnection } from '@/lib/ai/config'

export async function GET(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const [config, auditLogs] = await Promise.all([
      getAiConfig(),
      db.aiAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          user: { select: { name: true, email: true } },
        },
      }),
    ])

    return NextResponse.json({
      configured: Boolean(config.apiKey),
      maskedKey: config.maskedKey,
      source: config.source,
      model: config.model,
      enabled: config.enabled,
      customPromptNote: config.customPromptNote,
      availableModels: ALLOWED_GEMINI_MODELS,
      auditLogs,
    })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load AI settings' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const { apiKey, clearApiKey, model, enabled, customPromptNote } = await req.json()

    await saveAiConfig({
      apiKey,
      clearApiKey: Boolean(clearApiKey),
      model,
      enabled: typeof enabled === 'boolean' ? enabled : undefined,
      customPromptNote,
      updatedById: sessionUser.id,
    })

    const updated = await getAiConfig()
    return NextResponse.json({
      success: true,
      configured: Boolean(updated.apiKey),
      maskedKey: updated.maskedKey,
      source: updated.source,
      model: updated.model,
      enabled: updated.enabled,
      customPromptNote: updated.customPromptNote,
    })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update AI settings' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const body = await req.json().catch(() => ({}))
    const current = await getAiConfig()
    const keyToTest = body?.apiKey?.trim() || current.apiKey
    const modelToTest = body?.model || current.model

    if (!keyToTest) {
      return NextResponse.json({ ok: false, error: 'No Gemini API Key provided or configured.' }, { status: 400 })
    }

    const result = await testGeminiConnection(keyToTest, modelToTest)
    return NextResponse.json(result, { status: result.ok ? 200 : 400 })
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message || 'Connection test failed' }, { status: 500 })
  }
}
