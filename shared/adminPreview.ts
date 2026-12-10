import type { ProfileCompletionUserInput } from './profileCompletion';

export type AdminPreviewRole = 'none' | 'student' | 'guardian' | 'tutor';

export interface AdminPreviewState {
  previewRole: AdminPreviewRole;
  tutorVerified: boolean;
}

export const ADMIN_PREVIEW_SYNTHETIC_IDS = {
  student: '__admin_preview_student__',
  guardian: '__admin_preview_guardian__',
  tutor: '__admin_preview_tutor__',
} as const;

export const ADMIN_PREVIEW_BLOCKED_MESSAGE =
  'Preview Mode is read-only — live transactions and database mutations are disabled while previewing as Admin. Return to Admin Dashboard to perform real actions.';

/**
 * Strictly authorizes Admin Role Preview ONLY for authenticated Admin accounts.
 * Preview mode is a client-side UI simulation and NEVER alters Firestore roles or API authorization.
 */
export function canUseAdminPreview(user?: { role?: string | null; isBlocked?: boolean } | null): boolean {
  return Boolean(user && user.role === 'admin' && user.isBlocked !== true);
}

export function resolveSafeAdminPreviewRole(
  user?: { role?: string | null } | null,
  requestedRole?: AdminPreviewRole | string | null
): AdminPreviewRole {
  if (!canUseAdminPreview(user)) return 'none';
  if (
    requestedRole === 'student' ||
    requestedRole === 'guardian' ||
    requestedRole === 'tutor'
  ) {
    return requestedRole;
  }
  return 'none';
}

export function isAdminPreviewActive(
  user?: { role?: string | null } | null,
  previewRole?: AdminPreviewRole | null
): boolean {
  return resolveSafeAdminPreviewRole(user, previewRole) !== 'none';
}

export function getAdminPreviewLabel(previewRole: AdminPreviewRole): string {
  switch (previewRole) {
    case 'student':
      return 'Admin Preview — Student Panel';
    case 'guardian':
      return 'Admin Preview — Guardian Panel';
    case 'tutor':
      return 'Admin Preview — Tutor Panel';
    default:
      return 'Admin Dashboard';
  }
}

export function isSyntheticPreviewUserId(id?: string | null): boolean {
  if (!id) return false;
  return (
    id === ADMIN_PREVIEW_SYNTHETIC_IDS.student ||
    id === ADMIN_PREVIEW_SYNTHETIC_IDS.guardian ||
    id === ADMIN_PREVIEW_SYNTHETIC_IDS.tutor
  );
}

/**
 * Constructs a non-persisted synthetic visual profile so Admin can preview
 * Student, Guardian, or Tutor dashboards with real public/marketplace data
 * without impersonating any real user or leaking private user-owned records.
 */
export function buildAdminPreviewUser<T extends Record<string, any>>(
  adminUser: T | null | undefined,
  previewRole: AdminPreviewRole,
  options?: { tutorVerified?: boolean }
): (T & ProfileCompletionUserInput) | null {
  if (!adminUser || !canUseAdminPreview(adminUser as any)) return null;
  const safeRole = resolveSafeAdminPreviewRole(adminUser as any, previewRole);
  if (safeRole === 'none') return adminUser as T & ProfileCompletionUserInput;

  const baseName = adminUser.name ? `${adminUser.name} (Preview)` : 'Admin Preview';
  const tutorVerified = options?.tutorVerified !== false;

  if (safeRole === 'tutor') {
    return {
      ...adminUser,
      id: ADMIN_PREVIEW_SYNTHETIC_IDS.tutor,
      role: 'tutor',
      name: `${baseName} — Tutor`,
      phone: adminUser.phone || '01700000000',
      email: adminUser.email || 'preview-tutor@edutrack.local',
      university: 'University of Dhaka (Preview)',
      course: 'B.Sc. in Computer Science & Engineering',
      year: '4th Year',
      semester: '8th Semester',
      subjects: ['Physics', 'Mathematics', 'Higher Mathematics', 'ICT'],
      classes: ['Class 9', 'Class 10', 'HSC 1st Year', 'HSC 2nd Year'],
      district: 'Dhaka',
      thana: 'Dhanmondi',
      area: 'Dhanmondi',
      teachingAreas: ['Dhanmondi', 'Mohammadpur', 'Mirpur'],
      teachingMode: 'Home & Online',
      curriculum: 'NCTB Bangla & English Version',
      hourlyRate: 8000,
      daysPerWeek: 4,
      bio: 'Read-only Admin Preview tutor profile used to inspect tutor onboarding, verification badges, and live tuition circulars.',
      availabilitySlots: {
        Sat: ['Evening (4 PM - 7 PM)'],
        Mon: ['Evening (4 PM - 7 PM)'],
        Wed: ['Evening (4 PM - 7 PM)'],
      },
      isVerified: tutorVerified,
      verificationStatus: tutorVerified ? 'approved' : 'not_submitted',
      verificationMethod: tutorVerified ? 'manual_admin' : 'none',
      verifiedBy: tutorVerified ? String(adminUser.id || 'admin') : undefined,
      verifiedAt: tutorVerified ? new Date().toISOString() : undefined,
      nidStatus: undefined,
      academicStatus: undefined,
      nidFrontImg: undefined,
      nidBackImg: undefined,
      documents: [],
      isBlocked: false,
      isTrackingOn: false,
      balance: 0,
      rating: 4.9,
      totalRatings: 12,
      savedTuitions: [],
      profileCompletionPercentage: 100,
      showTour: false,
    } as T & ProfileCompletionUserInput;
  }

  if (safeRole === 'guardian') {
    return {
      ...adminUser,
      id: ADMIN_PREVIEW_SYNTHETIC_IDS.guardian,
      role: 'student',
      accountType: 'guardian',
      guardianRelationship: 'Parent / Guardian',
      activeStudentProfileId: '__admin_preview_child_1__',
      name: `${baseName} — Guardian`,
      studentName: 'Preview Student (Class 10)',
      phone: adminUser.phone || '01700000000',
      email: adminUser.email || 'preview-guardian@edutrack.local',
      school: 'Viqarunnisa Noon School & College (Preview)',
      studentClass: 'Class 10',
      curriculum: 'English Version',
      group: 'Science',
      subjects: ['Mathematics', 'Physics', 'Chemistry'],
      subject: 'Mathematics, Physics, Chemistry',
      district: 'Dhaka',
      thana: 'Dhanmondi',
      area: 'Dhanmondi',
      address: 'Dhanmondi, Dhaka',
      isVerified: true,
      isBlocked: false,
      isTrackingOn: false,
      balance: 0,
      savedTutors: [],
      profileCompletionPercentage: 100,
      showTour: false,
    } as T & ProfileCompletionUserInput;
  }

  return {
    ...adminUser,
    id: ADMIN_PREVIEW_SYNTHETIC_IDS.student,
    role: 'student',
    accountType: 'student',
    name: `${baseName} — Student`,
    phone: adminUser.phone || '01700000000',
    email: adminUser.email || 'preview-student@edutrack.local',
    school: 'Notre Dame College (Preview)',
    studentClass: 'HSC 1st Year',
    curriculum: 'Bangla Medium',
    group: 'Science',
    subjects: ['Physics', 'Higher Mathematics', 'Chemistry'],
    subject: 'Physics, Higher Mathematics, Chemistry',
    district: 'Dhaka',
    thana: 'Motijheel',
    area: 'Motijheel',
    address: 'Motijheel, Dhaka',
    isVerified: true,
    isBlocked: false,
    isTrackingOn: false,
    balance: 0,
    savedTutors: [],
    profileCompletionPercentage: 100,
    showTour: false,
  } as T & ProfileCompletionUserInput;
}

export function buildAdminPreviewGuardianChildProfiles(adminId = 'admin') {
  const now = new Date().toISOString();
  return [
    {
      id: '__admin_preview_child_1__',
      guardianId: ADMIN_PREVIEW_SYNTHETIC_IDS.guardian,
      studentName: 'Preview Student (Class 10)',
      studentClass: 'Class 10',
      school: 'Viqarunnisa Noon School & College (Preview)',
      curriculum: 'English Version',
      subjects: ['Mathematics', 'Physics', 'Chemistry'],
      district: 'Dhaka',
      thana: 'Dhanmondi',
      area: 'Dhanmondi',
      address: 'Dhanmondi, Dhaka',
      notes: `Read-only preview child profile (Admin ${adminId})`,
      createdAt: now,
      updatedAt: now,
    },
  ];
}
