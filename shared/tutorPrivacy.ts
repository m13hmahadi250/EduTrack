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
 * Redacts phone numbers (including Bangladeshi 01X / +880 formats & Bangla numerals),
 * email addresses, and external chat/profile URLs from public free-text fields.
 */
export function redactPublicFreeText(rawText: unknown, maxLength = 600): string {
  if (typeof rawText !== 'string') return '';
  let text = rawText.trim();
  if (!text) return '';

  // Email addresses
  text = text.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[contact protected]');
  // WhatsApp / Telegram / URLs
  text = text.replace(/(?:https?:\/\/|www\.)[^\s]+/gi, '[link removed]');
  text = text.replace(/\b(?:wa\.me|t\.me|whatsapp\.com)\/[^\s]+/gi, '[link removed]');
  // Bangladeshi mobile patterns (+8801..., 8801..., 01... with optional spaces/dashes) & Bangla digits
  text = text.replace(/(?:\+?88[\s-]?)?0?1[3-9](?:[\s-]?\d){8}\b/g, '[contact protected]');
  text = text.replace(/(?:\+?৮৮[\s-]?)?০?১[৩-৯](?:[\s-]?[০-৯]){8}/g, '[contact protected]');
  // Any long uninterrupted digit sequence (8+ digits)
  text = text.replace(/\b\d{8,}\b/g, '[number protected]');

  if (text.length > maxLength) {
    text = text.slice(0, maxLength).trim();
  }
  return text;
}

/**
 * Converts a full student/reviewer name into a privacy-preserving public label
 * (e.g. "Mahadi Hasan" -> "Mahadi H.", empty -> "Verified Student").
 */
export function anonymizeReviewerName(rawName: unknown): string {
  if (typeof rawName !== 'string') return 'Verified Student';
  const cleaned = redactPublicFreeText(rawName, 80)
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Verified Student';

  const lower = cleaned.toLowerCase();
  if (
    lower === 'verified student' ||
    lower === 'anonymous student' ||
    lower === 'verified guardian' ||
    lower === 'student guardian'
  ) {
    return cleaned;
  }

  // Already anonymized form like "Mahadi H."
  if (/^[^\s]+\s+[^\s]{1,2}\.?$/u.test(cleaned)) {
    return cleaned.endsWith('.') ? cleaned : `${cleaned}.`;
  }

  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 32);
  }
  const first = parts[0].slice(0, 32);
  const lastInitial = Array.from(parts[parts.length - 1])[0] || '';
  return lastInitial ? `${first} ${lastInitial.toUpperCase()}.` : first;
}

function sanitizeStringArray(arr: unknown, maxItems = 40, maxItemLen = 100): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const item of arr) {
    if (typeof item !== 'string') continue;
    const clean = redactPublicFreeText(item, maxItemLen);
    if (clean) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeAvailabilityMap(rawMap: unknown): Record<string, any> | undefined {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return undefined;
  const out: Record<string, any> = {};
  const entries = Object.entries(rawMap as Record<string, unknown>).slice(0, 14);
  for (const [k, v] of entries) {
    const cleanKey = String(k || '').trim().slice(0, 32);
    if (!cleanKey) continue;
    if (Array.isArray(v)) {
      out[cleanKey] = v
        .slice(0, 24)
        .filter((slot) => typeof slot === 'string' || typeof slot === 'number' || typeof slot === 'boolean')
        .map((slot) => (typeof slot === 'string' ? slot.trim().slice(0, 40) : slot));
    } else if (typeof v === 'boolean' || typeof v === 'string' || typeof v === 'number') {
      out[cleanKey] = typeof v === 'string' ? v.trim().slice(0, 64) : v;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Explicit allowlist projection for unauthenticated/public tutor API responses & `public_tutors` docs.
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
    name: typeof rawTutor.name === 'string' ? rawTutor.name.trim().slice(0, 128) : 'Verified Tutor',
    isVerified: Boolean(rawTutor.isVerified === true),
    hasProfilePhoto: resolveTutorHasProfilePhoto(rawTutor),
    photoUnlocked: false,
    privacySettings: safePrivacy,
  };

  const optionalBooleanOrNumericKeys = [
    'verified',
    'isApproved',
    'rating',
    'totalRatings',
    'isOnline',
    'showOnHomePage',
    'profileCompletionPercentage',
    'photoVersion',
  ] as const;

  for (const key of optionalBooleanOrNumericKeys) {
    if (rawTutor[key] !== undefined && rawTutor[key] !== null) {
      if (typeof rawTutor[key] === 'boolean' || (typeof rawTutor[key] === 'number' && Number.isFinite(rawTutor[key]))) {
        out[key] = rawTutor[key];
      } else if (key === 'photoVersion' && typeof rawTutor[key] === 'string') {
        out[key] = rawTutor[key].trim().slice(0, 64);
      }
    }
  }

  const optionalSafeStringKeys = [
    'verificationMethod',
    'verificationStatus',
    'gender',
    'university',
    'college',
    'department',
    'degree',
    'course',
    'year',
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
    'availability',
    'createdAt',
    'updatedAt',
    'subject',
    'studentClass',
  ] as const;

  for (const key of optionalSafeStringKeys) {
    const val = rawTutor[key];
    if (val === undefined || val === null) continue;
    if (typeof val === 'string') {
      const cleaned = redactPublicFreeText(val, 240);
      if (cleaned) out[key] = cleaned;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      out[key] = val;
    }
  }

  if (typeof rawTutor.bio === 'string' && rawTutor.bio.trim()) {
    const safeBio = redactPublicFreeText(rawTutor.bio, 1200);
    if (safeBio) out.bio = safeBio;
  }

  const stringListKeys = [
    'subjects',
    'primarySubjects',
    'classes',
    'preferredClasses',
    'teachingAreas',
  ] as const;

  for (const key of stringListKeys) {
    if (Array.isArray(rawTutor[key])) {
      out[key] = sanitizeStringArray(rawTutor[key], 40, 100);
    }
  }

  const safeAvail = sanitizeAvailabilityMap(rawTutor.availabilitySlots);
  if (safeAvail) out.availabilitySlots = safeAvail;

  const safeAvailAlt = sanitizeAvailabilityMap(rawTutor.availableSlots);
  if (safeAvailAlt) out.availableSlots = safeAvailAlt;

  if (!hideFeePublic) {
    if (typeof rawTutor.hourlyRate === 'number' && Number.isFinite(rawTutor.hourlyRate) && rawTutor.hourlyRate >= 0) {
      out.hourlyRate = rawTutor.hourlyRate;
    }
    if (rawTutor.expectedSalary !== undefined && rawTutor.expectedSalary !== null) {
      if (typeof rawTutor.expectedSalary === 'number' && Number.isFinite(rawTutor.expectedSalary)) {
        out.expectedSalary = rawTutor.expectedSalary;
      } else if (typeof rawTutor.expectedSalary === 'string') {
        out.expectedSalary = redactPublicFreeText(rawTutor.expectedSalary, 64);
      }
    }
  }

  return out;
}

export const PUBLIC_TUITION_ALLOWED_KEYS = [
  'id',
  'title',
  'subject',
  'studentClass',
  'curriculum',
  'mode',
  'district',
  'area',
  'salary',
  'daysPerWeek',
  'preferredTime',
  'genderPreference',
  'requirements',
  'status',
  'applicationCount',
  'createdAt',
  'updatedAt',
] as const;

/**
 * Explicit allowlist projection for public tuition circulars (`public_tuitions` / `/api/public/tuitions`).
 * NEVER exposes `studentId`, `studentName`, `studentProfileId`, `phone`, `whatsappNumber`,
 * `email`, `address`, `applications`, or `selectedTutorId`.
 */
export function pickPublicTuitionFields(
  rawTuition: Record<string, any> | null | undefined,
  explicitId?: string
): Record<string, any> | null {
  if (!rawTuition || typeof rawTuition !== 'object') return null;
  const id = String(explicitId || rawTuition.id || '').trim();
  if (!id) return null;

  const subject = redactPublicFreeText(rawTuition.subject || 'General Subjects', 160) || 'General Subjects';
  const district = redactPublicFreeText(rawTuition.district || 'Dhaka', 80) || 'Dhaka';
  const studentClass = redactPublicFreeText(rawTuition.studentClass || 'Standard Class', 80) || 'Standard Class';
  const rawTitle = rawTuition.title || `${subject} Tutor Needed in ${district}`;
  const title = redactPublicFreeText(rawTitle, 200) || `${subject} Tutor Needed in ${district}`;

  const rawStatus = String(rawTuition.status || 'active').toLowerCase().trim();
  const status =
    rawStatus === 'closed' || rawStatus === 'filled' || rawStatus === 'cancelled' || rawStatus === 'assigned'
      ? rawStatus
      : 'active';

  const salaryNum = Number(rawTuition.salary);
  const daysNum = Number(rawTuition.daysPerWeek);

  const out: Record<string, any> = {
    id,
    title,
    subject,
    studentClass,
    curriculum: redactPublicFreeText(rawTuition.curriculum || 'NCTB Bangla Medium', 100) || 'NCTB Bangla Medium',
    mode: redactPublicFreeText(rawTuition.mode || 'Home Tutoring', 60) || 'Home Tutoring',
    district,
    area: redactPublicFreeText(rawTuition.area || '', 120),
    salary: Number.isFinite(salaryNum) && salaryNum >= 0 ? salaryNum : 5000,
    daysPerWeek: Number.isFinite(daysNum) && daysNum > 0 ? Math.min(7, daysNum) : 3,
    preferredTime: redactPublicFreeText(rawTuition.preferredTime || 'Flexible', 80) || 'Flexible',
    genderPreference: redactPublicFreeText(rawTuition.genderPreference || 'Any', 80) || 'Any',
    requirements: redactPublicFreeText(rawTuition.requirements || rawTuition.notes || '', 800),
    status,
    applicationCount:
      typeof rawTuition.applicationCount === 'number' && Number.isFinite(rawTuition.applicationCount)
        ? Math.max(0, Math.floor(rawTuition.applicationCount))
        : Array.isArray(rawTuition.applications)
        ? rawTuition.applications.length
        : 0,
    createdAt:
      typeof rawTuition.createdAt === 'string' && rawTuition.createdAt.trim()
        ? rawTuition.createdAt.trim().slice(0, 64)
        : new Date().toISOString(),
  };

  if (typeof rawTuition.updatedAt === 'string' && rawTuition.updatedAt.trim()) {
    out.updatedAt = rawTuition.updatedAt.trim().slice(0, 64);
  }

  return out;
}

/**
 * Projects a rated tutoring session into a minimal public review without exposing
 * student IDs, contact info, exact addresses, avatars, or raw session schedule times.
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

  const rawTutorId = typeof rawSession.tutorId === 'string' ? rawSession.tutorId.trim() : '';
  const anonymizedName = anonymizeReviewerName(
    rawSession.studentDisplayName || rawSession.studentName || 'Verified Student'
  );

  const reviewCreatedAtRaw =
    typeof rawSession.createdAt === 'string' && rawSession.createdAt.trim()
      ? rawSession.createdAt.trim()
      : typeof rawSession.statusUpdatedAt === 'string' && rawSession.statusUpdatedAt.trim()
      ? rawSession.statusUpdatedAt.trim()
      : undefined;

  const out: Record<string, any> = {
    id,
    ...(rawTutorId ? { tutorId: rawTutorId } : {}),
    rating: Math.min(5, Math.max(1, rating)),
    feedback: redactPublicFreeText(rawSession.feedback || '', 600),
    subject: redactPublicFreeText(rawSession.subject || '', 120),
    studentName: anonymizedName,
  };

  if (reviewCreatedAtRaw) {
    out.createdAt = reviewCreatedAtRaw.slice(0, 64);
  }

  return out;
}

/**
 * Sanitizes legacy homepage `reviews` / testimonial records so student names are
 * anonymized and student avatars / raw contact info are never exposed publicly.
 */
export function sanitizeLegacyReviewRecord(
  rawReview: Record<string, any> | null | undefined,
  explicitId?: string
): Record<string, any> | null {
  if (!rawReview || typeof rawReview !== 'object') return null;
  const id = String(explicitId || rawReview.id || '').trim();
  if (!id) return null;
  const ratingNum = Number(rawReview.rating);
  return {
    id,
    quote: redactPublicFreeText(rawReview.quote || '', 600),
    author: anonymizeReviewerName(rawReview.author || 'Verified Member'),
    role: redactPublicFreeText(rawReview.role || 'Student Guardian', 120) || 'Student Guardian',
    location: redactPublicFreeText(rawReview.location || 'Dhaka', 120) || 'Dhaka',
    rating: Number.isFinite(ratingNum) ? Math.min(5, Math.max(1, ratingNum)) : 5,
    avatar: '', // Never expose private user avatars in public review testimonials
    badge: typeof rawReview.badge === 'string' ? rawReview.badge.slice(0, 64) : 'none',
    featured: rawReview.featured !== false,
    showOnHomePage: rawReview.showOnHomePage !== false,
    isRealSession: Boolean(rawReview.isRealSession),
    isRealTutor: Boolean(rawReview.isRealTutor),
    ...(typeof rawReview.tutorUni === 'string' && rawReview.tutorUni.trim()
      ? { tutorUni: redactPublicFreeText(rawReview.tutorUni, 120) }
      : {}),
    createdAt:
      typeof rawReview.createdAt === 'string' && rawReview.createdAt.trim()
        ? rawReview.createdAt.trim().slice(0, 64)
        : new Date().toISOString(),
  };
}

/**
 * Minimal peer projection for an authenticated user sharing an active/pending/completed
 * relationship (never returns NID, documents, balance, FCM tokens, or passwords).
 */
export function pickAuthorizedPeerFields(
  rawPeer: Record<string, any> | null | undefined,
  options?: { includeContact?: boolean; includeLiveLocation?: boolean }
): Record<string, any> | null {
  if (!rawPeer || typeof rawPeer !== 'object') return null;
  const id = String(rawPeer.id || '').trim();
  if (!id) return null;

  const out: Record<string, any> = {
    id,
    role: rawPeer.role === 'tutor' || rawPeer.role === 'admin' ? rawPeer.role : 'student',
    name: typeof rawPeer.name === 'string' ? rawPeer.name.trim().slice(0, 128) : 'EduTrack User',
    isVerified: Boolean(rawPeer.isVerified),
    hasProfilePhoto: resolveTutorHasProfilePhoto(rawPeer),
    isOnline: Boolean(rawPeer.isOnline),
    ...(rawPeer.accountType ? { accountType: rawPeer.accountType } : {}),
    ...(rawPeer.university ? { university: rawPeer.university } : {}),
    ...(rawPeer.school ? { school: rawPeer.school } : {}),
    ...(rawPeer.studentClass ? { studentClass: rawPeer.studentClass } : {}),
    ...(rawPeer.course ? { course: rawPeer.course } : {}),
    ...(rawPeer.curriculum ? { curriculum: rawPeer.curriculum } : {}),
    ...(rawPeer.district ? { district: rawPeer.district } : {}),
    ...(rawPeer.area ? { area: rawPeer.area } : {}),
    ...(rawPeer.thana ? { thana: rawPeer.thana } : {}),
    ...(typeof rawPeer.rating === 'number' ? { rating: rawPeer.rating } : {}),
    ...(typeof rawPeer.totalRatings === 'number' ? { totalRatings: rawPeer.totalRatings } : {}),
    ...(typeof rawPeer.hourlyRate === 'number' ? { hourlyRate: rawPeer.hourlyRate } : {}),
    ...(Array.isArray(rawPeer.subjects) ? { subjects: rawPeer.subjects.slice(0, 40) } : {}),
    ...(rawPeer.teachingMode ? { teachingMode: rawPeer.teachingMode } : {}),
    ...(rawPeer.photoVersion !== undefined ? { photoVersion: rawPeer.photoVersion } : {}),
  };

  if (options?.includeContact) {
    if (rawPeer.phone) out.phone = rawPeer.phone;
    if (rawPeer.whatsappNumber) out.whatsappNumber = rawPeer.whatsappNumber;
    if (rawPeer.email) out.email = rawPeer.email;
    if (rawPeer.address) out.address = rawPeer.address;
    if (out.role === 'tutor' && out.hasProfilePhoto) {
      out.profileImage = getAuthorizedTutorPhotoUrl(id, rawPeer.photoVersion);
      out.photoUnlocked = true;
    }
  }

  if (options?.includeLiveLocation && rawPeer.isTrackingOn && rawPeer.location) {
    out.isTrackingOn = true;
    out.location = rawPeer.location;
  } else {
    out.isTrackingOn = false;
  }

  return out;
}

export function pickConfirmedTutorContactFields(
  rawTutor: Record<string, any> | null | undefined
): Record<string, any> | null {
  return pickAuthorizedPeerFields(rawTutor, {
    includeContact: true,
    includeLiveLocation: Boolean(rawTutor?.isTrackingOn),
  });
}


