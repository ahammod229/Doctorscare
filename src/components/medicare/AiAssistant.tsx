'use client'
import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { useApp } from './AppContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Sparkles,
  Send,
  X,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  History,
  Trash2,
  Calendar,
  Clock,
  Stethoscope,
  ArrowRight,
  KeyRound,
  Loader2,
} from 'lucide-react'

interface UiAction {
  type: 'navigate' | 'refresh' | 'doctors' | 'slots' | 'appointments' | 'analytics' | 'select_doctor' | 'select_appointment'
  payload: any
}

interface ChatMsg {
  id: string
  sender: 'USER' | 'ASSISTANT'
  content: string
  uiActions?: UiAction[]
  toolsUsed?: string[]
  attachmentName?: string
  needsApiKey?: boolean
}

interface ConversationSummary {
  id: string
  title: string
  updatedAt: string
  _count?: { messages: number }
}

const ROLE_PROMPTS: Record<string, Array<{ label: string; prompt: string }>> = {
  GUEST: [
    { label: 'আমাদের ডিপার্টমেন্টগুলো কী কী?', prompt: 'Doctors Care-এ কোন কোন ডিপার্টমেন্ট আছে এবং কতজন ডাক্তার আছেন?' },
    { label: 'Cardiology doctors & fees', prompt: 'Show me Cardiology doctors with their qualifications and fees.' },
    { label: 'চর্মরোগের ডাক্তার দেখান', prompt: 'আমার স্কিনের সমস্যার জন্য কোন ডাক্তার দেখানো ভালো হবে?' },
  ],
  PATIENT: [
    { label: 'লক্ষণ বলে ডাক্তার খুঁজুন', prompt: 'আমার কয়েক দিন ধরে বুক ধড়ফড় ও হালকা শ্বাসকষ্ট হচ্ছে, কোন ডিপার্টমেন্টের কোন ডাক্তার দেখাব?' },
    { label: 'আমার অ্যাপয়েন্টমেন্টগুলো', prompt: 'আমার সব অ্যাপয়েন্টমেন্টের স্ট্যাটাস দেখাও।' },
    { label: 'আমার প্রেসক্রিপশন বুঝিয়ে দাও', prompt: 'আমার শেষ প্রেসক্রিপশনটা সহজ বাংলায় বুঝিয়ে দাও।' },
    { label: 'আমার মেডিকেল রিপোর্ট দেখো', prompt: 'আমার আপলোড করা মেডিকেল ডকুমেন্টগুলোর তালিকা দেখাও।' },
  ],
  DOCTOR: [
    { label: 'আজকের শিডিউল', prompt: 'আজকে আমার কী কী অ্যাপয়েন্টমেন্ট আছে দেখাও।' },
    { label: 'পেন্ডিং অ্যাপয়েন্টমেন্ট', prompt: 'আমার সব PENDING অ্যাপয়েন্টমেন্টগুলো দেখাও।' },
    { label: 'রোগীর ক্লিনিক্যাল ব্রিফ', prompt: 'আমার আজকের প্রথম রোগীর হিস্ট্রি ও মেডিকেল রিপোর্ট সামারি করে দাও।' },
  ],
  ADMIN: [
    { label: 'আজকের ক্লিনিক রিপোর্ট ও আয়', prompt: 'আজকের ও মোট ক্লিনিক স্ট্যাটিস্টিকস এবং মোট রেভিনিউ (৳) দেখাও।' },
    { label: 'পেন্ডিং অ্যাপয়েন্টমেন্ট', prompt: 'সব PENDING অ্যাপয়েন্টমেন্টগুলো তালিকা আকারে দেখাও।' },
    { label: 'নতুন ডিপার্টমেন্ট যোগ করুন', prompt: 'Dental Care নামে একটি নতুন ডিপার্টমেন্ট যোগ করতে চাই, কী কী তথ্য লাগবে?' },
  ],
}

export function AiAssistant() {
  const {
    user,
    view,
    setView,
    aiOpen,
    setAiOpen,
    aiPendingPrompt,
    consumeAiPendingPrompt,
    selectDoctor,
    loadAppointments,
    loadDoctors,
    loadDepartments,
    loadStats,
    showToast,
  } = useApp()

  const role = user?.role || 'GUEST'
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceLang, setVoiceLang] = useState<'bn-BD' | 'en-US'>('bn-BD')
  const [attachment, setAttachment] = useState<{ fileName: string; mimeType: string; base64Data: string } | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const recognitionRef = useRef<any>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, sending, aiOpen])

  // Reset conversation state when user logs in/out
  useEffect(() => {
    setMessages([])
    setConversationId(null)
    setShowHistory(false)
    if (user) {
      fetchConversations()
    } else {
      setConversations([])
    }
  }, [user?.id])

  const fetchConversations = async () => {
    try {
      const res = await fetch('/api/ai/conversations', { credentials: 'include' })
      if (res.ok) {
        const data = await res.json()
        setConversations(data.conversations || [])
      }
    } catch {}
  }

  const loadConversation = async (id: string) => {
    try {
      const res = await fetch(`/api/ai/conversations?conversationId=${id}`, { credentials: 'include' })
      if (!res.ok) return
      const data = await res.json()
      const conv = data.conversation
      if (conv) {
        setConversationId(conv.id)
        setMessages(
          (conv.messages || []).map((m: any) => ({
            id: m.id,
            sender: m.sender === 'USER' ? 'USER' : 'ASSISTANT',
            content: m.content,
            uiActions: m.uiActions ? JSON.parse(m.uiActions) : undefined,
            toolsUsed: m.toolCalls ? JSON.parse(m.toolCalls) : undefined,
          }))
        )
        setShowHistory(false)
      }
    } catch {}
  }

  const deleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await fetch(`/api/ai/conversations?id=${id}`, { method: 'DELETE', credentials: 'include' })
      if (conversationId === id) {
        setConversationId(null)
        setMessages([])
      }
      fetchConversations()
    } catch {}
  }

  const applyUiActions = async (actions: UiAction[]) => {
    for (const act of actions) {
      if (act.type === 'select_doctor' && act.payload) {
        selectDoctor(act.payload)
      }
      if (act.type === 'navigate' && act.payload?.view) {
        if (act.payload.view === 'browse-doctors') {
          await loadDoctors()
        }
        setView(act.payload.view)
      }
      if (act.type === 'refresh' && Array.isArray(act.payload?.targets)) {
        const targets: string[] = act.payload.targets
        if (targets.includes('appointments')) {
          if (user?.role === 'PATIENT') await loadAppointments(user.id)
          else if (user?.role === 'DOCTOR' && user.doctor?.id) await loadAppointments(undefined, user.doctor.id)
          else if (user?.role === 'ADMIN') await loadAppointments()
        }
        if (targets.includes('doctors')) await loadDoctors()
        if (targets.includes('departments')) await loadDepartments()
        if (targets.includes('stats') && user?.role === 'ADMIN') await loadStats()
      }
    }
  }

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim()
    if (!text || sending) return

    const currentAttachment = attachment
    if (!textOverride) setInput('')
    setAttachment(null)

    const tempUserMsg: ChatMsg = {
      id: 'u-' + Date.now(),
      sender: 'USER',
      content: text,
      attachmentName: currentAttachment?.fileName,
    }
    setMessages((prev) => [...prev, tempUserMsg])
    setSending(true)

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          conversationId,
          currentView: view,
          attachment: currentAttachment,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'AI request failed')

      if (data.conversationId) {
        setConversationId(data.conversationId)
        fetchConversations()
      }

      const aiMsg: ChatMsg = {
        id: 'a-' + Date.now(),
        sender: 'ASSISTANT',
        content: data.reply,
        uiActions: data.uiActions,
        toolsUsed: data.toolsUsed,
        needsApiKey: data.needsApiKey,
      }
      setMessages((prev) => [...prev, aiMsg])

      if (Array.isArray(data.uiActions) && data.uiActions.length > 0) {
        await applyUiActions(data.uiActions)
      }
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'err-' + Date.now(),
          sender: 'ASSISTANT',
          content: `⚠️ ${e.message || 'Could not reach Gemini AI.'}`,
        },
      ])
    } finally {
      setSending(false)
    }
  }

  // Handle contextual prompt triggers from other components
  useEffect(() => {
    if (aiOpen && aiPendingPrompt && !sending) {
      const prompt = aiPendingPrompt
      consumeAiPendingPrompt()
      sendMessage(prompt)
    }
  }, [aiOpen, aiPendingPrompt])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 3 * 1024 * 1024) {
      showToast('File size must be under 3MB', 'error')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result || '')
      const base64Data = dataUrl.split(',')[1] || ''
      setAttachment({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data,
      })
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const toggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRec) {
      showToast('Voice input is not supported in this browser', 'error')
      return
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop()
      setListening(false)
      return
    }

    const recognition = new SpeechRec()
    recognition.lang = voiceLang
    recognition.interimResults = false
    recognition.maxAlternatives = 1

    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || ''
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript))
      }
      setListening(false)
    }
    recognition.onerror = () => setListening(false)
    recognition.onend = () => setListening(false)

    recognitionRef.current = recognition
    recognition.start()
    setListening(true)
  }

  const quickPrompts = ROLE_PROMPTS[role] || ROLE_PROMPTS.GUEST
  const roleBadgeLabel =
    role === 'ADMIN' ? 'Admin OS' : role === 'DOCTOR' ? 'Doctor Co-Pilot' : role === 'PATIENT' ? 'Patient Care' : 'Guest Guide'

  return (
    <>
      {/* Floating Launcher Button */}
      {!aiOpen && (
        <button
          onClick={() => setAiOpen(true)}
          aria-label="Open Doctors Care Assistant"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-full gradient-medical text-white shadow-xl hover:shadow-2xl hover:scale-105 transition-all"
        >
          <Sparkles className="w-5 h-5" />
          <span className="font-semibold text-sm">Care Assistant</span>
        </button>
      )}

      {/* Embedded OS AI Drawer/Window */}
      {aiOpen && (
        <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] sm:w-[440px] h-[82vh] max-h-[700px] bg-white rounded-2xl shadow-2xl border border-blue-100 flex flex-col overflow-hidden animate-fadeIn">
          {/* Header */}
          <div className="gradient-hero text-white p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-cyan-300" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-sm">Doctors Care Assistant</h3>
                  <Badge className="bg-white/20 text-cyan-100 border-0 text-[10px] px-1.5 py-0">{roleBadgeLabel}</Badge>
                </div>
                <p className="text-[11px] text-blue-200">Smart Healthcare OS</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {user && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-8 w-8 text-white/80 hover:text-white hover:bg-white/10"
                  title="Chat History"
                  onClick={() => {
                    setShowHistory(!showHistory)
                    if (!showHistory) fetchConversations()
                  }}
                >
                  <History className="w-4 h-4" />
                </Button>
              )}
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-white/80 hover:text-white hover:bg-white/10"
                title="New Conversation"
                onClick={() => {
                  setConversationId(null)
                  setMessages([])
                  setShowHistory(false)
                }}
              >
                <Plus className="w-4 h-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-white/80 hover:text-white hover:bg-white/10"
                onClick={() => setAiOpen(false)}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* History Overlay */}
          {showHistory ? (
            <div className="flex-1 overflow-y-auto p-3 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Saved Conversations</p>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowHistory(false)}>
                  Back to Chat
                </Button>
              </div>
              {conversations.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">No saved conversations yet.</p>
              ) : (
                conversations.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => loadConversation(c.id)}
                    className={`p-3 rounded-xl border bg-white cursor-pointer hover:border-blue-300 transition flex items-center justify-between ${
                      conversationId === c.id ? 'border-blue-400 bg-blue-50/40' : 'border-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{c.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {new Date(c.updatedAt).toLocaleDateString()} • {c._count?.messages || 0} msgs
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-red-400 hover:text-red-600 hover:bg-red-50 flex-shrink-0"
                      onClick={(e) => deleteConversation(c.id, e)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))
              )}
            </div>
          ) : (
            <>
              {/* Messages Body */}
              <div ref={scrollRef} className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-gradient-to-b from-slate-50/80 to-white">
                {messages.length === 0 && (
                  <div className="space-y-4 py-2">
                    <div className="p-3.5 rounded-xl bg-gradient-to-br from-blue-50 to-emerald-50 border border-blue-100 text-sm text-slate-700">
                      <p className="font-semibold text-slate-800 mb-1">
                        আসসালামু আলাইকুম{user ? `, ${user.name}` : ''}! 👋
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        আমি <strong>Doctors Care AI OS</strong>। বাংলা বা ইংরেজিতে সরাসরি আমার সাথে কথা বলে ডাক্তার খোঁজা, স্লট দেখা, অ্যাপয়েন্টমেন্ট বুক করা, প্রেসক্রিপশন/রিপোর্ট বোঝা কিংবা ক্লিনিক পরিচালনা করতে পারেন।
                      </p>
                    </div>

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Quick Actions</p>
                      <div className="flex flex-wrap gap-1.5">
                        {quickPrompts.map((qp, idx) => (
                          <button
                            key={idx}
                            onClick={() => sendMessage(qp.prompt)}
                            className="text-left text-xs px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-blue-700 hover:bg-blue-50 hover:border-blue-300 transition shadow-xs"
                          >
                            {qp.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {messages.map((msg) => {
                  const doctorAction = msg.uiActions?.find((a) => a.type === 'doctors')
                  const slotAction = msg.uiActions?.find((a) => a.type === 'slots')

                  return (
                    <div key={msg.id} className={`flex flex-col ${msg.sender === 'USER' ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${
                          msg.sender === 'USER'
                            ? 'bg-gradient-to-r from-blue-600 to-sky-600 text-white rounded-br-sm'
                            : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                        }`}
                      >
                        {msg.attachmentName && (
                          <div className="text-[11px] bg-white/15 px-2 py-0.5 rounded mb-1.5 inline-flex items-center gap-1">
                            <Paperclip className="w-3 h-3" /> {msg.attachmentName}
                          </div>
                        )}
                        {msg.sender === 'USER' ? (
                          <p className="whitespace-pre-wrap">{msg.content}</p>
                        ) : (
                          <div className="prose prose-sm prose-slate max-w-none [&>p]:my-1 [&>ul]:my-1 [&>ol]:my-1 [&>li]:my-0.5">
                            <ReactMarkdown>{msg.content}</ReactMarkdown>
                          </div>
                        )}

                        {msg.needsApiKey && user?.role === 'ADMIN' && (
                          <Button
                            size="sm"
                            className="mt-2 h-7 text-xs bg-violet-600 hover:bg-violet-700 text-white"
                            onClick={() => {
                              setView('admin-ai-settings')
                              setAiOpen(false)
                            }}
                          >
                            <KeyRound className="w-3 h-3 mr-1" /> Open AI Settings
                          </Button>
                        )}
                      </div>

                      {/* Interactive Doctor Cards */}
                      {doctorAction && Array.isArray(doctorAction.payload) && doctorAction.payload.length > 0 && (
                        <div className="w-full mt-2 space-y-1.5">
                          {doctorAction.payload.slice(0, 4).map((d: any) => (
                            <div
                              key={d.doctorId}
                              className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800 flex items-center gap-1 truncate">
                                  <Stethoscope className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
                                  {d.name}
                                </p>
                                <p className="text-slate-600 truncate">
                                  {d.specialty} • ৳{d.feeBdt} • {d.availableDays}
                                </p>
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px] bg-white border-blue-300 text-blue-700 flex-shrink-0"
                                onClick={() => sendMessage(`${d.name} (doctorId: ${d.doctorId})-এর পরের available slot গুলো দেখাও`)}
                              >
                                Slots <ArrowRight className="w-3 h-3 ml-1" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Interactive Time Slot Pills */}
                      {slotAction && Array.isArray(slotAction.payload?.slots) && slotAction.payload.slots.length > 0 && (
                        <div className="w-full mt-2 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                          <p className="text-[11px] font-semibold text-emerald-800 mb-1.5 flex items-center gap-1">
                            <Calendar className="w-3 h-3" /> {slotAction.payload.doctorName} — {slotAction.payload.date}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {slotAction.payload.slots.map((slot: string) => (
                              <button
                                key={slot}
                                onClick={() =>
                                  sendMessage(
                                    `${slotAction.payload.doctorName} (doctorId: ${slotAction.payload.doctorId})-এর সাথে ${slotAction.payload.date} তারিখে ${slot} স্লটটি বুক করতে চাই।`
                                  )
                                }
                                className="px-2 py-1 rounded-md bg-white border border-emerald-300 text-emerald-700 text-xs font-medium hover:bg-emerald-600 hover:text-white transition inline-flex items-center gap-1"
                              >
                                <Clock className="w-3 h-3" /> {slot}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}

                {sending && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2 w-fit">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    <span>Gemini OS চিন্তা করছে...</span>
                  </div>
                )}
              </div>

              {/* Composer */}
              <div className="p-3 border-t border-slate-100 bg-white space-y-2">
                {attachment && (
                  <div className="flex items-center justify-between bg-blue-50 text-blue-800 px-2.5 py-1 rounded-lg text-xs">
                    <span className="truncate flex items-center gap-1">
                      <Paperclip className="w-3 h-3" /> {attachment.fileName}
                    </span>
                    <button onClick={() => setAttachment(null)} className="text-slate-500 hover:text-red-500 ml-2">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    sendMessage()
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-9 w-9 text-slate-500 hover:text-blue-600 flex-shrink-0"
                    title="Attach Lab Report or Image"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip className="w-4 h-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className={`h-9 w-9 flex-shrink-0 ${
                      listening ? 'text-red-600 bg-red-50 animate-pulse' : 'text-slate-500 hover:text-blue-600'
                    }`}
                    title={`Voice Input (${voiceLang})`}
                    onClick={toggleVoice}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setVoiceLang((l) => (l === 'bn-BD' ? 'en-US' : 'bn-BD'))}
                    className="text-[10px] font-bold px-1.5 py-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200 flex-shrink-0"
                    title="Toggle Voice Language (Bangla / English)"
                  >
                    {voiceLang === 'bn-BD' ? 'BN' : 'EN'}
                  </button>
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask Doctors Care AI..."
                    disabled={sending}
                    className="flex-1 h-9 text-sm border-blue-200 focus:border-blue-400"
                  />
                  <Button
                    type="submit"
                    size="icon"
                    disabled={sending || !input.trim()}
                    className="h-9 w-9 gradient-medical text-white border-0 flex-shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </Button>
                </form>
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}
