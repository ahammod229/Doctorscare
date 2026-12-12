import { GoogleGenAI, type Content, type Part } from '@google/genai'
import { db } from '@/lib/db'
import type { AuthenticatedUser } from '@/lib/auth'
import { generateContentWithFallback, getAiConfig } from '@/lib/ai/config'
import { buildSystemPrompt } from '@/lib/ai/system-prompt'
import { executeAiTool, getToolDeclarationsForRole, type UiAction } from '@/lib/ai/tools'

export interface ChatAttachment {
  fileName: string
  mimeType: string
  base64Data: string
}

export interface RunAgentInput {
  user: AuthenticatedUser | null
  message: string
  conversationId?: string | null
  currentView?: string
  attachment?: ChatAttachment | null
}

export interface RunAgentResult {
  conversationId: string | null
  reply: string
  uiActions: UiAction[]
  toolsUsed: string[]
  model: string
  needsApiKey?: boolean
}

export async function runDoctorsCareAgent(input: RunAgentInput): Promise<RunAgentResult> {
  const config = await getAiConfig()

  if (!config.enabled) {
    return {
      conversationId: input.conversationId || null,
      reply: 'Doctors Care AI is currently disabled by the system administrator.',
      uiActions: [],
      toolsUsed: [],
      model: config.model,
    }
  }

  if (!config.apiKey) {
    return {
      conversationId: input.conversationId || null,
      reply:
        'Gemini API Key এখনো সেট করা হয়নি। অ্যাডমিন হিসেবে লগইন করে **AI Settings** থেকে Gemini API Key সেট করুন অথবা `.env` ফাইলে `GEMINI_API_KEY` যোগ করুন।',
      uiActions: [],
      toolsUsed: [],
      model: config.model,
      needsApiKey: true,
    }
  }

  const user = input.user
  const role = user?.role || 'GUEST'

  // Load or create conversation for logged-in users
  let conversationId: string | null = null
  const historyContents: Content[] = []

  if (user) {
    if (input.conversationId) {
      const existing = await db.aiConversation.findFirst({
        where: { id: input.conversationId, userId: user.id },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            take: 24,
          },
        },
      })
      if (existing) {
        conversationId = existing.id
        for (const msg of existing.messages) {
          historyContents.push({
            role: msg.sender === 'USER' ? 'user' : 'model',
            parts: [{ text: msg.content }],
          })
        }
      }
    }

    if (!conversationId) {
      const title = input.message.trim().slice(0, 48) || 'Doctors Care AI Chat'
      const created = await db.aiConversation.create({
        data: {
          userId: user.id,
          userRole: role,
          title,
        },
      })
      conversationId = created.id
    }

    await db.aiMessage.create({
      data: {
        conversationId,
        sender: 'USER',
        content: input.attachment ? `${input.message}\n[Attached: ${input.attachment.fileName}]` : input.message,
      },
    })
  }

  const userParts: Part[] = [{ text: input.message }]
  if (input.attachment?.base64Data && input.attachment?.mimeType) {
    userParts.push({
      inlineData: {
        mimeType: input.attachment.mimeType,
        data: input.attachment.base64Data,
      },
    })
  }

  const contents: Content[] = [
    ...historyContents,
    { role: 'user', parts: userParts },
  ]

  const ai = new GoogleGenAI({ apiKey: config.apiKey })
  const functionDeclarations = getToolDeclarationsForRole(role)
  const systemInstruction = buildSystemPrompt(user, input.currentView || 'landing', config.customPromptNote)

  const uiActions: UiAction[] = []
  const toolsUsed: string[] = []
  const execCtx = {
    user,
    uiActions,
    extraInlineParts: [] as Array<{ inlineData: { mimeType: string; data: string }; label?: string }>,
  }

  let finalText = ''
  let usedModel = config.model
  const maxTurns = 6

  for (let turn = 0; turn < maxTurns; turn++) {
    const { response, usedModel: turnModel } = await generateContentWithFallback(ai, {
      model: usedModel,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations }],
        temperature: 0.25,
      },
    })
    usedModel = turnModel

    const functionCalls = response.functionCalls
    if (!functionCalls || functionCalls.length === 0) {
      finalText = response.text || 'Sorry, I could not generate a response.'
      break
    }

    // Preserve model content (including thought signatures for Gemini 2.5+)
    const modelContent = response.candidates?.[0]?.content
    if (modelContent) {
      contents.push(modelContent)
    }

    const responseParts: Part[] = []
    for (const fc of functionCalls) {
      const fnName = fc.name || 'unknown'
      toolsUsed.push(fnName)
      const result = await executeAiTool(fnName, (fc.args as Record<string, any>) || {}, execCtx)
      responseParts.push({
        functionResponse: {
          name: fnName,
          response: { result },
        },
      })
    }

    // Attach any loaded medical document inlineData parts for Gemini multimodal inspection
    while (execCtx.extraInlineParts.length > 0) {
      const docPart = execCtx.extraInlineParts.shift()!
      if (docPart.label) {
        responseParts.push({ text: `Loaded medical document "${docPart.label}" for visual/text analysis:` })
      }
      responseParts.push({ inlineData: docPart.inlineData })
    }

    contents.push({ role: 'user', parts: responseParts })
  }

  if (!finalText) {
    finalText = 'অপারেশনটি সম্পন্ন হয়েছে।'
  }

  if (conversationId) {
    await db.aiMessage.create({
      data: {
        conversationId,
        sender: 'ASSISTANT',
        content: finalText,
        toolCalls: toolsUsed.length > 0 ? JSON.stringify(toolsUsed) : null,
        uiActions: uiActions.length > 0 ? JSON.stringify(uiActions) : null,
      },
    })
    await db.aiConversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    })
  }

  return {
    conversationId,
    reply: finalText,
    uiActions,
    toolsUsed,
    model: usedModel,
  }
}
