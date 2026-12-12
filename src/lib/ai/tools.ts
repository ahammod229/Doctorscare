import { Type, type FunctionDeclaration } from '@google/genai'
import { hash } from 'bcryptjs'
import { db } from '@/lib/db'
import type { AuthenticatedUser } from '@/lib/auth'
import { getDhakaTodayInfo } from '@/lib/ai/system-prompt'

export interface UiAction {
  type: 'navigate' | 'refresh' | 'doctors' | 'slots' | 'appointments' | 'analytics' | 'select_doctor' | 'select_appointment'
  payload: any
}

export interface ToolExecutionContext {
  user: AuthenticatedUser | null
  uiActions: UiAction[]
  extraInlineParts: Array<{ inlineData: { mimeType: string; data: string }; label?: string }>
}

function generateTimeSlots(startTime: string, endTime: string): { startTime: string; endTime: string }[] {
  const slots: { startTime: string; endTime: string }[] = []
  const [startH, startM] = startTime.split(':').map(Number)
  const [endH, endM] = endTime.split(':').map(Number)
  let currentMinutes = startH * 60 + startM
  const endMinutes = endH * 60 + endM
  const slotDuration = 30

  while (currentMinutes + slotDuration <= endMinutes) {
    const sh = Math.floor(currentMinutes / 60)
    const sm = currentMinutes % 60
    const eh = Math.floor((currentMinutes + slotDuration) / 60)
    const em = (currentMinutes + slotDuration) % 60
    slots.push({
      startTime: `${String(sh).padStart(2, '0')}:${String(sm).padStart(2, '0')}`,
      endTime: `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`,
    })
    currentMinutes += slotDuration
  }
  return slots
}

function getDayNameForDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return dayNames[utcDate.getUTCDay()]
}

async function writeAuditLog(
  user: AuthenticatedUser | null,
  action: string,
  status: 'SUCCESS' | 'DENIED' | 'FAILED',
  targetId?: string,
  details?: unknown
) {
  try {
    await db.aiAuditLog.create({
      data: {
        userId: user?.id || null,
        userRole: user?.role || 'GUEST',
        action,
        targetId: targetId || null,
        details: details ? JSON.stringify(details).slice(0, 2000) : null,
        status,
      },
    })
  } catch {
    // Do not fail tool execution if audit write fails
  }
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) return null
  return { mimeType: match[1], data: match[2] }
}

// ==========================================
// Tool Declarations (Grouped by Role)
// ==========================================

const SHARED_TOOLS: FunctionDeclaration[] = [
  {
    name: 'list_departments',
    description: 'List all medical departments in Doctors Care with their descriptions and doctor counts.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'search_doctors',
    description: 'Search doctors by name, specialty, or department name/id. Returns verified doctor profiles, fees (in ৳), experience, qualifications, and available days.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Doctor name, specialty, or symptom keyword (e.g. Cardiology, Ayesha, heart, skin).' },
        departmentName: { type: Type.STRING, description: 'Optional exact or partial department name filter.' },
      },
    },
  },
  {
    name: 'get_available_slots',
    description: 'Check available 30-minute appointment slots for a specific doctor on a specific date (YYYY-MM-DD).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        doctorId: { type: Type.STRING, description: 'The Doctor ID (cuid).' },
        date: { type: Type.STRING, description: 'Date in YYYY-MM-DD format.' },
      },
      required: ['doctorId', 'date'],
    },
  },
  {
    name: 'navigate_to_view',
    description: 'Navigate the Doctors Care OS screen to a specific view authorized for the current user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        view: {
          type: Type.STRING,
          description:
            'Target view name: landing, login, register, browse-doctors, patient-dashboard, patient-profile, doctor-dashboard, admin-dashboard, admin-doctors, admin-departments, admin-appointments, admin-ai-settings',
        },
        doctorId: { type: Type.STRING, description: 'Optional doctorId when navigating to doctor-profile.' },
      },
      required: ['view'],
    },
  },
]

const PATIENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_my_appointments',
    description: 'Get the logged-in patient appointments, including doctor info, status, date, time slot, and prescriptions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'Optional filter: PENDING, CONFIRMED, COMPLETED, CANCELLED.' },
      },
    },
  },
  {
    name: 'book_appointment',
    description: 'Book an appointment for the logged-in patient with a doctor at an available date and time slot.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        doctorId: { type: Type.STRING, description: 'Doctor ID.' },
        date: { type: Type.STRING, description: 'Date in YYYY-MM-DD format.' },
        timeSlot: { type: Type.STRING, description: 'Start time e.g. 10:00 or 14:30.' },
        reason: { type: Type.STRING, description: 'Brief symptoms or reason for visit.' },
      },
      required: ['doctorId', 'date', 'timeSlot'],
    },
  },
  {
    name: 'cancel_my_appointment',
    description: 'Cancel one of the logged-in patient appointments (only PENDING or CONFIRMED) and free the time slot.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointmentId: { type: Type.STRING, description: 'Appointment ID to cancel.' },
      },
      required: ['appointmentId'],
    },
  },
  {
    name: 'list_my_documents',
    description: 'List the medical records/documents uploaded by the logged-in patient.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'analyze_my_document',
    description: 'Load and read a specific medical document (PDF or image) uploaded by the logged-in patient so you can explain or summarize it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        documentId: { type: Type.STRING, description: 'PatientDocument ID to inspect.' },
      },
      required: ['documentId'],
    },
  },
]

const DOCTOR_TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_doctor_schedule',
    description: 'Get appointments for the logged-in doctor. Optionally filter by date (YYYY-MM-DD) or status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Optional YYYY-MM-DD date filter.' },
        status: { type: Type.STRING, description: 'Optional status filter: PENDING, CONFIRMED, COMPLETED, CANCELLED.' },
      },
    },
  },
  {
    name: 'update_doctor_appointment_status',
    description: 'Confirm a PENDING appointment or mark a CONFIRMED appointment as COMPLETED for the logged-in doctor.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointmentId: { type: Type.STRING, description: 'Appointment ID.' },
        action: { type: Type.STRING, description: 'CONFIRM or COMPLETE or CANCEL.' },
      },
      required: ['appointmentId', 'action'],
    },
  },
  {
    name: 'get_patient_clinical_context',
    description: 'Fetch a patient past appointments, prescriptions, and uploaded medical documents for an appointment belonging to the logged-in doctor.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointmentId: { type: Type.STRING, description: 'Appointment ID belonging to this doctor.' },
        includeDocumentId: { type: Type.STRING, description: 'Optional specific PatientDocument ID to inspect visually with Gemini.' },
      },
      required: ['appointmentId'],
    },
  },
  {
    name: 'create_prescription',
    description: 'Create and save a digital prescription (Rx) for one of the logged-in doctor appointments.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointmentId: { type: Type.STRING, description: 'Appointment ID.' },
        diagnosis: { type: Type.STRING, description: 'Clinical diagnosis.' },
        medications: { type: Type.STRING, description: 'Medications list, one medication and dosage per line.' },
        instructions: { type: Type.STRING, description: 'Patient care instructions.' },
        followUpDate: { type: Type.STRING, description: 'Optional follow-up date in YYYY-MM-DD format.' },
      },
      required: ['appointmentId', 'diagnosis', 'medications'],
    },
  },
]

const ADMIN_TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_clinic_analytics',
    description: 'Get full clinic statistics: total patients, doctors, departments, appointments by status, today count, total revenue (৳), and top departments.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'list_all_appointments',
    description: 'List or filter all appointments across the clinic by status, date, or patient/doctor name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'Optional status: PENDING, CONFIRMED, COMPLETED, CANCELLED.' },
        date: { type: Type.STRING, description: 'Optional date YYYY-MM-DD.' },
        search: { type: Type.STRING, description: 'Optional patient or doctor name.' },
      },
    },
  },
  {
    name: 'admin_manage_appointment',
    description: 'Update any appointment status (CONFIRM, COMPLETE, CANCEL).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appointmentId: { type: Type.STRING, description: 'Appointment ID.' },
        action: { type: Type.STRING, description: 'CONFIRM, COMPLETE, or CANCEL.' },
      },
      required: ['appointmentId', 'action'],
    },
  },
  {
    name: 'admin_create_department',
    description: 'Create a new medical department in Doctors Care.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Department name.' },
        description: { type: Type.STRING, description: 'Short description.' },
        icon: { type: Type.STRING, description: 'Emoji icon e.g. 🦷, 🫀, 🏥.' },
      },
      required: ['name'],
    },
  },
  {
    name: 'admin_create_doctor',
    description: 'Create a new doctor user and profile under an existing department.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Full name e.g. Dr. Nusrat Jahan.' },
        email: { type: Type.STRING, description: 'Unique email.' },
        password: { type: Type.STRING, description: 'Initial login password (min 6 chars).' },
        phone: { type: Type.STRING, description: 'Phone number.' },
        specialty: { type: Type.STRING, description: 'Medical specialty.' },
        qualification: { type: Type.STRING, description: 'Degrees e.g. MBBS, FCPS.' },
        experience: { type: Type.NUMBER, description: 'Years of experience.' },
        fee: { type: Type.NUMBER, description: 'Consultation fee in BDT.' },
        departmentName: { type: Type.STRING, description: 'Department name or ID.' },
        availableDays: { type: Type.STRING, description: 'Comma-separated days e.g. Mon,Tue,Wed,Thu,Fri.' },
        startTime: { type: Type.STRING, description: 'Start time HH:MM e.g. 09:00.' },
        endTime: { type: Type.STRING, description: 'End time HH:MM e.g. 17:00.' },
      },
      required: ['name', 'email', 'password', 'specialty', 'departmentName'],
    },
  },
  {
    name: 'admin_update_doctor',
    description: 'Update an existing doctor fee, available days, schedule hours, qualification, or department.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        doctorId: { type: Type.STRING, description: 'Doctor ID to update.' },
        fee: { type: Type.NUMBER, description: 'New consultation fee in BDT.' },
        availableDays: { type: Type.STRING, description: 'Comma-separated days e.g. Mon,Wed,Fri.' },
        startTime: { type: Type.STRING, description: 'Start time HH:MM.' },
        endTime: { type: Type.STRING, description: 'End time HH:MM.' },
        specialty: { type: Type.STRING, description: 'Specialty.' },
        qualification: { type: Type.STRING, description: 'Qualification.' },
      },
      required: ['doctorId'],
    },
  },
]

export function getToolDeclarationsForRole(role: string): FunctionDeclaration[] {
  switch (role) {
    case 'PATIENT':
      return [...SHARED_TOOLS, ...PATIENT_TOOLS]
    case 'DOCTOR':
      return [...SHARED_TOOLS, ...DOCTOR_TOOLS]
    case 'ADMIN':
      return [...SHARED_TOOLS, ...ADMIN_TOOLS]
    default:
      return [...SHARED_TOOLS]
  }
}

// ==========================================
// Tool Executor (Strict Server-Side RBAC)
// ==========================================

export async function executeAiTool(
  name: string,
  rawArgs: Record<string, any> | undefined,
  ctx: ToolExecutionContext
): Promise<Record<string, any>> {
  const args = rawArgs || {}
  const user = ctx.user
  const role = user?.role || 'GUEST'

  try {
    switch (name) {
      case 'list_departments': {
        const depts = await db.department.findMany({
          include: { _count: { select: { doctors: true } } },
          orderBy: { name: 'asc' },
        })
        return {
          departments: depts.map((d) => ({
            id: d.id,
            name: d.name,
            description: d.description,
            icon: d.icon,
            doctorCount: d._count.doctors,
          })),
        }
      }

      case 'search_doctors': {
        const q = String(args.query || '').trim()
        const deptFilter = String(args.departmentName || '').trim()

        const doctors = await db.doctor.findMany({
          include: {
            user: { select: { id: true, name: true, email: true, phone: true } },
            department: { select: { id: true, name: true, icon: true } },
          },
          orderBy: { experience: 'desc' },
        })

        const filtered = doctors.filter((doc) => {
          const deptMatch =
            !deptFilter ||
            doc.department.name.toLowerCase().includes(deptFilter.toLowerCase()) ||
            doc.departmentId === deptFilter
          if (!deptMatch) return false
          if (!q) return true
          const hay = `${doc.user.name} ${doc.specialty} ${doc.qualification || ''} ${doc.department.name} ${doc.bio || ''}`.toLowerCase()
          return q
            .toLowerCase()
            .split(/\s+/)
            .some((token) => token && hay.includes(token))
        })

        const items = filtered.slice(0, 8).map((d) => ({
          doctorId: d.id,
          name: d.user.name,
          specialty: d.specialty,
          qualification: d.qualification,
          experienceYears: d.experience,
          feeBdt: d.fee,
          department: d.department.name,
          availableDays: d.availableDays,
          hours: `${d.startTime} - ${d.endTime}`,
        }))

        if (items.length > 0) {
          ctx.uiActions.push({ type: 'doctors', payload: items })
        }

        return { count: filtered.length, doctors: items }
      }

      case 'get_available_slots': {
        const doctorId = String(args.doctorId || '')
        const date = String(args.date || '')
        if (!doctorId || !date) return { error: 'doctorId and date are required' }

        const doctor = await db.doctor.findUnique({
          where: { id: doctorId },
          include: { user: { select: { name: true } } },
        })
        if (!doctor) return { error: 'Doctor not found' }

        const dayName = getDayNameForDate(date)
        const availableDays = doctor.availableDays.split(',').map((d) => d.trim())
        if (!availableDays.includes(dayName)) {
          return {
            doctorName: doctor.user.name,
            date,
            dayName,
            availableSlots: [],
            message: `${doctor.user.name} is not available on ${dayName}. Available days: ${doctor.availableDays}`,
          }
        }

        let slots = await db.doctorTimeSlot.findMany({
          where: { doctorId, date },
          orderBy: { startTime: 'asc' },
        })

        if (slots.length === 0) {
          const generated = generateTimeSlots(doctor.startTime, doctor.endTime)
          if (generated.length > 0) {
            await db.doctorTimeSlot.createMany({
              data: generated.map((s) => ({
                doctorId,
                date,
                startTime: s.startTime,
                endTime: s.endTime,
                isBooked: false,
              })),
            })
            slots = await db.doctorTimeSlot.findMany({
              where: { doctorId, date },
              orderBy: { startTime: 'asc' },
            })
          }
        }

        const bookedApts = await db.appointment.findMany({
          where: { doctorId, date, status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] } },
          select: { timeSlot: true },
        })
        const bookedSet = new Set(bookedApts.map((a) => a.timeSlot))
        const available = slots.filter((s) => !s.isBooked && !bookedSet.has(s.startTime)).map((s) => s.startTime)

        ctx.uiActions.push({
          type: 'slots',
          payload: { doctorId, doctorName: doctor.user.name, date, slots: available },
        })

        return { doctorId, doctorName: doctor.user.name, date, dayName, availableSlots: available }
      }

      case 'navigate_to_view': {
        const requested = String(args.view || 'landing')
        const allowedByRole: Record<string, string[]> = {
          GUEST: ['landing', 'login', 'register', 'browse-doctors', 'doctor-profile'],
          PATIENT: ['landing', 'browse-doctors', 'doctor-profile', 'patient-dashboard', 'patient-profile', 'appointment-detail'],
          DOCTOR: ['landing', 'doctor-dashboard', 'appointment-detail'],
          ADMIN: ['landing', 'admin-dashboard', 'admin-doctors', 'admin-departments', 'admin-appointments', 'admin-ai-settings', 'appointment-detail'],
        }
        const allowed = allowedByRole[role] || allowedByRole.GUEST
        if (!allowed.includes(requested)) {
          return { error: `View "${requested}" is not accessible for role ${role}` }
        }

        if (requested === 'doctor-profile' && args.doctorId) {
          const doc = await db.doctor.findUnique({
            where: { id: String(args.doctorId) },
            include: {
              user: { select: { id: true, name: true, email: true, phone: true, avatar: true } },
              department: true,
            },
          })
          if (doc) {
            ctx.uiActions.push({ type: 'select_doctor', payload: doc })
          }
        }

        ctx.uiActions.push({ type: 'navigate', payload: { view: requested } })
        return { navigated: true, view: requested }
      }

      // ===== PATIENT TOOLS =====
      case 'get_my_appointments': {
        if (!user || role !== 'PATIENT') return { error: 'Patient login required' }
        const status = args.status ? String(args.status) : undefined
        const appts = await db.appointment.findMany({
          where: { patientId: user.id, ...(status ? { status } : {}) },
          include: {
            doctor: {
              include: {
                user: { select: { name: true } },
                department: { select: { name: true } },
              },
            },
            prescription: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        })

        const items = appts.map((a) => ({
          id: a.id,
          doctorName: a.doctor.user.name,
          specialty: a.doctor.specialty,
          department: a.doctor.department.name,
          date: a.date,
          timeSlot: a.timeSlot,
          status: a.status,
          reason: a.reason,
          prescription: a.prescription
            ? {
                diagnosis: a.prescription.diagnosis,
                medications: a.prescription.medications,
                instructions: a.prescription.instructions,
                followUpDate: a.prescription.followUpDate,
              }
            : null,
        }))

        return { count: items.length, appointments: items }
      }

      case 'book_appointment': {
        if (!user || role !== 'PATIENT') {
          await writeAuditLog(user, 'BOOK_APPOINTMENT', 'DENIED', undefined, args)
          return { error: 'Patient login required to book an appointment' }
        }

        const doctorId = String(args.doctorId || '')
        const date = String(args.date || '')
        const timeSlot = String(args.timeSlot || '')
        const reason = String(args.reason || 'General consultation')

        if (!doctorId || !date || !timeSlot) {
          return { error: 'doctorId, date, and timeSlot are required' }
        }

        const { dateStr } = getDhakaTodayInfo()
        if (date < dateStr) {
          return { error: `Cannot book an appointment in the past (${date}). Today is ${dateStr}.` }
        }

        const doctor = await db.doctor.findUnique({
          where: { id: doctorId },
          include: { user: { select: { name: true } }, department: { select: { name: true } } },
        })
        if (!doctor) return { error: 'Doctor not found' }

        const dayName = getDayNameForDate(date)
        const availableDays = doctor.availableDays.split(',').map((d) => d.trim())
        if (!availableDays.includes(dayName)) {
          return { error: `${doctor.user.name} is not available on ${dayName} (${date}).` }
        }

        const booked = await db.$transaction(async (tx) => {
          const dup = await tx.appointment.findFirst({
            where: { doctorId, date, timeSlot, status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] } },
          })
          if (dup) throw new Error('SLOT_BOOKED')

          const slot = await tx.doctorTimeSlot.findFirst({ where: { doctorId, date, startTime: timeSlot } })
          if (slot?.isBooked) throw new Error('SLOT_BOOKED')
          if (slot) {
            await tx.doctorTimeSlot.update({ where: { id: slot.id }, data: { isBooked: true } })
          }

          return tx.appointment.create({
            data: { patientId: user.id, doctorId, date, timeSlot, reason, status: 'PENDING' },
          })
        })

        await writeAuditLog(user, 'BOOK_APPOINTMENT', 'SUCCESS', booked.id, { doctorId, date, timeSlot })
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['appointments'] } })

        return {
          booked: true,
          appointmentId: booked.id,
          doctorName: doctor.user.name,
          department: doctor.department.name,
          feeBdt: doctor.fee,
          date,
          timeSlot,
          status: 'PENDING',
        }
      }

      case 'cancel_my_appointment': {
        if (!user || role !== 'PATIENT') {
          await writeAuditLog(user, 'CANCEL_APPOINTMENT', 'DENIED', args.appointmentId)
          return { error: 'Patient login required' }
        }
        const appointmentId = String(args.appointmentId || '')
        const apt = await db.appointment.findUnique({ where: { id: appointmentId } })
        if (!apt || apt.patientId !== user.id) {
          return { error: 'Appointment not found for your account' }
        }
        if (apt.status === 'CANCELLED' || apt.status === 'COMPLETED') {
          return { error: `Cannot cancel an appointment with status ${apt.status}` }
        }

        await db.$transaction(async (tx) => {
          const slot = await tx.doctorTimeSlot.findFirst({
            where: { doctorId: apt.doctorId, date: apt.date, startTime: apt.timeSlot, isBooked: true },
          })
          if (slot) await tx.doctorTimeSlot.update({ where: { id: slot.id }, data: { isBooked: false } })
          await tx.appointment.update({ where: { id: appointmentId }, data: { status: 'CANCELLED' } })
        })

        await writeAuditLog(user, 'CANCEL_APPOINTMENT', 'SUCCESS', appointmentId)
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['appointments'] } })
        return { cancelled: true, appointmentId }
      }

      case 'list_my_documents': {
        if (!user || role !== 'PATIENT') return { error: 'Patient login required' }
        const docs = await db.patientDocument.findMany({
          where: { patientId: user.id },
          select: {
            id: true,
            title: true,
            fileType: true,
            sourceMode: true,
            createdAt: true,
            analysis: {
              select: {
                documentType: true,
                riskLevel: true,
                patientSummary: true,
                abnormalFlags: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        })
        return { count: docs.length, documents: docs }
      }

      case 'analyze_my_document': {
        if (!user || role !== 'PATIENT') return { error: 'Patient login required' }
        const docId = String(args.documentId || '')
        const doc = await db.patientDocument.findUnique({
          where: { id: docId },
          include: { analysis: true },
        })
        if (!doc || doc.patientId !== user.id) return { error: 'Document not found' }

        if (doc.rawText) {
          return {
            title: doc.title,
            sourceMode: doc.sourceMode,
            rawText: doc.rawText,
            existingAnalysis: doc.analysis,
          }
        }
        const parsed = parseDataUrl(doc.fileData)
        if (!parsed) {
          return { id: doc.id, title: doc.title, fileType: doc.fileType, existingAnalysis: doc.analysis }
        }
        ctx.extraInlineParts.push({ inlineData: parsed, label: doc.title })
        return { loadedForInspection: true, title: doc.title, fileType: doc.fileType, existingAnalysis: doc.analysis }
      }

      // ===== DOCTOR TOOLS =====
      case 'get_doctor_schedule': {
        if (!user || role !== 'DOCTOR' || !user.doctor) return { error: 'Doctor login required' }
        const where: any = { doctorId: user.doctor.id }
        if (args.date) where.date = String(args.date)
        if (args.status) where.status = String(args.status)

        const appts = await db.appointment.findMany({
          where,
          include: {
            patient: { select: { id: true, name: true, phone: true } },
            prescription: true,
          },
          orderBy: [{ date: 'asc' }, { timeSlot: 'asc' }],
          take: 30,
        })

        return {
          count: appts.length,
          appointments: appts.map((a) => ({
            id: a.id,
            patientId: a.patientId,
            patientName: a.patient.name,
            patientPhone: a.patient.phone,
            date: a.date,
            timeSlot: a.timeSlot,
            status: a.status,
            reason: a.reason,
            hasPrescription: Boolean(a.prescription),
          })),
        }
      }

      case 'update_doctor_appointment_status': {
        if (!user || role !== 'DOCTOR' || !user.doctor) {
          await writeAuditLog(user, 'DOCTOR_UPDATE_APPT', 'DENIED', args.appointmentId)
          return { error: 'Doctor login required' }
        }
        const appointmentId = String(args.appointmentId || '')
        const action = String(args.action || '').toUpperCase()
        const apt = await db.appointment.findUnique({ where: { id: appointmentId } })
        if (!apt || apt.doctorId !== user.doctor.id) {
          return { error: 'Appointment not found in your schedule' }
        }

        if (action === 'CONFIRM') {
          if (apt.status !== 'PENDING') return { error: `Cannot confirm appointment in status ${apt.status}` }
          await db.appointment.update({ where: { id: appointmentId }, data: { status: 'CONFIRMED' } })
        } else if (action === 'COMPLETE') {
          if (apt.status === 'CANCELLED' || apt.status === 'COMPLETED') {
            return { error: `Cannot complete appointment in status ${apt.status}` }
          }
          await db.appointment.update({ where: { id: appointmentId }, data: { status: 'COMPLETED' } })
        } else if (action === 'CANCEL') {
          if (apt.status === 'COMPLETED' || apt.status === 'CANCELLED') {
            return { error: `Cannot cancel appointment in status ${apt.status}` }
          }
          await db.$transaction(async (tx) => {
            const slot = await tx.doctorTimeSlot.findFirst({
              where: { doctorId: apt.doctorId, date: apt.date, startTime: apt.timeSlot, isBooked: true },
            })
            if (slot) await tx.doctorTimeSlot.update({ where: { id: slot.id }, data: { isBooked: false } })
            await tx.appointment.update({ where: { id: appointmentId }, data: { status: 'CANCELLED' } })
          })
        } else {
          return { error: 'Invalid action. Use CONFIRM, COMPLETE, or CANCEL.' }
        }

        await writeAuditLog(user, `DOCTOR_${action}_APPOINTMENT`, 'SUCCESS', appointmentId)
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['appointments'] } })
        return { success: true, appointmentId, newStatus: action === 'CONFIRM' ? 'CONFIRMED' : action === 'COMPLETE' ? 'COMPLETED' : 'CANCELLED' }
      }

      case 'get_patient_clinical_context': {
        if (!user || role !== 'DOCTOR' || !user.doctor) return { error: 'Doctor login required' }
        const appointmentId = String(args.appointmentId || '')
        const apt = await db.appointment.findUnique({
          where: { id: appointmentId },
          include: {
            patient: { select: { id: true, name: true, phone: true } },
            prescription: true,
          },
        })
        if (!apt || apt.doctorId !== user.doctor.id) {
          return { error: 'Appointment not found for this doctor' }
        }

        const [pastPrescriptions, documents, metrics] = await Promise.all([
          db.prescription.findMany({
            where: { patientId: apt.patientId },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: { id: true, diagnosis: true, medications: true, instructions: true, createdAt: true },
          }),
          db.patientDocument.findMany({
            where: { patientId: apt.patientId },
            orderBy: { createdAt: 'desc' },
            include: { analysis: true },
          }),
          db.healthMetric.findMany({
            where: { patientId: apt.patientId },
            orderBy: { recordedAt: 'desc' },
            take: 15,
          }),
        ])

        if (args.includeDocumentId) {
          const targetDoc = documents.find((d) => d.id === String(args.includeDocumentId))
          if (targetDoc) {
            const parsed = parseDataUrl(targetDoc.fileData)
            if (parsed) ctx.extraInlineParts.push({ inlineData: parsed, label: targetDoc.title })
          }
        }

        return {
          appointment: {
            id: apt.id,
            date: apt.date,
            timeSlot: apt.timeSlot,
            status: apt.status,
            reason: apt.reason,
          },
          patient: apt.patient,
          currentPrescription: apt.prescription,
          pastPrescriptions,
          healthMetrics: metrics,
          uploadedDocuments: documents.map((d) => ({
            id: d.id,
            title: d.title,
            fileType: d.fileType,
            sourceMode: d.sourceMode,
            rawText: d.rawText ? d.rawText.slice(0, 1200) : null,
            aiAnalysis: d.analysis,
            createdAt: d.createdAt,
          })),
        }
      }

      case 'create_prescription': {
        if (!user || role !== 'DOCTOR' || !user.doctor) {
          await writeAuditLog(user, 'CREATE_PRESCRIPTION', 'DENIED', args.appointmentId)
          return { error: 'Doctor login required' }
        }
        const appointmentId = String(args.appointmentId || '')
        const diagnosis = String(args.diagnosis || '').trim()
        const medications = String(args.medications || '').trim()
        const instructions = args.instructions ? String(args.instructions) : null
        const followUpDate = args.followUpDate ? String(args.followUpDate) : null

        if (!appointmentId || !diagnosis || !medications) {
          return { error: 'appointmentId, diagnosis, and medications are required' }
        }

        const apt = await db.appointment.findUnique({ where: { id: appointmentId } })
        if (!apt || apt.doctorId !== user.doctor.id) {
          return { error: 'Appointment not found for this doctor' }
        }
        if (apt.status === 'CANCELLED') {
          return { error: 'Cannot write prescription for a cancelled appointment' }
        }

        const existing = await db.prescription.findUnique({ where: { appointmentId } })
        if (existing) {
          return { error: 'A prescription already exists for this appointment' }
        }

        const rx = await db.prescription.create({
          data: {
            appointmentId,
            doctorId: user.id,
            patientId: apt.patientId,
            diagnosis,
            medications,
            instructions,
            followUpDate,
          },
        })

        await writeAuditLog(user, 'CREATE_PRESCRIPTION', 'SUCCESS', rx.id, { appointmentId, diagnosis })
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['appointments'] } })
        return { created: true, prescriptionId: rx.id, appointmentId, diagnosis }
      }

      // ===== ADMIN TOOLS =====
      case 'get_clinic_analytics': {
        if (!user || role !== 'ADMIN') return { error: 'Admin access required' }
        const { dateStr } = getDhakaTodayInfo()
        const [
          totalPatients,
          totalDoctors,
          totalDepartments,
          totalAppointments,
          todayAppointments,
          pending,
          confirmed,
          completed,
          cancelled,
          completedApts,
          departments,
        ] = await Promise.all([
          db.user.count({ where: { role: 'PATIENT' } }),
          db.doctor.count(),
          db.department.count(),
          db.appointment.count(),
          db.appointment.count({ where: { date: dateStr } }),
          db.appointment.count({ where: { status: 'PENDING' } }),
          db.appointment.count({ where: { status: 'CONFIRMED' } }),
          db.appointment.count({ where: { status: 'COMPLETED' } }),
          db.appointment.count({ where: { status: 'CANCELLED' } }),
          db.appointment.findMany({
            where: { status: 'COMPLETED' },
            include: { doctor: { select: { fee: true } } },
          }),
          db.department.findMany({
            include: { _count: { select: { doctors: true } } },
            orderBy: { name: 'asc' },
          }),
        ])

        const totalRevenueBdt = completedApts.reduce((sum, a) => sum + a.doctor.fee, 0)
        return {
          todayDate: dateStr,
          totalPatients,
          totalDoctors,
          totalDepartments,
          totalAppointments,
          todayAppointments,
          statusBreakdown: { pending, confirmed, completed, cancelled },
          totalRevenueBdt,
          departments: departments.map((d) => ({ name: d.name, doctors: d._count.doctors })),
        }
      }

      case 'list_all_appointments': {
        if (!user || role !== 'ADMIN') return { error: 'Admin access required' }
        const where: any = {}
        if (args.status) where.status = String(args.status)
        if (args.date) where.date = String(args.date)

        const appts = await db.appointment.findMany({
          where,
          include: {
            patient: { select: { name: true, phone: true } },
            doctor: { include: { user: { select: { name: true } }, department: { select: { name: true } } } },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        })

        const search = String(args.search || '').trim().toLowerCase()
        const filtered = search
          ? appts.filter(
              (a) =>
                a.patient.name.toLowerCase().includes(search) ||
                a.doctor.user.name.toLowerCase().includes(search)
            )
          : appts

        return {
          count: filtered.length,
          appointments: filtered.map((a) => ({
            id: a.id,
            patientName: a.patient.name,
            doctorName: a.doctor.user.name,
            department: a.doctor.department.name,
            date: a.date,
            timeSlot: a.timeSlot,
            status: a.status,
            reason: a.reason,
          })),
        }
      }

      case 'admin_manage_appointment': {
        if (!user || role !== 'ADMIN') {
          await writeAuditLog(user, 'ADMIN_MANAGE_APPT', 'DENIED', args.appointmentId)
          return { error: 'Admin access required' }
        }
        const appointmentId = String(args.appointmentId || '')
        const action = String(args.action || '').toUpperCase()
        const apt = await db.appointment.findUnique({ where: { id: appointmentId } })
        if (!apt) return { error: 'Appointment not found' }

        const nextStatus = action === 'CONFIRM' ? 'CONFIRMED' : action === 'COMPLETE' ? 'COMPLETED' : action === 'CANCEL' ? 'CANCELLED' : null
        if (!nextStatus) return { error: 'Invalid action. Use CONFIRM, COMPLETE, or CANCEL.' }

        if (nextStatus === 'CANCELLED') {
          await db.$transaction(async (tx) => {
            const slot = await tx.doctorTimeSlot.findFirst({
              where: { doctorId: apt.doctorId, date: apt.date, startTime: apt.timeSlot, isBooked: true },
            })
            if (slot) await tx.doctorTimeSlot.update({ where: { id: slot.id }, data: { isBooked: false } })
            await tx.appointment.update({ where: { id: appointmentId }, data: { status: 'CANCELLED' } })
          })
        } else {
          await db.appointment.update({ where: { id: appointmentId }, data: { status: nextStatus } })
        }

        await writeAuditLog(user, `ADMIN_${action}_APPOINTMENT`, 'SUCCESS', appointmentId)
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['appointments', 'stats'] } })
        return { updated: true, appointmentId, status: nextStatus }
      }

      case 'admin_create_department': {
        if (!user || role !== 'ADMIN') {
          await writeAuditLog(user, 'CREATE_DEPARTMENT', 'DENIED', undefined, args)
          return { error: 'Admin access required' }
        }
        const deptName = String(args.name || '').trim()
        if (!deptName) return { error: 'Department name is required' }
        const exists = await db.department.findUnique({ where: { name: deptName } })
        if (exists) return { error: `Department "${deptName}" already exists` }

        const dept = await db.department.create({
          data: {
            name: deptName,
            description: args.description ? String(args.description) : null,
            icon: args.icon ? String(args.icon) : '🏥',
          },
        })
        await writeAuditLog(user, 'CREATE_DEPARTMENT', 'SUCCESS', dept.id, { name: deptName })
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['departments', 'stats'] } })
        return { created: true, department: dept }
      }

      case 'admin_create_doctor': {
        if (!user || role !== 'ADMIN') {
          await writeAuditLog(user, 'CREATE_DOCTOR', 'DENIED', undefined, { email: args.email })
          return { error: 'Admin access required' }
        }
        const docName = String(args.name || '').trim()
        const email = String(args.email || '').trim()
        const password = String(args.password || '')
        const specialty = String(args.specialty || '').trim()
        const deptInput = String(args.departmentName || '').trim()

        if (!docName || !email || password.length < 6 || !specialty || !deptInput) {
          return { error: 'name, email, password (min 6 chars), specialty, and departmentName are required' }
        }

        const dept = await db.department.findFirst({
          where: {
            OR: [{ id: deptInput }, { name: { equals: deptInput, mode: 'insensitive' } }],
          },
        })
        if (!dept) return { error: `Department "${deptInput}" not found` }

        const existingUser = await db.user.findUnique({ where: { email } })
        if (existingUser) return { error: `Email "${email}" is already registered` }

        const hashedPassword = await hash(password, 10)
        const created = await db.$transaction(async (tx) => {
          const newUser = await tx.user.create({
            data: {
              name: docName,
              email,
              password: hashedPassword,
              phone: args.phone ? String(args.phone) : null,
              role: 'DOCTOR',
            },
          })
          return tx.doctor.create({
            data: {
              userId: newUser.id,
              specialty,
              qualification: args.qualification ? String(args.qualification) : null,
              experience: Number(args.experience) || 0,
              fee: Number(args.fee) || 500,
              departmentId: dept.id,
              availableDays: args.availableDays ? String(args.availableDays) : 'Mon,Tue,Wed,Thu,Fri',
              startTime: args.startTime ? String(args.startTime) : '09:00',
              endTime: args.endTime ? String(args.endTime) : '17:00',
            },
            include: { user: { select: { name: true, email: true } }, department: { select: { name: true } } },
          })
        })

        await writeAuditLog(user, 'CREATE_DOCTOR', 'SUCCESS', created.id, { name: docName, department: dept.name })
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['doctors', 'departments', 'stats'] } })
        return {
          created: true,
          doctorId: created.id,
          name: created.user.name,
          email: created.user.email,
          department: created.department.name,
          feeBdt: created.fee,
        }
      }

      case 'admin_update_doctor': {
        if (!user || role !== 'ADMIN') {
          await writeAuditLog(user, 'UPDATE_DOCTOR', 'DENIED', args.doctorId)
          return { error: 'Admin access required' }
        }
        const doctorId = String(args.doctorId || '')
        const existing = await db.doctor.findUnique({ where: { id: doctorId } })
        if (!existing) return { error: 'Doctor not found' }

        const updated = await db.doctor.update({
          where: { id: doctorId },
          data: {
            ...(args.fee !== undefined ? { fee: Number(args.fee) } : {}),
            ...(args.availableDays ? { availableDays: String(args.availableDays) } : {}),
            ...(args.startTime ? { startTime: String(args.startTime) } : {}),
            ...(args.endTime ? { endTime: String(args.endTime) } : {}),
            ...(args.specialty ? { specialty: String(args.specialty) } : {}),
            ...(args.qualification !== undefined ? { qualification: String(args.qualification) } : {}),
          },
          include: { user: { select: { name: true } }, department: { select: { name: true } } },
        })

        await writeAuditLog(user, 'UPDATE_DOCTOR', 'SUCCESS', doctorId, args)
        ctx.uiActions.push({ type: 'refresh', payload: { targets: ['doctors'] } })
        return { updated: true, doctorId, name: updated.user.name, feeBdt: updated.fee, availableDays: updated.availableDays }
      }

      default:
        return { error: `Unknown tool: ${name}` }
    }
  } catch (err: any) {
    if (err?.message === 'SLOT_BOOKED') {
      return { error: 'This time slot is already booked' }
    }
    return { error: err?.message || 'Tool execution error' }
  }
}
