import { db } from '@/lib/db'
import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'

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

    const appointment = await db.appointment.findUnique({ where: { id: appointmentId } })
    if (!appointment) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    const isOwnerDoctor = sessionUser.role === 'DOCTOR' && sessionUser.doctor?.id === appointment.doctorId
    const isAdmin = sessionUser.role === 'ADMIN'
    if (!isOwnerDoctor && !isAdmin) {
      return NextResponse.json({ error: 'Only the assigned doctor or admin can complete appointments' }, { status: 403 })
    }

    if (appointment.status === 'CANCELLED' || appointment.status === 'COMPLETED') {
      return NextResponse.json({ error: `Cannot complete an appointment with status ${appointment.status}` }, { status: 400 })
    }

    const updated = await db.appointment.update({
      where: { id: appointmentId },
      data: { status: 'COMPLETED' },
      include: {
        patient: { select: { id: true, name: true, phone: true } },
        doctor: { include: { user: { select: { name: true } }, department: { select: { name: true } } } },
      },
    })

    return NextResponse.json(updated)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to complete appointment' }, { status: 500 })
  }
}
