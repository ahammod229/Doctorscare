'use client'
import { useEffect, useState } from 'react'
import { useApp } from './AppContext'
import { escapeHtml } from '@/lib/auth-client'
import { ClinicalReportCard } from './ClinicalReportCard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  User,
  Mail,
  Phone,
  Lock,
  Save,
  Shield,
  Calendar,
  CheckCircle2,
  ZoomIn,
  ZoomOut,
  Printer,
  Sparkles,
  Upload,
  ClipboardPaste,
  Activity,
  Plus,
  Loader2,
  FileText,
} from 'lucide-react'

export function PatientProfile() {
  const { user, setUser, showToast, appointments } = useApp()
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })
  const [saving, setSaving] = useState(false)
  const [changePassword, setChangePassword] = useState(false)

  const totalAppointments = appointments.length
  const completedAppointments = appointments.filter((a) => a.status === 'COMPLETED').length

  const handleSave = async () => {
    if (!user) return

    if (changePassword) {
      if (!form.currentPassword) {
        showToast('Please enter your current password', 'error')
        return
      }
      if (form.newPassword.length < 6) {
        showToast('New password must be at least 6 characters', 'error')
        return
      }
      if (form.newPassword !== form.confirmPassword) {
        showToast('New passwords do not match', 'error')
        return
      }
    }

    setSaving(true)
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email,
          phone: form.phone,
          ...(changePassword && {
            currentPassword: form.currentPassword,
            newPassword: form.newPassword,
          }),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Update failed')

      setUser({ ...user, name: data.name, email: data.email, phone: data.phone })
      showToast('Profile updated successfully!', 'success')
      setChangePassword(false)
      setForm((f) => ({ ...f, currentPassword: '', newPassword: '', confirmPassword: '' }))
    } catch (e: any) {
      showToast(e.message || 'Failed to update profile', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 animate-fadeIn">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">My Profile & Health Hub</h1>
        <p className="text-slate-500 mt-1">Manage your account, paste or upload reports for AI analysis, and track vitals</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Profile Card */}
        <Card className="border-0 shadow-sm lg:col-span-1">
          <CardContent className="p-6 text-center">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-500 to-emerald-500 flex items-center justify-center text-white text-2xl font-bold mx-auto mb-4">
              {user?.name?.split(' ').map((n) => n[0]).join('').slice(0, 2) || 'U'}
            </div>
            <h2 className="text-lg font-bold text-slate-800">{user?.name}</h2>
            <p className="text-sm text-slate-500 mt-1">{user?.email}</p>
            <div className="inline-flex items-center gap-1 mt-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-600 text-xs font-medium">
              <Shield className="w-3 h-3" /> Patient
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Appointments
                </span>
                <span className="font-semibold text-slate-700">{totalAppointments}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-slate-500 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                </span>
                <span className="font-semibold text-emerald-600">{completedAppointments}</span>
              </div>
              {user?.phone && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" /> Phone
                  </span>
                  <span className="font-semibold text-slate-700">{user.phone}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Edit Form */}
        <Card className="border-0 shadow-sm lg:col-span-2">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <User className="w-5 h-5 text-blue-600" /> Edit Profile
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label className="text-slate-700 font-medium flex items-center gap-1">
                <User className="w-3.5 h-3.5" /> Full Name
              </Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1 border-blue-200 focus:border-blue-400"
                placeholder="Your full name"
              />
            </div>

            <div>
              <Label className="text-slate-700 font-medium flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" /> Email Address
              </Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="mt-1 border-blue-200 focus:border-blue-400"
                placeholder="your@email.com"
              />
            </div>

            <div>
              <Label className="text-slate-700 font-medium flex items-center gap-1">
                <Phone className="w-3.5 h-3.5" /> Phone Number
              </Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className="mt-1 border-blue-200 focus:border-blue-400"
                placeholder="+880 1XXXXXXXXX"
              />
            </div>

            <div className="pt-2 border-t border-slate-100">
              <Button
                variant="outline"
                size="sm"
                className={`text-sm ${changePassword ? 'text-red-500 border-red-200' : 'text-blue-600 border-blue-200'}`}
                onClick={() => {
                  setChangePassword(!changePassword)
                  setForm((f) => ({ ...f, currentPassword: '', newPassword: '', confirmPassword: '' }))
                }}
              >
                <Lock className="w-3.5 h-3.5 mr-1" />
                {changePassword ? 'Cancel Password Change' : 'Change Password'}
              </Button>
            </div>

            {changePassword && (
              <div className="space-y-3 p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <Label className="text-slate-700 font-medium">Current Password</Label>
                  <Input
                    type="password"
                    value={form.currentPassword}
                    onChange={(e) => setForm((f) => ({ ...f, currentPassword: e.target.value }))}
                    className="mt-1 border-blue-200"
                    placeholder="Enter current password"
                  />
                </div>
                <div>
                  <Label className="text-slate-700 font-medium">New Password</Label>
                  <Input
                    type="password"
                    value={form.newPassword}
                    onChange={(e) => setForm((f) => ({ ...f, newPassword: e.target.value }))}
                    className="mt-1 border-blue-200"
                    placeholder="Minimum 6 characters"
                  />
                </div>
                <div>
                  <Label className="text-slate-700 font-medium">Confirm New Password</Label>
                  <Input
                    type="password"
                    value={form.confirmPassword}
                    onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                    className="mt-1 border-blue-200"
                    placeholder="Re-enter new password"
                  />
                </div>
              </div>
            )}

            <Button className="w-full gradient-medical text-white border-0" onClick={handleSave} disabled={saving}>
              <Save className="w-4 h-4 mr-2" />
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </CardContent>
        </Card>

        {/* Medical Records & AI Analysis Card */}
        <Card className="border-0 shadow-sm lg:col-span-3 mt-2">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-600" /> Medical Records & Gemini AI Report Analyzer
            </CardTitle>
            <p className="text-sm text-slate-500">
              ফাইল আপলোড করুন অথবা সরাসরি রিপোর্টের টেক্সট / স্ক্রিনশট (Ctrl+V) পেস্ট করুন — Gemini AI সাথে সাথে বিশ্লেষণ করে ডাক্তারের জন্য রিপোর্ট তৈরি করে দেবে।
            </p>
          </CardHeader>
          <CardContent>
            <PatientDocuments patientId={user?.id} />
          </CardContent>
        </Card>

        {/* Health Biomarkers & Vitals Card */}
        <Card className="border-0 shadow-sm lg:col-span-3">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg flex items-center gap-2">
              <Activity className="w-5 h-5 text-sky-600" /> Health Biomarkers & Vitals Timeline
            </CardTitle>
            <p className="text-sm text-slate-500">
              বিশ্লেষিত রিপোর্ট থেকে প্রাপ্ত ল্যাব ভ্যালু এবং আপনার ম্যানুয়াল ভাইটালস (BP, Sugar, Weight) এখানে ট্র্যাক হয়।
            </p>
          </CardHeader>
          <CardContent>
            <HealthMetricsPanel patientId={user?.id} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function PatientDocuments({ patientId }: { patientId?: string }) {
  const { showToast, api, openAiWithPrompt } = useApp()
  const [documents, setDocuments] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [mode, setMode] = useState<'paste' | 'upload'>('paste')
  const [title, setTitle] = useState('')
  const [pastedText, setPastedText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [pastedImageUrl, setPastedImageUrl] = useState<string | null>(null)
  const [autoAnalyze, setAutoAnalyze] = useState(true)
  const [viewDocument, setViewDocument] = useState<any | null>(null)
  const [reportDocument, setReportDocument] = useState<any | null>(null)
  const [zoom, setZoom] = useState(1)

  const fetchDocuments = async () => {
    if (!patientId) return
    try {
      const data = await api(`/api/patient/documents?patientId=${patientId}`)
      setDocuments(data)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!patientId) return
    let active = true
    api(`/api/patient/documents?patientId=${patientId}`)
      .then((data) => {
        if (active) setDocuments(data)
      })
      .catch((e) => console.error(e))
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [patientId])

  const handleClipboardPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault()
        const blob = item.getAsFile()
        if (!blob) return
        if (blob.size > 3 * 1024 * 1024) {
          showToast('Pasted image must be under 3MB', 'error')
          return
        }
        const reader = new FileReader()
        reader.onload = () => {
          setPastedImageUrl(String(reader.result || ''))
          if (!title) setTitle(`Pasted Report ${new Date().toLocaleDateString()}`)
          showToast('Image captured from clipboard!', 'info')
        }
        reader.readAsDataURL(blob)
        return
      }
    }
  }

  const submitDocument = async () => {
    const docTitle = title.trim() || `Medical Report (${new Date().toLocaleDateString()})`

    if (mode === 'upload') {
      if (!file) {
        showToast('Please select a PDF or image file', 'error')
        return
      }
      if (file.size > 3 * 1024 * 1024) {
        showToast('File size must be less than 3MB', 'error')
        return
      }
      setUploading(true)
      const reader = new FileReader()
      reader.onload = async () => {
        try {
          const res = await api('/api/patient/documents', {
            method: 'POST',
            body: JSON.stringify({
              patientId,
              fileName: docTitle,
              fileType: file.type,
              fileUrl: reader.result as string,
              sourceMode: 'UPLOAD',
              autoAnalyze,
            }),
          })
          handlePostSave(res)
          setTitle('')
          setFile(null)
        } catch (e: any) {
          showToast(e.message || 'Upload failed', 'error')
        } finally {
          setUploading(false)
        }
      }
      reader.readAsDataURL(file)
      return
    }

    // Paste mode (text or pasted image)
    if (!pastedText.trim() && !pastedImageUrl) {
      showToast('Please paste report text or an image (Ctrl+V)', 'error')
      return
    }

    setUploading(true)
    try {
      const res = await api('/api/patient/documents', {
        method: 'POST',
        body: JSON.stringify({
          patientId,
          fileName: docTitle,
          fileType: pastedImageUrl ? 'image/png' : 'text/plain',
          fileUrl: pastedImageUrl || '',
          rawText: pastedText.trim() || null,
          sourceMode: pastedImageUrl ? 'PASTE_IMAGE' : 'PASTE_TEXT',
          autoAnalyze,
        }),
      })
      handlePostSave(res)
      setTitle('')
      setPastedText('')
      setPastedImageUrl(null)
    } catch (e: any) {
      showToast(e.message || 'Failed to save report', 'error')
    } finally {
      setUploading(false)
    }
  }

  const handlePostSave = (res: any) => {
    if (res.document?.analysis) {
      showToast('Document saved & analyzed! Report is ready for your doctor.', 'success')
      setReportDocument(res.document)
    } else if (res.analysisError) {
      showToast('Document saved! (AI analysis skipped: ' + res.analysisError + ')', 'info')
    } else {
      showToast('Document saved successfully!', 'success')
    }
    fetchDocuments()
  }

  const handleReAnalyze = async (doc: any) => {
    setAnalyzingId(doc.id)
    try {
      const res = await api('/api/patient/documents/analyze', {
        method: 'POST',
        body: JSON.stringify({ documentId: doc.id }),
      })
      showToast('AI analysis completed!', 'success')
      await fetchDocuments()
      setReportDocument({ ...doc, analysis: res.analysis })
    } catch (e: any) {
      showToast(e.message || 'Analysis failed', 'error')
    } finally {
      setAnalyzingId(null)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this document?')) return
    try {
      await api(`/api/patient/documents?id=${id}`, { method: 'DELETE' })
      showToast('Document deleted', 'success')
      fetchDocuments()
    } catch (e: any) {
      showToast(e.message, 'error')
    }
  }

  const handlePrint = () => {
    if (!viewDocument) return
    const safeTitle = escapeHtml(viewDocument.title)
    const safeSrc = escapeHtml(viewDocument.fileData)
    const win = window.open('')
    if (win) {
      if (viewDocument.fileType?.startsWith('image/')) {
        win.document.write(
          `<html><head><title>${safeTitle}</title></head><body style="margin:0;display:flex;justify-content:center;align-items:flex-start;"><img src="${safeSrc}" style="max-width:100%;" onload="setTimeout(() => { window.print(); window.close(); }, 500)" /></body></html>`
        )
      } else {
        win.document.write(
          `<html><head><title>${safeTitle}</title></head><body style="margin:0;"><iframe src="${safeSrc}" style="width:100%;height:100vh;border:none;" onload="setTimeout(() => { window.print(); window.close(); }, 500)"></iframe></body></html>`
        )
      }
      win.document.close()
    }
  }

  return (
    <div className="space-y-6">
      {/* Mode Switcher */}
      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4" onPaste={handleClipboardPaste}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={mode === 'paste' ? 'default' : 'outline'}
              className={mode === 'paste' ? 'gradient-medical text-white border-0' : ''}
              onClick={() => setMode('paste')}
            >
              <ClipboardPaste className="w-4 h-4 mr-1.5" /> Paste Report / Image (Ctrl+V)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === 'upload' ? 'default' : 'outline'}
              className={mode === 'upload' ? 'gradient-medical text-white border-0' : ''}
              onClick={() => setMode('upload')}
            >
              <Upload className="w-4 h-4 mr-1.5" /> Upload PDF / Image
            </Button>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Switch checked={autoAnalyze} onCheckedChange={setAutoAnalyze} />
            <span className="font-medium">Auto-Analyze with Gemini AI</span>
          </div>
        </div>

        <div>
          <Label className="text-slate-700 font-medium">Document / Report Title</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. CBC Blood Report / Lipid Profile / Prescription"
            className="mt-1 bg-white border-blue-200"
          />
        </div>

        {mode === 'paste' ? (
          <div className="space-y-3">
            <div>
              <Label className="text-slate-700 font-medium">
                Paste Report Text OR Paste Screenshot/Image directly here (Ctrl+V / Cmd+V)
              </Label>
              <Textarea
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={
                  'Paste lab report values, doctor notes, or press Ctrl+V / Cmd+V to paste a screenshot...\nExample:\nHemoglobin: 10.4 g/dL (Ref: 12-16)\nFasting Blood Glucose: 162 mg/dL (Ref: 70-99)'
                }
                className="mt-1 bg-white border-blue-200 min-h-[120px]"
              />
            </div>
            {pastedImageUrl && (
              <div className="flex items-center justify-between p-2.5 bg-white rounded-lg border border-emerald-200">
                <div className="flex items-center gap-3">
                  <img src={pastedImageUrl} alt="Pasted preview" className="w-12 h-12 object-cover rounded border" />
                  <span className="text-xs font-medium text-emerald-700">Clipboard image attached & ready for AI analysis</span>
                </div>
                <Button size="sm" variant="ghost" className="text-xs text-red-500" onClick={() => setPastedImageUrl(null)}>
                  Remove
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div>
            <Label className="text-slate-700 font-medium">Select File (PDF, PNG, JPG — Max 3MB)</Label>
            <Input
              type="file"
              accept=".pdf,image/*"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="mt-1 bg-white"
            />
          </div>
        )}

        <Button onClick={submitDocument} disabled={uploading} className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white">
          {uploading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              {autoAnalyze ? 'Saving & Analyzing with Gemini...' : 'Uploading...'}
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-2" />
              {autoAnalyze ? 'Save & Generate AI Report for Doctor' : 'Save Document'}
            </>
          )}
        </Button>
      </div>

      {/* Uploaded & Analyzed Documents List */}
      <div>
        <h3 className="font-semibold text-slate-800 mb-3">Saved Records & AI Clinical Reports ({documents.length})</h3>
        {loading ? (
          <p className="text-slate-500 text-sm">Loading documents...</p>
        ) : documents.length === 0 ? (
          <p className="text-slate-500 text-sm italic bg-slate-50 p-4 rounded-lg border border-dashed border-slate-200">
            No medical records uploaded or pasted yet.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {documents.map((doc) => {
              const risk = doc.analysis?.riskLevel
              return (
                <div key={doc.id} className="p-4 border border-slate-200 rounded-xl bg-white hover:shadow-md transition flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <h4 className="font-semibold text-slate-800 text-sm line-clamp-1" title={doc.title}>
                        {doc.title}
                      </h4>
                      {doc.analysis ? (
                        <Badge
                          className={
                            risk === 'URGENT'
                              ? 'bg-red-100 text-red-700 text-[10px]'
                              : risk === 'ATTENTION'
                              ? 'bg-amber-100 text-amber-800 text-[10px]'
                              : 'bg-emerald-100 text-emerald-700 text-[10px]'
                          }
                        >
                          {risk}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-slate-500">
                          Not Analyzed
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mb-2">
                      {new Date(doc.createdAt).toLocaleDateString()} • {doc.sourceMode || 'UPLOAD'}
                    </p>
                    {doc.analysis?.patientSummary && (
                      <p className="text-xs text-slate-600 line-clamp-3 bg-slate-50 p-2 rounded-lg border border-slate-100">
                        {doc.analysis.patientSummary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {doc.analysis ? (
                      <Button
                        variant="default"
                        size="sm"
                        className="text-xs h-7 bg-violet-600 hover:bg-violet-700 text-white"
                        onClick={() => setReportDocument(doc)}
                      >
                        <FileText className="w-3 h-3 mr-1" /> AI Report
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={analyzingId === doc.id}
                        className="text-xs h-7 text-violet-600 border-violet-200 hover:bg-violet-50"
                        onClick={() => handleReAnalyze(doc)}
                      >
                        {analyzingId === doc.id ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Sparkles className="w-3 h-3 mr-1" />}
                        Analyze
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs h-7 text-blue-600 border-blue-200"
                      onClick={() => setViewDocument(doc)}
                    >
                      Source
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs h-7 text-emerald-700 border-emerald-200"
                      onClick={() =>
                        openAiWithPrompt(
                          `আমার "${doc.title}" (documentId: ${doc.id}) রিপোর্টটি সম্পর্কে বিস্তারিত বুঝিয়ে বলো এবং কোন ডাক্তার দেখালে ভালো হবে বলো।`
                        )
                      }
                    >
                      Ask AI
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs h-7 text-red-500 hover:bg-red-50 ml-auto"
                      onClick={() => handleDelete(doc.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* AI Structured Report Dialog */}
      <Dialog open={!!reportDocument} onOpenChange={(o) => !o && setReportDocument(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-6">
              <span className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-violet-600" /> AI Report: {reportDocument?.title}
              </span>
              {reportDocument && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  disabled={analyzingId === reportDocument.id}
                  onClick={() => handleReAnalyze(reportDocument)}
                >
                  {analyzingId === reportDocument.id ? 'Re-analyzing...' : 'Re-Analyze'}
                </Button>
              )}
            </DialogTitle>
          </DialogHeader>
          {reportDocument?.analysis && <ClinicalReportCard analysis={reportDocument.analysis} audience="patient" />}
        </DialogContent>
      </Dialog>

      {/* Source Document Viewer Dialog */}
      <Dialog
        open={!!viewDocument}
        onOpenChange={(open) => {
          if (!open) {
            setViewDocument(null)
            setZoom(1)
          }
        }}
      >
        <DialogContent className="max-w-4xl w-full h-[85vh] flex flex-col">
          <DialogHeader className="flex flex-row items-center justify-between">
            <DialogTitle>{viewDocument?.title}</DialogTitle>
            {viewDocument?.fileData && (
              <div className="flex items-center gap-2 pr-8">
                {viewDocument?.fileType?.startsWith('image/') && (
                  <>
                    <Button variant="outline" size="icon" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>
                      <ZoomOut className="w-4 h-4" />
                    </Button>
                    <Button variant="outline" size="icon" onClick={() => setZoom((z) => Math.min(3, z + 0.25))}>
                      <ZoomIn className="w-4 h-4" />
                    </Button>
                  </>
                )}
                <Button variant="outline" size="icon" onClick={handlePrint}>
                  <Printer className="w-4 h-4" />
                </Button>
              </div>
            )}
          </DialogHeader>
          <div className="flex-1 w-full bg-slate-100 rounded-md overflow-auto flex items-center justify-center relative p-4">
            {viewDocument?.rawText && !viewDocument?.fileData ? (
              <pre className="w-full h-full bg-white p-4 rounded-lg border text-sm text-slate-800 whitespace-pre-wrap font-sans overflow-auto">
                {viewDocument.rawText}
              </pre>
            ) : viewDocument?.fileType?.startsWith('image/') && viewDocument?.fileData ? (
              <img
                src={viewDocument.fileData}
                alt={viewDocument.title}
                className="max-w-full max-h-full object-contain transition-transform duration-200"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
              />
            ) : viewDocument?.fileData ? (
              <iframe src={viewDocument.fileData} className="w-full h-full border-0" title={viewDocument.title} />
            ) : (
              <p className="text-sm text-slate-500">No preview available</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function HealthMetricsPanel({ patientId }: { patientId?: string }) {
  const { api, showToast } = useApp()
  const [metrics, setMetrics] = useState<any[]>([])
  const [metricName, setMetricName] = useState('Blood Pressure')
  const [value, setValue] = useState('')
  const [unit, setUnit] = useState('mmHg')
  const [status, setStatus] = useState('NORMAL')
  const [saving, setSaving] = useState(false)

  const reload = async () => {
    if (!patientId) return
    try {
      const data = await api(`/api/patient/health-metrics?patientId=${patientId}`)
      setMetrics(data)
    } catch {}
  }

  useEffect(() => {
    if (!patientId) return
    let active = true
    api(`/api/patient/health-metrics?patientId=${patientId}`)
      .then((data) => {
        if (active) setMetrics(data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [patientId])

  const handleAddMetric = async () => {
    if (!metricName.trim() || !value.trim()) {
      showToast('Enter metric name and value', 'error')
      return
    }
    setSaving(true)
    try {
      await api('/api/patient/health-metrics', {
        method: 'POST',
        body: JSON.stringify({ metricName, value, unit, status }),
      })
      setValue('')
      showToast('Vital recorded!', 'success')
      reload()
    } catch (e: any) {
      showToast(e.message || 'Failed to record vital', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-5 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 items-end">
        <div>
          <Label className="text-xs">Vital / Metric</Label>
          <Input value={metricName} onChange={(e) => setMetricName(e.target.value)} className="mt-1 bg-white h-9 text-xs" placeholder="Blood Pressure" />
        </div>
        <div>
          <Label className="text-xs">Value</Label>
          <Input value={value} onChange={(e) => setValue(e.target.value)} className="mt-1 bg-white h-9 text-xs" placeholder="120/80" />
        </div>
        <div>
          <Label className="text-xs">Unit</Label>
          <Input value={unit} onChange={(e) => setUnit(e.target.value)} className="mt-1 bg-white h-9 text-xs" placeholder="mmHg" />
        </div>
        <div>
          <Label className="text-xs">Status</Label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
          >
            <option value="NORMAL">NORMAL</option>
            <option value="HIGH">HIGH</option>
            <option value="LOW">LOW</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>
        <Button onClick={handleAddMetric} disabled={saving} size="sm" className="h-9 bg-sky-600 hover:bg-sky-700 text-white">
          <Plus className="w-3.5 h-3.5 mr-1" /> Log Vital
        </Button>
      </div>

      {metrics.length === 0 ? (
        <p className="text-xs text-slate-400 italic">No biomarkers logged or extracted yet.</p>
      ) : (
        <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
          {metrics.slice(0, 12).map((m) => (
            <div key={m.id} className="p-3 rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-1 mb-1">
                <p className="text-xs font-semibold text-slate-700 truncate">{m.metricName}</p>
                <Badge
                  className={
                    m.status === 'CRITICAL'
                      ? 'bg-red-100 text-red-700 text-[10px]'
                      : m.status === 'HIGH' || m.status === 'LOW'
                      ? 'bg-amber-100 text-amber-800 text-[10px]'
                      : 'bg-emerald-100 text-emerald-700 text-[10px]'
                  }
                >
                  {m.status}
                </Badge>
              </div>
              <p className="text-lg font-bold text-slate-900">
                {m.value} <span className="text-xs font-normal text-slate-500">{m.unit || ''}</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">{new Date(m.recordedAt).toLocaleDateString()}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
