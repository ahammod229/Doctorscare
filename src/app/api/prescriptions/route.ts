import { db } from '@/lib/db'
import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }
    if (sessionUser.role !== 'DOCTOR' && sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Only doctors or admins can create prescriptions' }, { status: 403 })
    }

    const { appointmentId, diagnosis, medications, instructions, followUpDate } = await req.json()

    if (!appointmentId || !diagnosis || !medications) {
      return NextResponse.json({ error: 'appointmentId, diagnosis, and medications are required' }, { status: 400 })
    }

    const appointment = await db.appointment.findUnique({
      where: { id: appointmentId },
      include: { doctor: true },
    })

    if (!appointment) {
      return NextResponse.json({ error: 'Appointment not found' }, { status: 404 })
    }

    if (sessionUser.role === 'DOCTOR' && sessionUser.doctor?.id !== appointment.doctorId) {
      return NextResponse.json({ error: 'You can only prescribe for your own appointments' }, { status: 403 })
    }

    if (appointment.status === 'CANCELLED') {
      return NextResponse.json({ error: 'Cannot create prescription for a cancelled appointment' }, { status: 400 })
    }

    const existing = await db.prescription.findUnique({ where: { appointmentId } })
    if (existing) {
      return NextResponse.json({ error: 'Prescription already exists for this appointment' }, { status: 409 })
    }

    // Prescription.doctorId references User.id in Prisma schema
    const prescription = await db.prescription.create({
      data: {
        appointmentId,
        doctorId: appointment.doctor.userId,
        patientId: appointment.patientId,
        diagnosis,
        medications: typeof medications === 'string' ? medications : JSON.stringify(medications),
        instructions: instructions || null,
        followUpDate: followUpDate || null,
      },
    })

    return NextResponse.json(prescription, { status: 201 })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to create prescription' }, { status: 500 })
  }
}

export async function GET(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const appointmentId = searchParams.get('appointmentId')

    if (!appointmentId) {
      return NextResponse.json({ error: 'appointmentId query parameter is required' }, { status: 400 })
    }

    const prescription = await db.prescription.findUnique({
      where: { appointmentId },
      include: {
        doctor: { select: { id: true, name: true, email: true, phone: true, role: true } },
        appointment: { select: { doctorId: true, patientId: true } },
      },
    })

    if (!prescription) {
      return NextResponse.json({ error: 'Prescription not found' }, { status: 404 })
    }

    const isPatient = sessionUser.role === 'PATIENT' && prescription.patientId === sessionUser.id
    const isDoctor = sessionUser.role === 'DOCTOR' && sessionUser.doctor?.id === prescription.appointment.doctorId
    const isAdmin = sessionUser.role === 'ADMIN'

    if (!isPatient && !isDoctor && !isAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    return NextResponse.json(prescription)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to fetch prescription' }, { status: 500 })
  }
}
