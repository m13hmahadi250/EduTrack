export type BookingStatusType =
  | 'scheduled'
  | 'active'
  | 'completed'
  | 'cancelled'
  | 'proposed_by_tutor'
  | 'requested_by_student'
  | 'rejected';

export interface ViewerContext {
  id: string;
  role: 'student' | 'tutor' | 'admin';
}

export interface SessionSummary {
  id?: string;
  studentId: string;
  tutorId: string;
  status: BookingStatusType | string;
}

export interface TutorPrivacySettings {
  hidePhotoFromPublic?: boolean;
  hideExpectedSalaryPublic?: boolean;
  hideFromSearch?: boolean;
}

export const CONFIRMED_CONTACT_STATUSES: ReadonlySet<string> = new Set([
  'scheduled',
  'active',
  'completed',
]);

export const CONFIRMED_PHOTO_STATUSES: ReadonlySet<string> = CONFIRMED_CONTACT_STATUSES;

export const PENDING_OR_ACTIVE_BOOKING_STATUSES: ReadonlySet<string> = new Set([
  'requested_by_student',
  'proposed_by_tutor',
  'scheduled',
  'active',
]);

const PERMANENT_RESTRICTED_KEYS = [
  'nidNumber',
  'nidFrontImg',
  'nidBackImg',
  'documents',
  'balance',
  'fcmToken',
  'password',
  'birthDate',
] as const;

const OWNER_ADMIN_ONLY_MEDIA_KEYS = [
  'profilePhotoKey',
  'privatePhotoUrl',
  'privatePhotoKey',
] as const;

const CONTACT_CHANNEL_KEYS = [
  'phone',
  'whatsappNumber',
  'email',
  'address',
] as const;

/**
 * Determines whether a viewer is permitted to view a tutor's real photograph.
 * Allowed ONLY when:
 * - Viewer is Admin
 * - Viewer is the Tutor owner themselves
 * - Viewer is a Student/Guardian with a confirmed tuition booking ('scheduled' | 'active' | 'completed')
 */
export function canViewTutorPhoto(
  viewer: ViewerContext | null | undefined,
  tutorId: string,
  sessions: SessionSummary[] = []
): boolean {
  if (!viewer || !tutorId) return false;
  if (viewer.role === 'admin') return true;
  if (viewer.id === tutorId) return true;
  if (viewer.role === 'student') {
    return sessions.some(
      (s) =>
        s.studentId === viewer.id &&
        s.tutorId === tutorId &&
        CONFIRMED_PHOTO_STATUSES.has(s.status)
    );
  }
  return false;
}

export function getAuthorizedTutorPhotoUrl(
  tutorId: string,
  version?: string | number | null
): string {
  const base = `/api/media/tutor-photo/${encodeURIComponent(tutorId)}`;
  if (version !== undefined && version !== null && String(version).trim() !== '') {
    return `${base}?v=${encodeURIComponent(String(version).trim())}`;
  }
  return base;
}

export function resolveTutorHasProfilePhoto(rawTutor: Record<string, any> | null | undefined): boolean {
  if (!rawTutor || typeof rawTutor !== 'object') return false;
  if (rawTutor.hasProfilePhoto === true) return true;
  const candidate = rawTutor.profileImage;
  if (typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  const lower = trimmed.toLowerCase();
  return Boolean(trimmed && lower !== 'null' && lower !== 'undefined' && lower !== 'none' && lower !== 'n/a');
}

/**
 * Determines whether a viewer is permitted to access unlocked tutor contact details
 * (phone, whatsappNumber, email, address).
 * Allowed ONLY when:
 * - Viewer is Admin
 * - Viewer is the Tutor owner themselves
 * - Viewer is a Student with at least one confirmed session ('scheduled' | 'active' | 'completed') with this tutor
 */
export function canUnlockTutorContact(
  viewer: ViewerContext | null | undefined,
  tutorId: string,
  sessions: SessionSummary[] = []
): boolean {
  if (!viewer || !tutorId) return false;
  if (viewer.role === 'admin') return true;
  if (viewer.id === tutorId) return true;
  if (viewer.role === 'student') {
    return sessions.some(
      (s) =>
        s.studentId === viewer.id &&
        s.tutorId === tutorId &&
        CONFIRMED_CONTACT_STATUSES.has(s.status)
    );
  }
  return false;
}

/**
 * Finds the most relevant booking/session status between a student viewer and a tutor.
 */
export function getViewerTutorBookingStatus(
  viewer: ViewerContext | null | undefined,
  tutorId: string,
  sessions: SessionSummary[] = []
): SessionSummary | null {
  if (!viewer || viewer.role !== 'student' || !tutorId) return null;
  const matching = sessions.filter(
    (s) => s.studentId === viewer.id && s.tutorId === tutorId
  );
  if (matching.length === 0) return null;

  const priority = [
    'active',
    'scheduled',
    'requested_by_student',
    'proposed_by_tutor',
    'completed',
    'rejected',
    'cancelled',
  ];

  for (const st of priority) {
    const found = matching.find((s) => s.status === st);
    if (found) return found;
  }
  return matching[0];
}

/**
 * Prevents duplicate pending/active booking requests between the same student and tutor.
 */
export const LIVE_TRACKING_STATUSES = new Set<SessionSummary['status']>(['active', 'scheduled']);

export function canViewTutorLiveLocation(
  viewer: ViewerContext | null | undefined,
  tutorId: string,
  sessions: SessionSummary[] = [],
  isTrackingOn?: boolean
): boolean {
  if (!viewer || !tutorId) return false;
  if (viewer.role === 'admin') return true;
  if (viewer.id === tutorId) return true;
  if (isTrackingOn === false) return false;
  return sessions.some(
    (s) =>
      s.studentId === viewer.id &&
      s.tutorId === tutorId &&
      LIVE_TRACKING_STATUSES.has(s.status)
  );
}

export function hasActiveOrPendingBooking<T extends SessionSummary>(
  studentId: string,
  tutorId: string,
  sessions: T[] = []
): T | null {
  if (!studentId || !tutorId) return null;
  return (
    sessions.find(
      (s) =>
        s.studentId === studentId &&
        s.tutorId === tutorId &&
        PENDING_OR_ACTIVE_BOOKING_STATUSES.has(s.status)
    ) || null
  );
}

/**
 * Strips sensitive/restricted fields BEFORE any tutor record is placed into React state or API responses.
 * - NID numbers, NID images, academic documents, balances, FCM tokens, DOB, and passwords are ALWAYS stripped
 *   unless viewer is Admin or the Tutor owner (confirmed tuition NEVER unlocks verification documents).
 * - Direct contact channels (phone, whatsappNumber, email, address) are stripped unless `canUnlockTutorContact` is true.
 * - Real tutor profile photos and raw R2 URLs are ALWAYS stripped for guests and unconfirmed students.
 *   Confirmed students receive only the authenticated proxy endpoint `/api/media/tutor-photo/:tutorId` when a photo exists.
 */
export function sanitizeTutorProfileForViewer<T extends Record<string, any>>(
  rawTutor: T | null | undefined,
  viewer: ViewerContext | null | undefined,
  sessions: SessionSummary[] = []
): {
  tutor: (T & { hasProfilePhoto: boolean; photoUnlocked: boolean }) | null;
  contactUnlocked: boolean;
  photoUnlocked: boolean;
  bookingSession: SessionSummary | null;
} {
  if (!rawTutor) {
    return { tutor: null, contactUnlocked: false, photoUnlocked: false, bookingSession: null };
  }

  const tutorId = String(rawTutor.id || '');
  const isOwnerOrAdmin = Boolean(
    viewer && (viewer.role === 'admin' || viewer.id === tutorId)
  );
  const contactUnlocked = canUnlockTutorContact(viewer, tutorId, sessions);
  const photoUnlocked = canViewTutorPhoto(viewer, tutorId, sessions);
  const hasProfilePhoto = resolveTutorHasProfilePhoto(rawTutor);
  const bookingSession = getViewerTutorBookingStatus(viewer, tutorId, sessions);
  const privacy: TutorPrivacySettings = rawTutor.privacySettings || {};

  const sanitized: Record<string, any> = { ...rawTutor };

  // Permanently strip sensitive identity/financial docs for anyone except owner/admin
  if (!isOwnerOrAdmin) {
    for (const key of PERMANENT_RESTRICTED_KEYS) {
      delete sanitized[key];
    }
    for (const key of OWNER_ADMIN_ONLY_MEDIA_KEYS) {
      delete sanitized[key];
    }
    // Strip fine-grained GPS coordinates unless viewer has an active/scheduled session while live tracking is enabled
    const liveLocationUnlocked = canViewTutorLiveLocation(
      viewer,
      tutorId,
      sessions,
      rawTutor.isTrackingOn
    );
    if (!liveLocationUnlocked) {
      delete sanitized.location;
      delete sanitized.lastLocation;
    }
  }

  // Strip direct contact channels unless unlocked via confirmed booking / owner / admin
  if (!contactUnlocked) {
    for (const key of CONTACT_CHANNEL_KEYS) {
      delete sanitized[key];
    }
  }

  // Enforce strict photo privacy for all public/guest and unconfirmed viewers
  sanitized.hasProfilePhoto = hasProfilePhoto;
  sanitized.photoUnlocked = photoUnlocked;

  if (!photoUnlocked) {
    delete sanitized.profileImage;
    delete sanitized.avatarUrl;
    delete sanitized.photoUrl;
    delete sanitized.img;
  } else if (!isOwnerOrAdmin) {
    // Confirmed student/guardian: never expose raw R2 URL directly in state; route through authenticated proxy
    delete sanitized.avatarUrl;
    delete sanitized.photoUrl;
    delete sanitized.img;
    if (hasProfilePhoto && tutorId) {
      sanitized.profileImage = getAuthorizedTutorPhotoUrl(tutorId, rawTutor.photoVersion);
    } else {
      delete sanitized.profileImage;
    }
  }

  // Enforce tutor-controlled expected salary privacy for public/guest viewers
  if (!isOwnerOrAdmin && !contactUnlocked) {
    if (privacy.hideExpectedSalaryPublic && !viewer) {
      delete sanitized.hourlyRate;
      delete sanitized.expectedSalary;
    }
  }

  return {
    tutor: sanitized as T & { hasProfilePhoto: boolean; photoUnlocked: boolean },
    contactUnlocked,
    photoUnlocked,
    bookingSession,
  };
}

/**
 * Explicit allowlist projection for unauthenticated/public tutor API responses.
 * Unlike denylist stripping, this guarantees no private contact details, identity
 * documents, private photos, financial fields, GPS coordinates, or internal admin
 * notes can EVER be serialized over the network to guests or unconfirmed users.
 */
export function pickPublicTutorFields(
  rawTutor: Record<string, any> | null | undefined,
  explicitId?: string
): Record<string, any> | null {
  if (!rawTutor || typeof rawTutor !== 'object') return null;
  const id = String(explicitId || rawTutor.id || '').trim();
  if (!id) return null;

  const rawPrivacy: TutorPrivacySettings =
    rawTutor.privacySettings && typeof rawTutor.privacySettings === 'object'
      ? rawTutor.privacySettings
      : {};

  const hideFeePublic = Boolean(rawPrivacy.hideExpectedSalaryPublic);
  const safePrivacy: TutorPrivacySettings = {
    hideFromSearch: Boolean(rawPrivacy.hideFromSearch),
    hideExpectedSalaryPublic: hideFeePublic,
  };

  const out: Record<string, any> = {
    id,
    role: 'tutor',
    name: typeof rawTutor.name === 'string' ? rawTutor.name.trim() : 'Verified Tutor',
    isVerified: Boolean(rawTutor.isVerified === true),
    hasProfilePhoto: resolveTutorHasProfilePhoto(rawTutor),
    photoUnlocked: false,
    privacySettings: safePrivacy,
  };

  const optionalScalarKeys = [
    'verified',
    'isApproved',
    'verificationMethod',
    'verificationStatus',
    'gender',
    'university',
    'college',
    'department',
    'degree',
    'course',
    'year',
    'bio',
    'area',
    'thana',
    'district',
    'teachingMode',
    'mode',
    'curriculum',
    'medium',
    'daysPerWeek',
    'experience',
    'experienceYears',
    'rating',
    'totalRatings',
    'isOnline',
    'availability',
    'showOnHomePage',
    'profileCompletionPercentage',
    'photoVersion',
    'createdAt',
    'updatedAt',
    'subject',
    'studentClass',
  ] as const;

  for (const key of optionalScalarKeys) {
    if (rawTutor[key] !== undefined && rawTutor[key] !== null) {
      out[key] = rawTutor[key];
    }
  }

  const optionalCollectionKeys = [
    'subjects',
    'primarySubjects',
    'classes',
    'preferredClasses',
    'teachingAreas',
    'availabilitySlots',
    'availableSlots',
  ] as const;

  for (const key of optionalCollectionKeys) {
    if (rawTutor[key] !== undefined && rawTutor[key] !== null) {
      out[key] = rawTutor[key];
    }
  }

  if (!hideFeePublic) {
    if (rawTutor.hourlyRate !== undefined && rawTutor.hourlyRate !== null) {
      out.hourlyRate = rawTutor.hourlyRate;
    }
    if (rawTutor.expectedSalary !== undefined && rawTutor.expectedSalary !== null) {
      out.expectedSalary = rawTutor.expectedSalary;
    }
  }

  return out;
}

/**
 * Projects a rated tutoring session into a minimal public review without exposing
 * student IDs, contact info, exact addresses, or private session notes.
 */
export function sanitizePublicReview(
  rawSession: Record<string, any> | null | undefined,
  explicitId?: string
): Record<string, any> | null {
  if (!rawSession || typeof rawSession !== 'object') return null;
  const rating = Number(rawSession.rating);
  if (!Number.isFinite(rating) || rating <= 0) return null;

  const id = String(explicitId || rawSession.id || '').trim();
  if (!id) return null;

  const rawStudentName =
    typeof rawSession.studentName === 'string' && rawSession.studentName.trim()
      ? rawSession.studentName.trim()
      : 'Verified Student';

  return {
    id,
    rating: Math.min(5, Math.max(1, rating)),
    feedback: typeof rawSession.feedback === 'string' ? rawSession.feedback.trim().slice(0, 600) : '',
    subject: typeof rawSession.subject === 'string' ? rawSession.subject.trim().slice(0, 120) : '',
    studentName: rawStudentName.slice(0, 80),
    scheduledTime: typeof rawSession.scheduledTime === 'string' ? rawSession.scheduledTime : undefined,
    endTime: typeof rawSession.endTime === 'string' ? rawSession.endTime : undefined,
  };
}

