import { GoogleGenAI, Type, type Part } from '@google/genai'
import { db } from '@/lib/db'
import { generateContentWithFallback, getAiConfig } from '@/lib/ai/config'

export interface ExtractedMetricItem {
  name: string
  value: string
  unit?: string
  referenceRange?: string
  status: 'NORMAL' | 'HIGH' | 'LOW' | 'CRITICAL'
}

export interface DocumentAnalysisResult {
  documentType: string
  riskLevel: 'NORMAL' | 'ATTENTION' | 'URGENT'
  doctorSummary: string
  patientSummary: string
  extractedMetrics: ExtractedMetricItem[]
  keyFindings: string[]
  abnormalFlags: string[]
  suggestedQuestions: string[]
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) return null
  return { mimeType: match[1], data: match[2] }
}

export async function analyzePatientDocumentWithGemini(documentId: string) {
  const doc = await db.patientDocument.findUnique({
    where: { id: documentId },
    include: { patient: { select: { id: true, name: true } } },
  })
  if (!doc) throw new Error('Document not found')

  const config = await getAiConfig()
  if (!config.enabled) throw new Error('Doctors Care AI is currently disabled')
  if (!config.apiKey) {
    throw new Error('GEMINI_NOT_CONFIGURED: Gemini API Key is not set yet. Ask Admin to configure it in AI Settings or .env.')
  }

  const ai = new GoogleGenAI({ apiKey: config.apiKey })
  const parts: Part[] = [
    {
      text: `Analyze this patient medical document for Doctors Care OS.
Document Title: "${doc.title}"
Patient Name: "${doc.patient.name}"
Source Mode: ${doc.sourceMode}

Return a structured clinical JSON report with:
1. documentType (e.g., "Blood Test / CBC", "Lipid Profile", "Prescription", "Imaging Report", "Clinical Note")
2. riskLevel: "NORMAL" (all routine/normal), "ATTENTION" (mild/moderate abnormal values needing doctor review), or "URGENT" (critical/dangerous values needing prompt attention)
3. doctorSummary: Concise, objective clinical summary written for the reviewing doctor (highlight abnormal lab values, impressions, and trends).
4. patientSummary: Warm, clear explanation in Bengali (বাংলা) explaining what the report shows in simple words, reminding the patient to discuss it with their doctor.
5. extractedMetrics: Array of measurable lab values or vitals found (name, value, unit, referenceRange, status: NORMAL|HIGH|LOW|CRITICAL).
6. keyFindings: Concise bullet points of important findings.
7. abnormalFlags: Specific abnormal or out-of-range items (empty array if none).
8. suggestedQuestions: 2-4 helpful questions the patient can ask their doctor.`,
    },
  ]

  if (doc.rawText && doc.rawText.trim()) {
    parts.push({ text: `\n--- Pasted Document Text ---\n${doc.rawText.trim()}\n--- End ---` })
  }

  if (doc.fileData && doc.fileData.startsWith('data:')) {
    const parsed = parseDataUrl(doc.fileData)
    if (parsed) {
      parts.push({ inlineData: parsed })
    }
  }

  const { response } = await generateContentWithFallback(ai, {
    model: config.model,
    contents: [{ role: 'user', parts }],
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          documentType: { type: Type.STRING },
          riskLevel: { type: Type.STRING, enum: ['NORMAL', 'ATTENTION', 'URGENT'] },
          doctorSummary: { type: Type.STRING },
          patientSummary: { type: Type.STRING },
          extractedMetrics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                value: { type: Type.STRING },
                unit: { type: Type.STRING },
                referenceRange: { type: Type.STRING },
                status: { type: Type.STRING, enum: ['NORMAL', 'HIGH', 'LOW', 'CRITICAL'] },
              },
              required: ['name', 'value', 'status'],
            },
          },
          keyFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
          abnormalFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'documentType',
          'riskLevel',
          'doctorSummary',
          'patientSummary',
          'extractedMetrics',
          'keyFindings',
          'abnormalFlags',
          'suggestedQuestions',
        ],
      },
    },
  })

  const parsedJson = JSON.parse(response.text || '{}') as DocumentAnalysisResult

  const analysis = await db.documentAnalysis.upsert({
    where: { documentId: doc.id },
    create: {
      documentId: doc.id,
      patientId: doc.patientId,
      documentType: parsedJson.documentType || 'Medical Report',
      riskLevel: parsedJson.riskLevel || 'NORMAL',
      doctorSummary: parsedJson.doctorSummary || 'No clinical summary generated.',
      patientSummary: parsedJson.patientSummary || 'রিপোর্টটি বিশ্লেষণ করা হয়েছে।',
      extractedMetrics: JSON.stringify(parsedJson.extractedMetrics || []),
      keyFindings: JSON.stringify(parsedJson.keyFindings || []),
      abnormalFlags: JSON.stringify(parsedJson.abnormalFlags || []),
      suggestedQuestions: JSON.stringify(parsedJson.suggestedQuestions || []),
    },
    update: {
      documentType: parsedJson.documentType || 'Medical Report',
      riskLevel: parsedJson.riskLevel || 'NORMAL',
      doctorSummary: parsedJson.doctorSummary || 'No clinical summary generated.',
      patientSummary: parsedJson.patientSummary || 'রিপোর্টটি বিশ্লেষণ করা হয়েছে।',
      extractedMetrics: JSON.stringify(parsedJson.extractedMetrics || []),
      keyFindings: JSON.stringify(parsedJson.keyFindings || []),
      abnormalFlags: JSON.stringify(parsedJson.abnormalFlags || []),
      suggestedQuestions: JSON.stringify(parsedJson.suggestedQuestions || []),
    },
  })

  // Sync extracted biomarkers to HealthMetric timeline
  await db.healthMetric.deleteMany({ where: { sourceDocId: doc.id } })
  if (Array.isArray(parsedJson.extractedMetrics) && parsedJson.extractedMetrics.length > 0) {
    await db.healthMetric.createMany({
      data: parsedJson.extractedMetrics.slice(0, 20).map((m) => ({
        patientId: doc.patientId,
        sourceDocId: doc.id,
        metricName: m.name,
        value: String(m.value),
        unit: m.unit || null,
        referenceRange: m.referenceRange || null,
        status: m.status || 'NORMAL',
      })),
    })
  }

  // Notify patient
  await db.notification.create({
    data: {
      userId: doc.patientId,
      title: `Report Analyzed: ${doc.title}`,
      message:
        parsedJson.riskLevel === 'URGENT'
          ? 'Critical values detected in your report. Please consult a doctor promptly.'
          : parsedJson.riskLevel === 'ATTENTION'
          ? 'Some out-of-range values were found. Your doctor can review the AI clinical report.'
          : 'Your medical document has been analyzed and is ready for your doctor.',
      type: parsedJson.riskLevel === 'URGENT' ? 'URGENT' : parsedJson.riskLevel === 'ATTENTION' ? 'WARNING' : 'SUCCESS',
      linkView: 'patient-profile',
    },
  })

  // Also log in AI Audit Log
  await db.aiAuditLog.create({
    data: {
      userId: doc.patientId,
      userRole: 'PATIENT',
      action: 'ANALYZE_DOCUMENT',
      targetId: doc.id,
      details: JSON.stringify({ title: doc.title, riskLevel: parsedJson.riskLevel, metrics: parsedJson.extractedMetrics?.length || 0 }),
      status: 'SUCCESS',
    },
  })

  return analysis
}

export async function generateAppointmentIntakeBrief(appointmentId: string) {
  const apt = await db.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      doctor: { include: { user: { select: { name: true } }, department: { select: { name: true } } } },
    },
  })
  if (!apt) throw new Error('Appointment not found')

  const config = await getAiConfig()
  if (!config.enabled || !config.apiKey) {
    throw new Error('GEMINI_NOT_CONFIGURED: Gemini API Key is required to generate clinical intake brief.')
  }

  const [analyses, unanalyzedDocs, pastRx, metrics] = await Promise.all([
    db.documentAnalysis.findMany({
      where: { patientId: apt.patientId },
      include: { document: { select: { title: true, createdAt: true } } },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    db.patientDocument.findMany({
      where: { patientId: apt.patientId, analysis: null },
      select: { id: true, title: true, rawText: true, fileType: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 4,
    }),
    db.prescription.findMany({
      where: { patientId: apt.patientId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { diagnosis: true, medications: true, instructions: true, createdAt: true },
    }),
    db.healthMetric.findMany({
      where: { patientId: apt.patientId },
      orderBy: { recordedAt: 'desc' },
      take: 15,
    }),
  ])

  const ai = new GoogleGenAI({ apiKey: config.apiKey })
  const contextText = JSON.stringify(
    {
      appointment: {
        date: apt.date,
        timeSlot: apt.timeSlot,
        chiefComplaint: apt.reason || 'Not specified',
        doctorSpecialty: apt.doctor.specialty,
        department: apt.doctor.department.name,
      },
      patientName: apt.patient.name,
      analyzedDocuments: analyses.map((a) => ({
        title: a.document.title,
        documentType: a.documentType,
        riskLevel: a.riskLevel,
        doctorSummary: a.doctorSummary,
        abnormalFlags: JSON.parse(a.abnormalFlags || '[]'),
        metrics: JSON.parse(a.extractedMetrics || '[]'),
      })),
      unanalyzedDocuments: unanalyzedDocs.map((d) => ({
        title: d.title,
        rawText: d.rawText?.slice(0, 1200) || null,
      })),
      recentHealthMetrics: metrics.map((m) => ({
        name: m.metricName,
        value: m.value,
        unit: m.unit,
        status: m.status,
      })),
      pastPrescriptions: pastRx,
    },
    null,
    2
  )

  const { response } = await generateContentWithFallback(ai, {
    model: config.model,
    contents: `You are preparing a concise, high-signal Pre-Consultation Clinical Brief for ${apt.doctor.user.name} (${apt.doctor.specialty}) before seeing patient ${apt.patient.name}.
Context:
${contextText}

Generate structured JSON:
- urgencyLevel: "ROUTINE", "PRIORITY", or "URGENT"
- clinicalBrief: Clear doctor-facing synthesis (3-5 sentences) combining chief complaint, abnormal lab findings, relevant document highlights, and medication history.
- relevantFlags: Array of key alerts/abnormalities the doctor must notice immediately.
- recommendedWorkup: Array of suggested questions/vitals/follow-up checks for this consultation.`,
    config: {
      temperature: 0.15,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          urgencyLevel: { type: Type.STRING, enum: ['ROUTINE', 'PRIORITY', 'URGENT'] },
          clinicalBrief: { type: Type.STRING },
          relevantFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedWorkup: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['urgencyLevel', 'clinicalBrief', 'relevantFlags', 'recommendedWorkup'],
      },
    },
  })

  const parsed = JSON.parse(response.text || '{}')
  const intake = await db.appointmentIntake.upsert({
    where: { appointmentId: apt.id },
    create: {
      appointmentId: apt.id,
      patientId: apt.patientId,
      doctorId: apt.doctorId,
      urgencyLevel: parsed.urgencyLevel || 'ROUTINE',
      clinicalBrief: parsed.clinicalBrief || 'No clinical brief generated.',
      relevantFlags: JSON.stringify(parsed.relevantFlags || []),
      recommendedWorkup: JSON.stringify(parsed.recommendedWorkup || []),
    },
    update: {
      urgencyLevel: parsed.urgencyLevel || 'ROUTINE',
      clinicalBrief: parsed.clinicalBrief || 'No clinical brief generated.',
      relevantFlags: JSON.stringify(parsed.relevantFlags || []),
      recommendedWorkup: JSON.stringify(parsed.recommendedWorkup || []),
    },
  })

  return intake
}

export async function checkPrescriptionSafetyWithGemini(params: {
  appointmentId: string
  diagnosis: string
  medications: string
  instructions?: string
}) {
  const apt = await db.appointment.findUnique({
    where: { id: params.appointmentId },
    include: { patient: { select: { id: true, name: true } } },
  })
  if (!apt) throw new Error('Appointment not found')

  const config = await getAiConfig()
  if (!config.enabled || !config.apiKey) {
    throw new Error('GEMINI_NOT_CONFIGURED: Gemini API Key is required.')
  }

  const [analyses, pastRx] = await Promise.all([
    db.documentAnalysis.findMany({
      where: { patientId: apt.patientId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { documentType: true, riskLevel: true, doctorSummary: true, abnormalFlags: true },
    }),
    db.prescription.findMany({
      where: { patientId: apt.patientId },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { diagnosis: true, medications: true, createdAt: true },
    }),
  ])

  const ai = new GoogleGenAI({ apiKey: config.apiKey })
  const { response } = await generateContentWithFallback(ai, {
    model: config.model,
    contents: `Review this draft prescription as a clinical decision support check for the prescribing doctor:
Patient: ${apt.patient.name}
Draft Diagnosis: ${params.diagnosis}
Draft Medications:
${params.medications}
Draft Instructions: ${params.instructions || 'None'}

Patient Clinical Context:
- Analyzed Reports: ${JSON.stringify(analyses)}
- Recent Prescriptions: ${JSON.stringify(pastRx)}

Return structured JSON:
- safetyStatus: "OK" | "CAUTION" | "ALERT"
- alerts: Array of potential drug interactions, dosage clarity issues, or lab-related precautions (e.g. renal/hepatic/allergy/duplication). Empty array if none.
- suggestedImprovements: Array of concise suggestions to make regimen clearer.
- bengaliPatientInstructions: Clear, polite Bengali instructions the doctor can copy into the Instructions field so the patient understands how/when to take the medicines.`,
    config: {
      temperature: 0.15,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          safetyStatus: { type: Type.STRING, enum: ['OK', 'CAUTION', 'ALERT'] },
          alerts: { type: Type.ARRAY, items: { type: Type.STRING } },
          suggestedImprovements: { type: Type.ARRAY, items: { type: Type.STRING } },
          bengaliPatientInstructions: { type: Type.STRING },
        },
        required: ['safetyStatus', 'alerts', 'suggestedImprovements', 'bengaliPatientInstructions'],
      },
    },
  })

  return JSON.parse(response.text || '{}')
}
