import { db } from '@/lib/db'
import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { generateAppointmentIntakeBrief } from '@/lib/ai/clinical'

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { patientId, doctorId, date, timeSlot, reason } = await req.json()
    const targetPatientId = sessionUser.role === 'ADMIN' && patientId ? patientId : sessionUser.id

    if (!doctorId || !date || !timeSlot) {
      return NextResponse.json({ error: 'doctorId, date, and timeSlot are required' }, { status: 400 })
    }

    if (sessionUser.role !== 'PATIENT' && sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Only patients or admins can book appointments' }, { status: 403 })
    }

    if (sessionUser.role === 'PATIENT' && patientId && patientId !== sessionUser.id) {
      return NextResponse.json({ error: 'Unauthorized to book appointment for another patient' }, { status: 403 })
    }

    const appointment = await db.$transaction(async (tx) => {
      const existingAppointment = await tx.appointment.findFirst({
        where: {
          doctorId,
          date,
          timeSlot,
          status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] },
        },
      })
      if (existingAppointment) {
        throw new Error('SLOT_BOOKED')
      }

      const slot = await tx.doctorTimeSlot.findFirst({
        where: { doctorId, date, startTime: timeSlot },
      })

      if (slot?.isBooked) {
        throw new Error('SLOT_BOOKED')
      }

      if (slot) {
        await tx.doctorTimeSlot.update({
          where: { id: slot.id },
          data: { isBooked: true },
        })
      }

      return tx.appointment.create({
        data: { patientId: targetPatientId, doctorId, date, timeSlot, reason, status: 'PENDING' },
        include: {
          patient: { select: { id: true, name: true, phone: true } },
          doctor: { include: { user: { select: { id: true, name: true } }, department: { select: { name: true } } } },
        },
      })
    })

    // Create notification for doctor & try generating AI pre-consultation brief if configured
    db.notification
      .create({
        data: {
          userId: appointment.doctor.user.id,
          title: 'New Appointment Booked',
          message: `${appointment.patient.name} booked ${date} at ${timeSlot}${reason ? ` (${reason})` : ''}.`,
          type: 'INFO',
          linkView: 'doctor-dashboard',
        },
      })
      .catch(() => {})

    generateAppointmentIntakeBrief(appointment.id).catch(() => {})

    return NextResponse.json(appointment, { status: 201 })
  } catch (error: any) {
    if (error.message === 'SLOT_BOOKED') {
      return NextResponse.json({ error: 'This time slot is already booked' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message || 'Failed to book appointment' }, { status: 500 })
  }
}
