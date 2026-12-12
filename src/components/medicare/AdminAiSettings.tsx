'use client'
import { useEffect, useState } from 'react'
import { useApp } from './AppContext'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sparkles, KeyRound, CheckCircle2, AlertCircle, Eye, EyeOff, ShieldCheck, Activity, Trash2, Zap } from 'lucide-react'

interface AuditLogEntry {
  id: string
  userRole: string
  action: string
  targetId?: string | null
  details?: string | null
  status: string
  createdAt: string
  user?: { name: string; email: string } | null
}

export function AdminAiSettings() {
  const { api, showToast } = useApp()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const [configured, setConfigured] = useState(false)
  const [maskedKey, setMaskedKey] = useState<string | null>(null)
  const [source, setSource] = useState<'database' | 'env' | 'none'>('none')
  const [model, setModel] = useState('gemini-3.5-flash-lite')
  const [enabled, setEnabled] = useState(true)
  const [customPromptNote, setCustomPromptNote] = useState('')
  const [availableModels, setAvailableModels] = useState<Array<{ id: string; label: string }>>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([])

  const [newApiKey, setNewApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null)

  const loadSettings = async () => {
    try {
      const data = await api('/api/admin/ai-settings')
      setConfigured(data.configured)
      setMaskedKey(data.maskedKey)
      setSource(data.source)
      setModel(data.model)
      setEnabled(data.enabled)
      setCustomPromptNote(data.customPromptNote || '')
      setAvailableModels(data.availableModels || [])
      setAuditLogs(data.auditLogs || [])
    } catch (e: any) {
      showToast(e.message || 'Failed to load AI settings', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    api('/api/admin/ai-settings')
      .then((data) => {
        if (!active) return
        setConfigured(data.configured)
        setMaskedKey(data.maskedKey)
        setSource(data.source)
        setModel(data.model)
        setEnabled(data.enabled)
        setCustomPromptNote(data.customPromptNote || '')
        setAvailableModels(data.availableModels || [])
        setAuditLogs(data.auditLogs || [])
      })
      .catch((e: any) => {
        if (active) showToast(e.message || 'Failed to load AI settings', 'error')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setTestResult(null)
    try {
      await api('/api/admin/ai-settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...(newApiKey.trim() ? { apiKey: newApiKey.trim() } : {}),
          model,
          enabled,
          customPromptNote,
        }),
      })
      setNewApiKey('')
      showToast('Gemini AI settings saved securely!', 'success')
      await loadSettings()
    } catch (e: any) {
      showToast(e.message || 'Failed to save settings', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleClearDbKey = async () => {
    setSaving(true)
    try {
      await api('/api/admin/ai-settings', {
        method: 'PUT',
        body: JSON.stringify({ clearApiKey: true }),
      })
      showToast('Database API key removed', 'info')
      await loadSettings()
    } catch (e: any) {
      showToast(e.message || 'Failed to clear API key', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api('/api/admin/ai-settings', {
        method: 'POST',
        body: JSON.stringify({
          ...(newApiKey.trim() ? { apiKey: newApiKey.trim() } : {}),
          model,
        }),
      })
      setTestResult({ ok: true, text: res.reply || 'Gemini API connected successfully!' })
      showToast('Gemini API connection verified!', 'success')
    } catch (e: any) {
      setTestResult({ ok: false, text: e.message || 'Connection test failed' })
      showToast(e.message || 'Connection failed', 'error')
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 animate-fadeIn space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-violet-600" /> Gemini AI OS Settings
          </h1>
          <p className="text-slate-500 mt-1">Configure your Gemini API Key, active model, clinic prompt rules, and audit logs</p>
        </div>
        <div className="flex items-center gap-2">
          {configured ? (
            <Badge className="bg-emerald-100 text-emerald-700 px-3 py-1">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              Active ({source === 'database' ? 'Encrypted DB' : '.env'})
            </Badge>
          ) : (
            <Badge className="bg-amber-100 text-amber-700 px-3 py-1">
              <AlertCircle className="w-3.5 h-3.5 mr-1.5" /> API Key Not Set
            </Badge>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="border-0 shadow-sm lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-blue-600" /> Gemini API Configuration
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {loading ? (
              <p className="text-sm text-slate-500">Loading settings...</p>
            ) : (
              <>
                <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-100">
                  <div>
                    <p className="font-semibold text-slate-800">Enable Doctors Care AI OS</p>
                    <p className="text-xs text-slate-500">Allow Patients, Doctors, and Admins to use the built-in AI assistant</p>
                  </div>
                  <Switch checked={enabled} onCheckedChange={setEnabled} />
                </div>

                <div>
                  <Label className="text-slate-700 font-medium">Gemini API Key</Label>
                  {maskedKey && (
                    <div className="flex items-center justify-between mt-1.5 mb-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      <span>
                        Current Key ({source}): <code className="font-mono font-bold">{maskedKey}</code>
                      </span>
                      {source === 'database' && (
                        <Button size="sm" variant="ghost" className="h-7 text-red-600 hover:bg-red-50" onClick={handleClearDbKey} disabled={saving}>
                          <Trash2 className="w-3.5 h-3.5 mr-1" /> Remove DB Key
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="relative mt-1">
                    <Input
                      type={showKey ? 'text' : 'password'}
                      value={newApiKey}
                      onChange={(e) => setNewApiKey(e.target.value)}
                      placeholder={maskedKey ? 'Enter a new Gemini API Key to replace...' : 'AIzaSy... (from Google AI Studio)'}
                      className="pr-10 border-blue-200 focus:border-blue-400 font-mono text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey(!showKey)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 mt-1.5 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    Encrypted with AES-256-GCM before storing in PostgreSQL. You can also set <code className="bg-slate-100 px-1 rounded">GEMINI_API_KEY</code> in <code className="bg-slate-100 px-1 rounded">.env</code>.
                  </p>
                </div>

                <div>
                  <Label className="text-slate-700 font-medium">Active Gemini Model</Label>
                  <Select value={model} onValueChange={setModel}>
                    <SelectTrigger className="mt-1.5 border-blue-200">
                      <SelectValue placeholder="Select Gemini model" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableModels.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-slate-700 font-medium">Clinic Custom Instructions (Optional)</Label>
                  <Textarea
                    value={customPromptNote}
                    onChange={(e) => setCustomPromptNote(e.target.value)}
                    placeholder="e.g. Clinic address is Dhanmondi 27, Dhaka. Opening hours 9 AM - 9 PM. Emergency contact: 999."
                    className="mt-1.5 border-blue-200 min-h-[90px]"
                  />
                </div>

                {testResult && (
                  <div
                    className={`p-3 rounded-lg text-sm border ${
                      testResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {testResult.ok ? '✅ ' : '❌ '}
                    {testResult.text}
                  </div>
                )}

                <div className="flex flex-wrap gap-3 pt-2">
                  <Button onClick={handleSave} disabled={saving} className="gradient-medical text-white border-0 font-semibold">
                    {saving ? 'Saving...' : 'Save Configuration'}
                  </Button>
                  <Button variant="outline" onClick={handleTest} disabled={testing} className="border-violet-200 text-violet-700 hover:bg-violet-50">
                    <Zap className="w-4 h-4 mr-1.5" />
                    {testing ? 'Testing...' : 'Test Gemini Connection'}
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" /> OS Capabilities
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-100">
              <p className="font-semibold text-blue-800">Patients / Customers</p>
              <p className="text-xs mt-1">Symptom-to-doctor matching, live slot lookup, 1-step chat booking, cancellation, prescription explanation, and PDF/image report reading.</p>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-100">
              <p className="font-semibold text-emerald-800">Doctors</p>
              <p className="text-xs mt-1">Daily schedule lookup, patient pre-consultation clinical brief, lab document visual reading, appointment confirm/complete, and AI Rx drafting.</p>
            </div>
            <div className="p-3 rounded-lg bg-violet-50/70 border border-violet-100">
              <p className="font-semibold text-violet-800">Admins</p>
              <p className="text-xs mt-1">Live clinic revenue & status analytics, natural-language doctor & department creation, schedule updates, and full appointment management.</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* AI Audit Log */}
      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Activity className="w-5 h-5 text-sky-600" /> AI Action Audit Trail
          </CardTitle>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-slate-400 italic py-4 text-center">No AI mutation actions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="text-left p-2.5 font-semibold text-slate-600">Time</th>
                    <th className="text-left p-2.5 font-semibold text-slate-600">User</th>
                    <th className="text-left p-2.5 font-semibold text-slate-600">Role</th>
                    <th className="text-left p-2.5 font-semibold text-slate-600">Action</th>
                    <th className="text-left p-2.5 font-semibold text-slate-600">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="border-b border-slate-50">
                      <td className="p-2.5 text-xs text-slate-500">{new Date(log.createdAt).toLocaleString()}</td>
                      <td className="p-2.5 text-slate-700">{log.user?.name || 'Guest'}</td>
                      <td className="p-2.5">
                        <Badge variant="outline" className="text-xs">
                          {log.userRole}
                        </Badge>
                      </td>
                      <td className="p-2.5 font-mono text-xs text-slate-700">{log.action}</td>
                      <td className="p-2.5">
                        <Badge
                          className={
                            log.status === 'SUCCESS'
                              ? 'bg-emerald-100 text-emerald-700'
                              : log.status === 'DENIED'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-amber-100 text-amber-700'
                          }
                        >
                          {log.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
