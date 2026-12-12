import { GoogleGenAI } from '@google/genai'
import { db } from '@/lib/db'
import { decryptSecret, encryptSecret, maskApiKey } from '@/lib/ai/crypto'

export const ALLOWED_GEMINI_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Fast & Recommended)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Advanced Reasoning)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (Legacy Fast)' },
]

export interface AiRuntimeConfig {
  apiKey: string | null
  maskedKey: string | null
  source: 'database' | 'env' | 'none'
  model: string
  enabled: boolean
  customPromptNote: string
}

export async function getAiConfig(): Promise<AiRuntimeConfig> {
  const settings = await db.systemSetting.findMany({
    where: {
      key: { in: ['GEMINI_API_KEY', 'GEMINI_MODEL', 'AI_ENABLED', 'AI_CUSTOM_NOTE'] },
    },
  })

  const map = new Map(settings.map((s) => [s.key, s]))

  let apiKey: string | null = null
  let source: 'database' | 'env' | 'none' = 'none'

  const dbKey = map.get('GEMINI_API_KEY')
  if (dbKey?.value) {
    const decrypted = dbKey.isEncrypted ? decryptSecret(dbKey.value) : dbKey.value
    if (decrypted && decrypted.trim()) {
      apiKey = decrypted.trim()
      source = 'database'
    }
  }

  if (!apiKey && process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    apiKey = process.env.GEMINI_API_KEY.trim()
    source = 'env'
  }

  const dbModel = map.get('GEMINI_MODEL')?.value
  const model = dbModel || process.env.GEMINI_MODEL || 'gemini-2.5-flash'

  const enabledSetting = map.get('AI_ENABLED')?.value
  const enabled = enabledSetting !== undefined ? enabledSetting === 'true' : true

  const customPromptNote = map.get('AI_CUSTOM_NOTE')?.value || ''

  return {
    apiKey,
    maskedKey: apiKey ? maskApiKey(apiKey) : null,
    source,
    model,
    enabled,
    customPromptNote,
  }
}

export async function saveAiConfig(params: {
  apiKey?: string
  clearApiKey?: boolean
  model?: string
  enabled?: boolean
  customPromptNote?: string
  updatedById?: string
}): Promise<void> {
  const ops: Promise<any>[] = []

  if (params.clearApiKey) {
    ops.push(
      db.systemSetting.deleteMany({
        where: { key: 'GEMINI_API_KEY' },
      })
    )
  } else if (params.apiKey && params.apiKey.trim()) {
    const encrypted = encryptSecret(params.apiKey.trim())
    ops.push(
      db.systemSetting.upsert({
        where: { key: 'GEMINI_API_KEY' },
        create: {
          key: 'GEMINI_API_KEY',
          value: encrypted,
          isEncrypted: true,
          updatedById: params.updatedById,
        },
        update: {
          value: encrypted,
          isEncrypted: true,
          updatedById: params.updatedById,
        },
      })
    )
  }

  if (params.model) {
    ops.push(
      db.systemSetting.upsert({
        where: { key: 'GEMINI_MODEL' },
        create: {
          key: 'GEMINI_MODEL',
          value: params.model,
          isEncrypted: false,
          updatedById: params.updatedById,
        },
        update: {
          value: params.model,
          updatedById: params.updatedById,
        },
      })
    )
  }

  if (typeof params.enabled === 'boolean') {
    ops.push(
      db.systemSetting.upsert({
        where: { key: 'AI_ENABLED' },
        create: {
          key: 'AI_ENABLED',
          value: String(params.enabled),
          isEncrypted: false,
          updatedById: params.updatedById,
        },
        update: {
          value: String(params.enabled),
          updatedById: params.updatedById,
        },
      })
    )
  }

  if (params.customPromptNote !== undefined) {
    ops.push(
      db.systemSetting.upsert({
        where: { key: 'AI_CUSTOM_NOTE' },
        create: {
          key: 'AI_CUSTOM_NOTE',
          value: params.customPromptNote,
          isEncrypted: false,
          updatedById: params.updatedById,
        },
        update: {
          value: params.customPromptNote,
          updatedById: params.updatedById,
        },
      })
    )
  }

  await Promise.all(ops)
}

export async function testGeminiConnection(apiKey: string, model: string): Promise<{ ok: boolean; reply?: string; error?: string }> {
  try {
    const ai = new GoogleGenAI({ apiKey })
    const res = await ai.models.generateContent({
      model: model || 'gemini-2.5-flash',
      contents: 'Reply with strictly: "Doctors Care AI Connected"',
      config: { maxOutputTokens: 32, temperature: 0 },
    })
    return { ok: true, reply: res.text || 'Connected' }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to connect to Gemini API' }
  }
}
