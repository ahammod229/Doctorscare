'use client'
import { useEffect, useState } from 'react'
import { useApp } from './AppContext'
import { escapeHtml } from '@/lib/auth-client'
import { ClinicalReportCard } from './ClinicalReportCard'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import {
  Calendar,
  CheckCircle2,
  Clock,
  Users,
  FileText,
  HeartPulse,
  ClipboardList,
  ZoomIn,
  ZoomOut,
  Printer,
  Sparkles,
  ShieldAlert,
  AlertTriangle,
  Activity,
  Loader2,
  Stethoscope,
} from 'lucide-react'

const statusColor: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-700',
  CONFIRMED: 'bg-blue-100 text-blue-700',
  COMPLETED: 'bg-emerald-100 text-emerald-700',
  CANCELLED: 'bg-red-100 text-red-700',
}

function safeParseList(raw: string | undefined | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function DoctorDashboard() {
  const {
    user,
    appointments,
    loadAppointments,
    confirmAppointment,
    completeAppointment,
    createPrescription,
    showToast,
    selectAppointment,
    setView,
    openAiWithPrompt,
    api,
  } = useApp()

  const [tab, setTab] = useState<'today' | 'all' | 'completed'>('today')
  const [rxOpen, setRxOpen] = useState(false)
  const [rxApt, setRxApt] = useState<any>(null)
  const [rxForm, setRxForm] = useState({ diagnosis: '', medications: '', instructions: '', followUpDate: '' })
  const [rxCheckLoading, setRxCheckLoading] = useState(false)
  const [rxSafetyReport, setRxSafetyReport] = useState<{
    safetyStatus: string
    alerts: string[]
    suggestedImprovements: string[]
    bengaliPatientInstructions: string
  } | null>(null)

  const [briefApt, setBriefApt] = useState<any>(null)
  const [briefLoading, setBriefLoading] = useState(false)
  const [briefData, setBriefData] = useState<any>(null)

  const doctorId = user?.doctor?.id
  useEffect(() => {
    if (doctorId) {
      loadAppointments(undefined, doctorId)
    }
  }, [doctorId])

  const today = new Date().toISOString().split('T')[0]
  const todayAppts = appointments.filter((a) => a.date === today && a.status !== 'CANCELLED')
  const completedAppts = appointments.filter((a) => a.status === 'COMPLETED')
  const list = tab === 'today' ? todayAppts : tab === 'completed' ? completedAppts : appointments.filter((a) => a.status !== 'CANCELLED')

  const handleComplete = async (apt: any) => {
    await completeAppointment(apt.id)
    loadAppointments(undefined, doctorId)
  }

  const handleRxSubmit = async () => {
    if (!rxApt || !rxForm.diagnosis || !rxForm.medications) {
      showToast('Fill diagnosis and medications', 'error')
      return
    }
    const ok = await createPrescription({
      appointmentId: rxApt.id,
      doctorId: user?.id || rxApt.doctorId,
      patientId: rxApt.patientId,
      ...rxForm,
    })
    if (ok) {
      setRxOpen(false)
      setRxSafetyReport(null)
      setRxForm({ diagnosis: '', medications: '', instructions: '', followUpDate: '' })
      loadAppointments(undefined, doctorId)
    }
  }

  const handleRxSafetyCheck = async () => {
    if (!rxApt || !rxForm.diagnosis || !rxForm.medications) {
      showToast('Enter diagnosis and medications first', 'error')
      return
    }
    setRxCheckLoading(true)
    setRxSafetyReport(null)
    try {
      const report = await api('/api/ai/rx-check', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: rxApt.id,
          diagnosis: rxForm.diagnosis,
          medications: rxForm.medications,
          instructions: rxForm.instructions,
        }),
      })
      setRxSafetyReport(report)
    } catch (e: any) {
      showToast(e.message || 'Rx safety check failed', 'error')
    } finally {
      setRxCheckLoading(false)
    }
  }

  const openClinicalBrief = async (apt: any) => {
    setBriefApt(apt)
    setBriefData(apt.intakeBrief || null)
    if (!apt.intakeBrief) {
      await generateBrief(apt.id)
    }
  }

  const generateBrief = async (appointmentId: string) => {
    setBriefLoading(true)
    try {
      const res = await api('/api/appointments/intake', {
        method: 'POST',
        body: JSON.stringify({ appointmentId }),
      })
      setBriefData(res.intakeBrief)
      loadAppointments(undefined, doctorId)
    } catch (e: any) {
      showToast(e.message || 'Could not generate clinical brief', 'error')
    } finally {
      setBriefLoading(false)
    }
  }

  const uniquePatients = new Set(appointments.map((a) => a.patientId)).size
  const pendingCount = appointments.filter((a) => a.status === 'PENDING').length

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 animate-fadeIn">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Dr. {user?.name?.replace(/^Dr\.\s*/i, '')} Dashboard</h1>
          <p className="text-slate-500 mt-1">
            {user?.doctor?.specialty} — {user?.doctor?.department?.name}
          </p>
        </div>
        <Button
          variant="outline"
          className="border-violet-200 text-violet-700 hover:bg-violet-50"
          onClick={() => openAiWithPrompt('আজকে আমার শিডিউল ও রোগীদের রিপোর্ট সামারি করে দাও।')}
        >
          <Sparkles className="w-4 h-4 mr-2" /> Doctor AI Co-Pilot
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        {[
          { label: "Today's Schedule", value: todayAppts.length, icon: <Calendar className="w-5 h-5" />, color: 'text-blue-600 bg-blue-50' },
          { label: 'Total Patients', value: uniquePatients, icon: <Users className="w-5 h-5" />, color: 'text-emerald-600 bg-emerald-50' },
          { label: 'Pending', value: pendingCount, icon: <Clock className="w-5 h-5" />, color: 'text-amber-600 bg-amber-50' },
          { label: 'Completed', value: completedAppts.length, icon: <CheckCircle2 className="w-5 h-5" />, color: 'text-sky-600 bg-sky-50' },
        ].map((s, i) => (
          <Card key={i} className="border-0 shadow-sm">
            <CardContent className="p-4 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg ${s.color} flex items-center justify-center`}>{s.icon}</div>
              <div>
                <p className="text-2xl font-bold text-slate-800">{s.value}</p>
                <p className="text-xs text-slate-500">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-4">
        <Button
          variant={tab === 'today' ? 'default' : 'outline'}
          size="sm"
          className={tab === 'today' ? 'gradient-medical text-white border-0' : ''}
          onClick={() => setTab('today')}
        >
          Today ({todayAppts.length})
        </Button>
        <Button
          variant={tab === 'all' ? 'default' : 'outline'}
          size="sm"
          className={tab === 'all' ? 'gradient-medical text-white border-0' : ''}
          onClick={() => setTab('all')}
        >
          All
        </Button>
        <Button
          variant={tab === 'completed' ? 'default' : 'outline'}
          size="sm"
          className={tab === 'completed' ? 'gradient-medical text-white border-0' : ''}
          onClick={() => setTab('completed')}
        >
          Completed ({completedAppts.length})
        </Button>
      </div>

      {/* Appointments */}
      <div className="space-y-3">
        {list.length === 0 && (
          <Card className="border-0 shadow-sm">
            <CardContent className="p-8 text-center text-slate-400">
              <ClipboardList className="w-10 h-10 mx-auto mb-2 opacity-50" />
              <p>No appointments found</p>
            </CardContent>
          </Card>
        )}
        {list.map((apt) => (
          <Card key={apt.id} className="border-0 shadow-sm hover:shadow-md transition">
            <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-100 to-emerald-100 flex items-center justify-center flex-shrink-0">
                  <span className="font-bold text-blue-600">{apt.patient?.name?.[0] || '?'}</span>
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-800">{apt.patient?.name}</p>
                    {apt.intakeBrief?.urgencyLevel === 'URGENT' && (
                      <Badge className="bg-red-100 text-red-700 text-[10px]">
                        <ShieldAlert className="w-3 h-3 mr-1" /> URGENT BRIEF
                      </Badge>
                    )}
                    {apt.intakeBrief?.urgencyLevel === 'PRIORITY' && (
                      <Badge className="bg-amber-100 text-amber-800 text-[10px]">
                        <AlertTriangle className="w-3 h-3 mr-1" /> PRIORITY
                      </Badge>
                    )}
                  </div>
                  <p className="text-sm text-slate-500">{apt.reason || 'No reason provided'}</p>
                  <div className="flex gap-3 mt-1 text-xs text-slate-400">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> {apt.date}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {apt.timeSlot}
                    </span>
                    {apt.patient?.phone && <span>{apt.patient.phone}</span>}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                <Badge className={statusColor[apt.status]}>{apt.status}</Badge>
                {apt.prescription && (
                  <Badge className="bg-emerald-100 text-emerald-700">
                    <FileText className="w-3 h-3 mr-1" /> Rx
                  </Badge>
                )}
                <ViewRecordsDialog patientId={apt.patientId} patientName={apt.patient?.name || 'Patient'} />
                <Button
                  size="sm"
                  variant="outline"
                  className="text-violet-600 border-violet-200 hover:bg-violet-50"
                  onClick={() => openClinicalBrief(apt)}
                >
                  <Sparkles className="w-3.5 h-3.5 mr-1" /> Clinical Brief
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-blue-600 border-blue-200 hover:bg-blue-50"
                  onClick={() => {
                    selectAppointment(apt)
                    setView('appointment-detail')
                  }}
                >
                  View
                </Button>
                {apt.status === 'PENDING' && (
                  <Button
                    size="sm"
                    className="bg-blue-500 hover:bg-blue-600 text-white"
                    onClick={() => {
                      confirmAppointment(apt.id).then(() => loadAppointments(undefined, doctorId))
                    }}
                  >
                    Confirm
                  </Button>
                )}
                {apt.status === 'CONFIRMED' && (
                  <Button size="sm" className="bg-emerald-500 hover:bg-emerald-600 text-white" onClick={() => handleComplete(apt)}>
                    Complete
                  </Button>
                )}
                {!apt.prescription && (apt.status === 'CONFIRMED' || apt.status === 'COMPLETED') && (
                  <Button
                    size="sm"
                    className="bg-teal-500 hover:bg-teal-600 text-white"
                    onClick={() => {
                      setRxApt(apt)
                      setRxSafetyReport(null)
                      setRxOpen(true)
                    }}
                  >
                    <HeartPulse className="w-3.5 h-3.5 mr-1" /> Rx
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Clinical Brief Modal (AppointmentIntake) */}
      <Dialog open={!!briefApt} onOpenChange={(o) => !o && setBriefApt(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between pr-6">
              <span className="flex items-center gap-2">
                <Stethoscope className="w-5 h-5 text-violet-600" /> AI Pre-Consultation Report — {briefApt?.patient?.name}
              </span>
              {briefApt && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs"
                  disabled={briefLoading}
                  onClick={() => generateBrief(briefApt.id)}
                >
                  {briefLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}
                  {briefData ? 'Refresh Brief' : 'Generate Brief'}
                </Button>
              )}
            </DialogTitle>
          </DialogHeader>
          {briefLoading ? (
            <div className="py-10 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-violet-600" />
              <span>Gemini AI রোগীর রিপোর্ট ও ইতিহাস বিশ্লেষণ করে ডাক্তারের ব্রিফ তৈরি করছে...</span>
            </div>
          ) : briefData ? (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Date: {briefApt?.date} at {briefApt?.timeSlot}
                </span>
                <Badge
                  className={
                    briefData.urgencyLevel === 'URGENT'
                      ? 'bg-red-100 text-red-700'
                      : briefData.urgencyLevel === 'PRIORITY'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }
                >
                  Urgency: {briefData.urgencyLevel}
                </Badge>
              </div>
              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700 mb-1">Clinical Synthesis</p>
                <p className="text-slate-800 leading-relaxed">{briefData.clinicalBrief}</p>
              </div>
              {safeParseList(briefData.relevantFlags).length > 0 && (
                <div className="p-3.5 rounded-xl bg-red-50/80 border border-red-200">
                  <p className="text-xs font-bold text-red-700 mb-1.5">Clinical Alerts & Flags</p>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-red-900">
                    {safeParseList(briefData.relevantFlags).map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              {safeParseList(briefData.recommendedWorkup).length > 0 && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-xs font-bold text-slate-700 mb-1.5">Suggested Consultation Checklist</p>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                    {safeParseList(briefData.recommendedWorkup).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-6 text-center">Click &quot;Generate Brief&quot; to analyze this patient&apos;s documents and history.</p>
          )}
        </DialogContent>
      </Dialog>

      {/* Prescription Dialog with AI Safety Check */}
      <Dialog open={rxOpen} onOpenChange={setRxOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HeartPulse className="w-5 h-5 text-emerald-600" /> Write Prescription
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>
                Patient: <span className="font-semibold text-slate-700">{rxApt?.patient?.name}</span>
              </Label>
            </div>
            <div>
              <Label className="text-slate-700 font-medium">Diagnosis *</Label>
              <Input
                value={rxForm.diagnosis}
                onChange={(e) => setRxForm((f) => ({ ...f, diagnosis: e.target.value }))}
                placeholder="e.g. Acute bronchitis"
                className="mt-1 border-blue-200"
              />
            </div>
            <div>
              <Label className="text-slate-700 font-medium">
                Medications * <span className="text-xs font-normal text-slate-400">(one per line)</span>
              </Label>
              <Textarea
                value={rxForm.medications}
                onChange={(e) => setRxForm((f) => ({ ...f, medications: e.target.value }))}
                placeholder={'Paracetamol 500mg - 3 times daily\nAmoxicillin 250mg - 3 times daily'}
                className="mt-1 border-blue-200 min-h-[100px]"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={rxCheckLoading}
                onClick={handleRxSafetyCheck}
                className="border-violet-200 text-violet-700 hover:bg-violet-50 text-xs"
              >
                {rxCheckLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <Sparkles className="w-3.5 h-3.5 mr-1.5" />}
                AI Safety Check & Bengali Instructions
              </Button>
            </div>

            {rxSafetyReport && (
              <div
                className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                  rxSafetyReport.safetyStatus === 'ALERT'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : rxSafetyReport.safetyStatus === 'CAUTION'
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold">AI Safety Review: {rxSafetyReport.safetyStatus}</span>
                </div>
                {rxSafetyReport.alerts?.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5">
                    {rxSafetyReport.alerts.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                )}
                {rxSafetyReport.suggestedImprovements?.length > 0 && (
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                    {rxSafetyReport.suggestedImprovements.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                )}
                {rxSafetyReport.bengaliPatientInstructions && (
                  <div className="pt-2 border-t border-black/10 space-y-1.5">
                    <p className="font-semibold">Suggested Patient Instructions (বাংলা):</p>
                    <p className="bg-white/80 p-2 rounded border border-black/10">{rxSafetyReport.bengaliPatientInstructions}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] bg-white"
                      onClick={() => setRxForm((f) => ({ ...f, instructions: rxSafetyReport.bengaliPatientInstructions }))}
                    >
                      Apply to Instructions
                    </Button>
                  </div>
                )}
              </div>
            )}

            <div>
              <Label className="text-slate-700 font-medium">Instructions</Label>
              <Textarea
                value={rxForm.instructions}
                onChange={(e) => setRxForm((f) => ({ ...f, instructions: e.target.value }))}
                placeholder="Take with food. Complete the full course."
                className="mt-1 border-blue-200"
              />
            </div>
            <div>
              <Label className="text-slate-700 font-medium">Follow-up Date</Label>
              <Input
                type="date"
                value={rxForm.followUpDate}
                onChange={(e) => setRxForm((f) => ({ ...f, followUpDate: e.target.value }))}
                className="mt-1 border-blue-200"
              />
            </div>
            <Button className="w-full gradient-medical text-white border-0" onClick={handleRxSubmit}>
              Save Prescription
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ViewRecordsDialog({ patientId, patientName }: { patientId: string; patientName: string }) {
  const { api, showToast } = useApp()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'reports' | 'metrics'>('reports')
  const [documents, setDocuments] = useState<any[]>([])
  const [metrics, setMetrics] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [viewDocument, setViewDocument] = useState<any | null>(null)
  const [selectedReportDoc, setSelectedReportDoc] = useState<any | null>(null)
  const [zoom, setZoom] = useState(1)

  const fetchDocs = async () => {
    setLoading(true)
    try {
      const [docsData, metricsData] = await Promise.all([
        api(`/api/patient/documents?patientId=${patientId}`),
        api(`/api/patient/health-metrics?patientId=${patientId}`),
      ])
      setDocuments(docsData)
      setMetrics(metricsData)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const handleAnalyzeDoc = async (doc: any) => {
    setAnalyzingId(doc.id)
    try {
      const res = await api('/api/patient/documents/analyze', {
        method: 'POST',
        body: JSON.stringify({ documentId: doc.id }),
      })
      showToast('AI Clinical Report generated!', 'success')
      await fetchDocs()
      setSelectedReportDoc({ ...doc, analysis: res.analysis })
    } catch (e: any) {
      showToast(e.message || 'Analysis failed', 'error')
    } finally {
      setAnalyzingId(null)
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
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) fetchDocs()
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="text-slate-700 border-slate-200 hover:bg-slate-50">
          <FileText className="w-3.5 h-3.5 mr-1" /> Records & Reports
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between pr-6">
            <span>Medical Records & AI Reports — {patientName}</span>
            <div className="flex gap-1.5">
              <Button size="sm" variant={tab === 'reports' ? 'default' : 'outline'} className="h-7 text-xs" onClick={() => setTab('reports')}>
                Documents ({documents.length})
              </Button>
              <Button size="sm" variant={tab === 'metrics' ? 'default' : 'outline'} className="h-7 text-xs" onClick={() => setTab('metrics')}>
                <Activity className="w-3 h-3 mr-1" /> Biomarkers ({metrics.length})
              </Button>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="mt-2 flex-1 overflow-y-auto pr-2">
          {loading ? (
            <p className="text-slate-500 text-sm py-8 text-center">Loading patient records...</p>
          ) : tab === 'metrics' ? (
            metrics.length === 0 ? (
              <p className="text-slate-500 text-sm italic bg-slate-50 p-6 rounded-lg text-center">No extracted biomarkers yet.</p>
            ) : (
              <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
                {metrics.map((m) => (
                  <div key={m.id} className="p-3 rounded-xl border border-slate-200 bg-white">
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-xs font-semibold text-slate-700">{m.metricName}</p>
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
                    {m.referenceRange && <p className="text-[11px] text-slate-400">Ref: {m.referenceRange}</p>}
                  </div>
                ))}
              </div>
            )
          ) : documents.length === 0 ? (
            <p className="text-slate-500 text-sm italic bg-slate-50 p-6 rounded-lg border border-dashed border-slate-200 text-center">
              This patient has not uploaded or pasted any medical records.
            </p>
          ) : (
            <div className="space-y-4">
              {documents.map((doc) => (
                <div key={doc.id} className="p-4 border border-slate-200 rounded-xl bg-white space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-800 text-sm">{doc.title}</h4>
                      <p className="text-xs text-slate-400">
                        {new Date(doc.createdAt).toLocaleDateString()} • {doc.sourceMode || 'UPLOAD'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {doc.analysis && (
                        <Button
                          size="sm"
                          variant="default"
                          className="h-7 text-xs bg-violet-600 hover:bg-violet-700 text-white"
                          onClick={() => setSelectedReportDoc(doc)}
                        >
                          <Sparkles className="w-3 h-3 mr-1" /> Full AI Report
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-violet-700 border-violet-200"
                        disabled={analyzingId === doc.id}
                        onClick={() => handleAnalyzeDoc(doc)}
                      >
                        {analyzingId === doc.id ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Sparkles className="w-3 h-3 mr-1" />}
                        {doc.analysis ? 'Re-Analyze' : 'Analyze with AI'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs text-blue-600 border-blue-200"
                        onClick={() => setViewDocument(doc)}
                      >
                        Open Original
                      </Button>
                    </div>
                  </div>

                  {doc.analysis ? (
                    <ClinicalReportCard analysis={doc.analysis} audience="doctor" />
                  ) : (
                    <p className="text-xs text-slate-500 italic bg-slate-50 p-3 rounded-lg">
                      Not analyzed by Gemini AI yet. Click &quot;Analyze with AI&quot; to extract lab metrics and clinical summary.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogContent>

      {/* Full AI Report Popout */}
      <Dialog open={!!selectedReportDoc} onOpenChange={(o) => !o && setSelectedReportDoc(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto z-[100]">
          <DialogHeader>
            <DialogTitle>AI Clinical Report — {selectedReportDoc?.title}</DialogTitle>
          </DialogHeader>
          {selectedReportDoc?.analysis && <ClinicalReportCard analysis={selectedReportDoc.analysis} audience="doctor" />}
        </DialogContent>
      </Dialog>

      {/* Document Viewer Modal */}
      <Dialog
        open={!!viewDocument}
        onOpenChange={(open) => {
          if (!open) {
            setViewDocument(null)
            setZoom(1)
          }
        }}
      >
        <DialogContent className="max-w-4xl w-full h-[90vh] flex flex-col z-[100]">
          <DialogHeader className="flex flex-row items-center justify-between">
            <DialogTitle>{viewDocument?.title}</DialogTitle>
            {viewDocument?.fileData && (
              <div className="flex items-center gap-2 pr-8">
                {viewDocument?.fileType?.startsWith('image/') && (
                  <>
                    <Button variant="outline" size="icon" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} title="Zoom Out">
                      <ZoomOut className="w-4 h-4" />
                    </Button>
                    <Button variant="outline" size="icon" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} title="Zoom In">
                      <ZoomIn className="w-4 h-4" />
                    </Button>
                  </>
                )}
                <Button variant="outline" size="icon" onClick={handlePrint} title="Print">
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
              <p className="text-sm text-slate-500">No source preview available.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}
