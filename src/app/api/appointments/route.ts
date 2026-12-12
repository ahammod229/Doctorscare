import { db } from '@/lib/db'
import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'

export async function GET(req: Request) {
  const sessionUser = await getSessionUser(req)
  if (!sessionUser) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const patientId = searchParams.get('patientId')
  const doctorId = searchParams.get('doctorId')
  const status = searchParams.get('status')

  const where: any = {}
  if (sessionUser.role === 'PATIENT') {
    where.patientId = sessionUser.id
  } else if (sessionUser.role === 'DOCTOR') {
    if (!sessionUser.doctor) {
      return NextResponse.json({ error: 'Doctor profile not found' }, { status: 404 })
    }
    where.doctorId = sessionUser.doctor.id
  } else if (sessionUser.role === 'ADMIN') {
    if (patientId) where.patientId = patientId
    if (doctorId) where.doctorId = doctorId
  } else {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  if (status) where.status = status

  const appointments = await db.appointment.findMany({
    where,
    include: {
      patient: { select: { id: true, name: true, phone: true } },
      doctor: {
        include: {
          user: { select: { name: true } },
          department: { select: { name: true } },
        },
      },
      prescription: true,
      intakeBrief: true,
    },
    orderBy: { createdAt: 'desc' },
  })
  return NextResponse.json(appointments)
}
