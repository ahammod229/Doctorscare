import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { analyzePatientDocumentWithGemini } from '@/lib/ai/clinical'

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { documentId } = await req.json()
    if (!documentId) {
      return NextResponse.json({ error: 'documentId is required' }, { status: 400 })
    }

    const doc = await db.patientDocument.findUnique({ where: { id: documentId } })
    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    if (sessionUser.role === 'PATIENT' && doc.patientId !== sessionUser.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if (sessionUser.role === 'DOCTOR') {
      if (!sessionUser.doctor) return NextResponse.json({ error: 'Doctor profile missing' }, { status: 403 })
      const hasApt = await db.appointment.findFirst({
        where: { doctorId: sessionUser.doctor.id, patientId: doc.patientId },
        select: { id: true },
      })
      if (!hasApt) return NextResponse.json({ error: 'No appointment with this patient' }, { status: 403 })
    }

    const analysis = await analyzePatientDocumentWithGemini(documentId)
    return NextResponse.json({ success: true, analysis })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to analyze document' }, { status: 500 })
  }
}
