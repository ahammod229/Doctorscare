import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { analyzePatientDocumentWithGemini } from '@/lib/ai/clinical'

export async function POST(request: Request) {
  try {
    const sessionUser = await getSessionUser(request)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const body = await request.json()
    const {
      patientId,
      fileUrl,
      fileName,
      fileType,
      sourceMode = 'UPLOAD',
      rawText,
      autoAnalyze = true,
    } = body

    const targetPatientId = sessionUser.role === 'ADMIN' && patientId ? patientId : sessionUser.id

    if (!fileName || (!fileUrl && !rawText?.trim())) {
      return NextResponse.json(
        { error: 'Please provide a document title and either a file or pasted text/image.' },
        { status: 400 }
      )
    }

    if (sessionUser.role === 'PATIENT' && patientId && patientId !== sessionUser.id) {
      return NextResponse.json({ error: 'Unauthorized to upload documents for another patient' }, { status: 403 })
    }

    const document = await db.patientDocument.create({
      data: {
        patientId: targetPatientId,
        title: String(fileName).trim(),
        fileData: fileUrl ? String(fileUrl) : '',
        fileType: fileType || (rawText ? 'text/plain' : 'application/octet-stream'),
        sourceMode: String(sourceMode || 'UPLOAD'),
        rawText: rawText ? String(rawText).trim() : null,
      },
    })

    let analysis: Awaited<ReturnType<typeof analyzePatientDocumentWithGemini>> | null = null
    let analysisError: string | null = null

    if (autoAnalyze) {
      try {
        analysis = await analyzePatientDocumentWithGemini(document.id)
      } catch (err: any) {
        analysisError = err?.message || 'AI analysis skipped'
      }
    }

    return NextResponse.json({
      success: true,
      document: {
        id: document.id,
        title: document.title,
        fileType: document.fileType,
        sourceMode: document.sourceMode,
        rawText: document.rawText,
        createdAt: document.createdAt,
        analysis,
      },
      analysisError,
    })
  } catch (error) {
    console.error('Document upload error:', error)
    return NextResponse.json({ error: 'Failed to upload document' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  try {
    const sessionUser = await getSessionUser(request)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const patientId = searchParams.get('patientId') || sessionUser.id

    if (sessionUser.role === 'PATIENT') {
      if (patientId !== sessionUser.id) {
        return NextResponse.json({ error: 'Unauthorized to view another patient documents' }, { status: 403 })
      }
    } else if (sessionUser.role === 'DOCTOR') {
      if (!sessionUser.doctor) {
        return NextResponse.json({ error: 'Doctor profile not found' }, { status: 403 })
      }
      const hasAppointment = await db.appointment.findFirst({
        where: { doctorId: sessionUser.doctor.id, patientId },
        select: { id: true },
      })
      if (!hasAppointment) {
        return NextResponse.json({ error: 'Unauthorized: no appointment with this patient' }, { status: 403 })
      }
    } else if (sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const documents = await db.patientDocument.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        fileData: true,
        fileType: true,
        sourceMode: true,
        rawText: true,
        createdAt: true,
        analysis: true,
      },
    })

    return NextResponse.json(documents)
  } catch (error) {
    console.error('Fetch documents error:', error)
    return NextResponse.json({ error: 'Failed to fetch documents' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const sessionUser = await getSessionUser(request)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const documentId = searchParams.get('id')

    if (!documentId) {
      return NextResponse.json({ error: 'Document ID required' }, { status: 400 })
    }

    const document = await db.patientDocument.findUnique({ where: { id: documentId } })
    if (!document) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 })
    }

    if (sessionUser.role !== 'ADMIN' && sessionUser.id !== document.patientId) {
      return NextResponse.json({ error: 'Unauthorized to delete this document' }, { status: 403 })
    }

    await db.healthMetric.deleteMany({ where: { sourceDocId: documentId } })
    await db.patientDocument.delete({ where: { id: documentId } })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Delete document error:', error)
    return NextResponse.json({ error: 'Failed to delete document' }, { status: 500 })
  }
}
