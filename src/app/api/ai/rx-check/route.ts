import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { checkPrescriptionSafetyWithGemini } from '@/lib/ai/clinical'

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || (sessionUser.role !== 'DOCTOR' && sessionUser.role !== 'ADMIN')) {
      return NextResponse.json({ error: 'Doctor or Admin access required' }, { status: 403 })
    }

    const { appointmentId, diagnosis, medications, instructions } = await req.json()
    if (!appointmentId || !diagnosis || !medications) {
      return NextResponse.json({ error: 'appointmentId, diagnosis, and medications are required' }, { status: 400 })
    }

    const apt = await db.appointment.findUnique({ where: { id: appointmentId } })
    if (!apt) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    if (sessionUser.role === 'DOCTOR' && sessionUser.doctor?.id !== apt.doctorId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const report = await checkPrescriptionSafetyWithGemini({
      appointmentId,
      diagnosis,
      medications,
      instructions,
    })

    return NextResponse.json(report)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Rx safety check failed' }, { status: 500 })
  }
}
