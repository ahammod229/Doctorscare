import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth'

export async function GET(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const patientId = searchParams.get('patientId') || sessionUser.id

    if (sessionUser.role === 'PATIENT' && patientId !== sessionUser.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    if (sessionUser.role === 'DOCTOR') {
      if (!sessionUser.doctor) return NextResponse.json({ error: 'Doctor profile not found' }, { status: 403 })
      const hasApt = await db.appointment.findFirst({
        where: { doctorId: sessionUser.doctor.id, patientId },
        select: { id: true },
      })
      if (!hasApt) return NextResponse.json({ error: 'No appointment with this patient' }, { status: 403 })
    }

    const metrics = await db.healthMetric.findMany({
      where: { patientId },
      orderBy: { recordedAt: 'desc' },
      take: 40,
    })
    return NextResponse.json(metrics)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to fetch health metrics' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    }

    const { metricName, value, unit, referenceRange, status } = await req.json()
    if (!metricName || !value) {
      return NextResponse.json({ error: 'metricName and value are required' }, { status: 400 })
    }

    const metric = await db.healthMetric.create({
      data: {
        patientId: sessionUser.id,
        metricName: String(metricName).trim(),
        value: String(value).trim(),
        unit: unit ? String(unit).trim() : null,
        referenceRange: referenceRange ? String(referenceRange).trim() : null,
        status: status || 'NORMAL',
      },
    })

    return NextResponse.json(metric, { status: 201 })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to log health metric' }, { status: 500 })
  }
}
