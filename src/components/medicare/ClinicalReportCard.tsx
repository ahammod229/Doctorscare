'use client'
import { Badge } from '@/components/ui/badge'
import { AlertTriangle, CheckCircle2, FileText, ShieldAlert, HelpCircle, Stethoscope, Activity } from 'lucide-react'

export interface DocumentAnalysisData {
  id: string
  documentType: string
  riskLevel: string
  doctorSummary: string
  patientSummary: string
  extractedMetrics: string
  keyFindings: string
  abnormalFlags: string
  suggestedQuestions: string
  updatedAt?: string
}

function safeParseArray<T = any>(raw: string | null | undefined): T[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function ClinicalReportCard({
  analysis,
  audience,
}: {
  analysis: DocumentAnalysisData
  audience: 'patient' | 'doctor'
}) {
  const metrics = safeParseArray<{
    name: string
    value: string
    unit?: string
    referenceRange?: string
    status: string
  }>(analysis.extractedMetrics)
  const keyFindings = safeParseArray<string>(analysis.keyFindings)
  const abnormalFlags = safeParseArray<string>(analysis.abnormalFlags)
  const suggestedQuestions = safeParseArray<string>(analysis.suggestedQuestions)

  const riskBadge =
    analysis.riskLevel === 'URGENT'
      ? { label: 'URGENT ATTENTION', cls: 'bg-red-100 text-red-700 border-red-200', icon: <ShieldAlert className="w-3.5 h-3.5 mr-1" /> }
      : analysis.riskLevel === 'ATTENTION'
      ? { label: 'NEEDS REVIEW', cls: 'bg-amber-100 text-amber-800 border-amber-200', icon: <AlertTriangle className="w-3.5 h-3.5 mr-1" /> }
      : { label: 'NORMAL', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200', icon: <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> }

  const metricBadge = (status: string) => {
    if (status === 'CRITICAL') return 'bg-red-100 text-red-700'
    if (status === 'HIGH' || status === 'LOW') return 'bg-amber-100 text-amber-800'
    return 'bg-emerald-100 text-emerald-700'
  }

  return (
    <div className="space-y-4 text-sm">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-blue-600" />
          <span className="font-semibold text-slate-800">{analysis.documentType}</span>
        </div>
        <Badge className={`${riskBadge.cls} border inline-flex items-center`}>
          {riskBadge.icon}
          {riskBadge.label}
        </Badge>
      </div>

      {/* Main Clinical / Patient Summary */}
      {audience === 'doctor' ? (
        <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700 mb-1 flex items-center gap-1.5">
            <Stethoscope className="w-3.5 h-3.5" /> Doctor Clinical Summary
          </p>
          <p className="text-slate-800 leading-relaxed">{analysis.doctorSummary}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 mb-1">সহজ ব্যাখ্যা (Patient Summary)</p>
            <p className="text-slate-800 leading-relaxed">{analysis.patientSummary}</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1 flex items-center gap-1">
              <Stethoscope className="w-3 h-3 text-blue-600" /> Doctor-Ready Report Preview
            </p>
            <p className="text-xs text-slate-700 leading-relaxed">{analysis.doctorSummary}</p>
          </div>
        </div>
      )}

      {/* Abnormal Flags */}
      {abnormalFlags.length > 0 && (
        <div className="p-3 rounded-xl bg-red-50/80 border border-red-200">
          <p className="text-xs font-bold text-red-700 mb-1.5 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" /> Abnormal Flags
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-red-800">
            {abnormalFlags.map((flag, idx) => (
              <li key={idx}>{flag}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Extracted Biomarkers / Metrics Table */}
      {metrics.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-sky-600" /> Extracted Lab Metrics ({metrics.length})
          </p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="text-left p-2 font-semibold">Metric</th>
                  <th className="text-left p-2 font-semibold">Value</th>
                  <th className="text-left p-2 font-semibold">Reference</th>
                  <th className="text-left p-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map((m, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0">
                    <td className="p-2 font-medium text-slate-800">{m.name}</td>
                    <td className="p-2 font-semibold text-slate-900">
                      {m.value} {m.unit || ''}
                    </td>
                    <td className="p-2 text-slate-500">{m.referenceRange || '—'}</td>
                    <td className="p-2">
                      <Badge className={`${metricBadge(m.status)} text-[10px]`}>{m.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Key Findings */}
      {keyFindings.length > 0 && (
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">Key Findings</p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
            {keyFindings.map((f, idx) => (
              <li key={idx}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Suggested Questions (especially helpful for patients) */}
      {audience === 'patient' && suggestedQuestions.length > 0 && (
        <div className="p-3 rounded-xl bg-violet-50/70 border border-violet-200">
          <p className="text-xs font-bold text-violet-800 mb-1.5 flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5" /> ডাক্তারকে জিজ্ঞাসা করার মতো প্রশ্ন
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs text-violet-900">
            {suggestedQuestions.map((q, idx) => (
              <li key={idx}>{q}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
