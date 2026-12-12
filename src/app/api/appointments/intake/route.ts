import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'
import { generateAppointmentIntakeBrief } from '@/lib/ai/clinical'

export async function GET(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const appointmentId = searchParams.get('appointmentId')
    if (!appointmentId) {
      return NextResponse.json({ error: 'appointmentId is required' }, { status: 400 })
    }

    const apt = await db.appointment.findUnique({
      where: { id: appointmentId },
      include: { intakeBrief: true },
    })
    if (!apt) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const isAllowed =
      sessionUser.role === 'ADMIN' ||
      (sessionUser.role === 'DOCTOR' && sessionUser.doctor?.id === apt.doctorId) ||
      (sessionUser.role === 'PATIENT' && apt.patientId === sessionUser.id)

    if (!isAllowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    return NextResponse.json({ intakeBrief: apt.intakeBrief })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to load intake brief' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { appointmentId } = await req.json()
    if (!appointmentId) {
      return NextResponse.json({ error: 'appointmentId is required' }, { status: 400 })
    }

    const apt = await db.appointment.findUnique({ where: { id: appointmentId } })
    if (!apt) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const isAllowed =
      sessionUser.role === 'ADMIN' ||
      (sessionUser.role === 'DOCTOR' && sessionUser.doctor?.id === apt.doctorId) ||
      (sessionUser.role === 'PATIENT' && apt.patientId === sessionUser.id)

    if (!isAllowed) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const intakeBrief = await generateAppointmentIntakeBrief(appointmentId)
    return NextResponse.json({ success: true, intakeBrief })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to generate intake brief' }, { status: 500 })
  }
}
