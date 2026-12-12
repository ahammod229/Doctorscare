import { hash } from 'bcryptjs'
import { db } from '@/lib/db'
import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'

const SAFE_USER_SELECT = { id: true, name: true, email: true, phone: true, avatar: true }

export async function GET(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }
    const doctors = await db.doctor.findMany({
      include: { user: { select: SAFE_USER_SELECT }, department: true },
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json(doctors)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to fetch doctors' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const { name, email, password, phone, specialty, qualification, experience, fee, departmentId, availableDays, startTime, endTime } = await req.json()

    if (!name || !email || !password || !specialty || !departmentId) {
      return NextResponse.json({ error: 'name, email, password, specialty, and departmentId are required' }, { status: 400 })
    }

    const department = await db.department.findUnique({ where: { id: departmentId } })
    if (!department) {
      return NextResponse.json({ error: 'Department not found' }, { status: 404 })
    }

    const existing = await db.user.findUnique({ where: { email } })
    if (existing) {
      return NextResponse.json({ error: 'Email already registered' }, { status: 409 })
    }

    const hashedPassword = await hash(password, 10)

    const doctor = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name, email, password: hashedPassword, phone, role: 'DOCTOR' },
      })

      return tx.doctor.create({
        data: {
          userId: user.id,
          specialty,
          qualification,
          experience: experience || 0,
          bio: '',
          fee: fee || 0,
          departmentId,
          availableDays: availableDays || 'Mon,Tue,Wed,Thu,Fri',
          startTime: startTime || '09:00',
          endTime: endTime || '17:00',
        },
        include: { user: { select: SAFE_USER_SELECT }, department: true },
      })
    })

    return NextResponse.json(doctor, { status: 201 })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to create doctor' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const { doctorId, name, email, password, phone, specialty, qualification, experience, fee, departmentId, availableDays, startTime, endTime } = await req.json()

    if (!doctorId) {
      return NextResponse.json({ error: 'doctorId is required' }, { status: 400 })
    }

    const doctor = await db.doctor.findUnique({ where: { id: doctorId }, include: { user: true } })
    if (!doctor) {
      return NextResponse.json({ error: 'Doctor not found' }, { status: 404 })
    }

    let hashedPassword: string | undefined = undefined
    if (password && password.trim() !== '') {
      hashedPassword = await hash(password, 10)
    }

    const updated = await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: doctor.userId },
        data: {
          ...(name && { name }),
          ...(email && { email }),
          ...(hashedPassword && { password: hashedPassword }),
          ...(phone !== undefined && { phone }),
        },
      })

      return tx.doctor.update({
        where: { id: doctorId },
        data: {
          ...(specialty && { specialty }),
          ...(qualification !== undefined && { qualification }),
          ...(experience !== undefined && { experience }),
          ...(fee !== undefined && { fee }),
          ...(departmentId && { departmentId }),
          ...(availableDays && { availableDays }),
          ...(startTime && { startTime }),
          ...(endTime && { endTime }),
        },
        include: { user: { select: SAFE_USER_SELECT }, department: true },
      })
    })

    return NextResponse.json(updated)
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to update doctor' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  try {
    const sessionUser = await getSessionUser(req)
    if (!sessionUser || sessionUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    const { doctorId } = await req.json()

    if (!doctorId) {
      return NextResponse.json({ error: 'doctorId is required' }, { status: 400 })
    }

    const doctor = await db.doctor.findUnique({
      where: { id: doctorId },
      include: { _count: { select: { appointments: true } } },
    })
    if (!doctor) {
      return NextResponse.json({ error: 'Doctor not found' }, { status: 404 })
    }

    if (doctor._count.appointments > 0) {
      return NextResponse.json(
        { error: 'Cannot delete doctor with existing appointments. Cancel or reassign appointments first.' },
        { status: 400 }
      )
    }

    await db.$transaction(async (tx) => {
      await tx.doctor.delete({ where: { id: doctorId } })
      await tx.user.delete({ where: { id: doctor.userId } })
    })

    return NextResponse.json({ message: 'Doctor deleted successfully' })
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to delete doctor' }, { status: 500 })
  }
}
