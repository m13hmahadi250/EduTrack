import { create } from 'zustand';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  getAdditionalUserInfo,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  doc, 
  setDoc, 
  getDoc, 
  onSnapshot, 
  collection, 
  collectionGroup,
  query, 
  where, 
  addDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  increment,
  Timestamp,
  getDocs,
  limit,
  writeBatch
} from 'firebase/firestore';
import { auth, db } from './lib/firebase';
import { sendWelcomeMail, sendWorkflowEmailNotification } from './services/mailService';
import { reverseGeocodeLocation } from './utils/geocoding';
import {
  CONFIRMED_PHOTO_STATUSES,
  hasActiveOrPendingBooking,
  pickPublicTutorFields,
  resolveTutorHasProfilePhoto,
  sanitizePublicReview,
  sanitizeTutorProfileForViewer,
  TutorPrivacySettings,
} from '../shared/tutorPrivacy';
import { clearAuthorizedPhotoCache } from './lib/authorizedMedia';
import {
  AuthApiError,
  createApiError,
  formatUserFriendlyError,
  parseApiResponse,
} from './lib/errorMonitoring';
import { evaluatePasswordStrength } from '../shared/passwordPolicy';
import {
  normalizeBdPhoneDetails,
  PHONE_CONFLICT_ERROR_MESSAGE,
} from '../shared/phoneValidation';
import { validateEmailAddress } from '../shared/emailValidation';
import { normalizeAvailabilitySlots } from '../shared/availabilityUtils';
import {
  AccountType,
  StudentProfileRecord,
  TutorVerificationMethod,
  calculateProfileCompletion,
  cleanMeaningfulString,
  getTutorVerificationStatus,
  normalizeUserProfileFields,
} from '../shared/profileCompletion';
import {
  AdminPreviewRole,
  ADMIN_PREVIEW_BLOCKED_MESSAGE,
  canUseAdminPreview,
  isAdminPreviewActive,
  isSyntheticPreviewUserId,
  resolveSafeAdminPreviewRole,
} from '../shared/adminPreview';
import {
  normalizeBangladeshScheduleIso,
  hasScheduleConflict,
  formatDhakaDateTime,
  TrialScheduleStatus,
} from '../shared/tuitionLifecycle';
import {
  QuickStartTourStatus,
  UserOnboardingState,
  buildQuickStartTourPersistencePatch,
  writeLocalQuickStartTourStatus,
} from './utils/onboardingTour';

export type { AccountType, StudentProfileRecord, TrialScheduleStatus, QuickStartTourStatus, UserOnboardingState };
export type Role = 'student' | 'tutor' | 'admin';

export const GOOGLE_NEW_ACCOUNT_BANGLA_NOTICE =
  'আপনার এই Google email দিয়ে আগে কোনো EduTrack account ছিল না। আপনার জন্য একটি নতুন account তৈরি হয়েছে। এখন account setup সম্পন্ন করুন।';

export interface PendingGoogleOnboarding {
  uid: string;
  email: string;
  name: string;
  photoURL: string;
  isNewUser: boolean;
  isMissingProfileRecovery: boolean;
  destinationPath: string;
  preselectedRole?: 'student' | 'tutor';
  preselectedAccountType?: 'student' | 'guardian';
}

export type GoogleLoginOutcome = 'signed_in' | 'onboarding_required' | 'redirecting';

export interface NotificationPreferences {
  emailAlertsEnabled: boolean;
  tuitionAlertFrequency: 'instant' | 'daily_digest' | 'off';
  inAppAlertsEnabled?: boolean;
}

function hasSufficientGoogleSignupProfile(
  requestedRole?: Role | null,
  additionalUserData?: Partial<User> | null
): boolean {
  if (requestedRole !== 'student' && requestedRole !== 'tutor') return false;
  if (!additionalUserData || typeof additionalUserData !== 'object') return false;
  const phone = cleanMeaningfulString(additionalUserData.phone);
  const district = cleanMeaningfulString(additionalUserData.district);
  return Boolean(phone && district);
}

function isRecentlyCreatedFirebaseUser(firebaseUser: FirebaseUser): boolean {
  try {
    const createdMs = firebaseUser.metadata?.creationTime
      ? Date.parse(firebaseUser.metadata.creationTime)
      : NaN;
    const lastSignInMs = firebaseUser.metadata?.lastSignInTime
      ? Date.parse(firebaseUser.metadata.lastSignInTime)
      : NaN;
    if (!Number.isFinite(createdMs) || !Number.isFinite(lastSignInMs)) return false;
    return Math.abs(lastSignInMs - createdMs) <= 60_000;
  } catch {
    return false;
  }
}

// Coordinates explicit auth flows (signup, login, Google sign-in) with Firebase's async onAuthStateChanged
// so onAuthStateChanged never overwrites a Tutor/Guardian profile with a 'student' fallback mid-registration.
let activeAuthFlowDepth = 0;
let activeAuthFlowPromise: Promise<void> | null = null;
let activeAuthFlowWasSignup = false;

async function runWithAuthFlowGuard<T>(options: { isSignup?: boolean }, fn: () => Promise<T>): Promise<T> {
  activeAuthFlowDepth += 1;
  if (options.isSignup) {
    activeAuthFlowWasSignup = true;
  }
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = activeAuthFlowPromise;
  activeAuthFlowPromise = prev ? prev.then(() => gate, () => gate) : gate;
  try {
    return await fn();
  } finally {
    release();
    activeAuthFlowDepth = Math.max(0, activeAuthFlowDepth - 1);
    if (activeAuthFlowDepth === 0) {
      activeAuthFlowPromise = null;
      activeAuthFlowWasSignup = false;
    }
  }
}

async function retryOnTransientFirestoreError<T>(operation: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastErr: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (err: any) {
      lastErr = err;
      const code = String(err?.code || '').toLowerCase();
      const msg = String(err?.message || '').toLowerCase();
      const isTransient =
        code === 'unavailable' ||
        code === 'deadline-exceeded' ||
        code === 'aborted' ||
        msg.includes('client is offline') ||
        msg.includes('network');
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function claimUniquePhoneServerFirst(
  rawPhone: string,
  previousPhone?: string,
  options?: { atomicUserUpdate?: boolean }
): Promise<{ local11: string; e164: string; registryKey: string }> {
  const norm = normalizeBdPhoneDetails(rawPhone);
  if (!norm.valid) {
    throw new AuthApiError(norm.error || 'Please enter a valid 11-digit Bangladeshi mobile number.', {
      code: 'INVALID_PHONE',
      isFormattedUserMessage: true,
    });
  }

  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new AuthApiError('Please sign in again to verify and save your phone number.', {
      code: 'AUTH_REQUIRED',
      isFormattedUserMessage: true,
    });
  }

  try {
    const idToken = await fbUser.getIdToken();
    const res = await fetch('/api/profile/phone', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        phone: norm.local11,
        ...(previousPhone ? { previousPhone } : {}),
      }),
    });
    const { data, status } = await parseApiResponse(res);

    if (status === 409 || data?.code === 'PHONE_ALREADY_IN_USE') {
      throw new AuthApiError(data?.error || PHONE_CONFLICT_ERROR_MESSAGE, {
        code: 'PHONE_ALREADY_IN_USE',
        status: 409,
        isFormattedUserMessage: true,
      });
    }

    if (status === 400 || data?.code === 'INVALID_PHONE') {
      throw new AuthApiError(data?.error || norm.error || 'Invalid phone number.', {
        code: 'INVALID_PHONE',
        status: 400,
        isFormattedUserMessage: true,
      });
    }

    if (res.ok && data?.success) {
      return {
        local11: norm.local11,
        e164: norm.e164,
        registryKey: norm.registryKey,
      };
    }

    if (status !== 503 && status !== 502 && status !== 404) {
      throw createApiError(data, status, 'Could not verify phone number uniqueness.');
    }
  } catch (err: any) {
    if (err instanceof AuthApiError && (err.code === 'PHONE_ALREADY_IN_USE' || err.code === 'INVALID_PHONE')) {
      throw err;
    }
    // Fall through to Firestore phone_registry fallback only if backend storage/network is unavailable
  }

  // Fallback atomic client-side Firestore verification & claim via /phone_registry/{registryKey}
  try {
    const existingClaimSnap = await getDoc(doc(db, 'phone_registry', norm.registryKey));
    if (existingClaimSnap.exists() && existingClaimSnap.data()?.uid !== fbUser.uid) {
      throw new AuthApiError(PHONE_CONFLICT_ERROR_MESSAGE, {
        code: 'PHONE_ALREADY_IN_USE',
        status: 409,
        isFormattedUserMessage: true,
      });
    }
  } catch (qErr: any) {
    if (qErr instanceof AuthApiError && qErr.code === 'PHONE_ALREADY_IN_USE') {
      throw qErr;
    }
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'phone_registry', norm.registryKey), {
      phone: norm.local11,
      e164: norm.e164,
      uid: fbUser.uid,
      updatedAt: new Date().toISOString(),
    });
    if (options?.atomicUserUpdate) {
      batch.update(doc(db, 'users', fbUser.uid), {
        phone: norm.local11,
      });
    }
    if (previousPhone) {
      const prevNorm = normalizeBdPhoneDetails(previousPhone);
      if (prevNorm.valid && prevNorm.registryKey !== norm.registryKey) {
        batch.delete(doc(db, 'phone_registry', prevNorm.registryKey));
      }
    }
    await batch.commit();
  } catch (claimErr: any) {
    const code = String(claimErr?.code || '').toLowerCase();
    if (code === 'permission-denied' || code === 'already-exists') {
      throw new AuthApiError(PHONE_CONFLICT_ERROR_MESSAGE, {
        code: 'PHONE_ALREADY_IN_USE',
        status: 409,
        isFormattedUserMessage: true,
      });
    }
    throw claimErr;
  }

  return {
    local11: norm.local11,
    e164: norm.e164,
    registryKey: norm.registryKey,
  };
}

async function syncPublicTutorProjectionClient(
  tutorId: string,
  tutorSnapshot?: Partial<User> | null,
  isAdminFallback = false
): Promise<void> {
  if (!tutorId) return;
  try {
    const fbUser = auth.currentUser;
    if (fbUser) {
      const idToken = await fbUser.getIdToken();
      const res = await fetch('/api/public-projections/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ type: 'tutor', tutorId }),
      });
      if (res.ok) return;
    }
  } catch {
    // Non-blocking: fall through to admin direct sync if allowed
  }

  if (isAdminFallback && tutorSnapshot) {
    try {
      const shouldList =
        tutorSnapshot.role === 'tutor' &&
        tutorSnapshot.isVerified === true &&
        tutorSnapshot.isBlocked !== true;
      if (shouldList) {
        const pubDoc = pickPublicTutorFields({ id: tutorId, ...tutorSnapshot });
        if (pubDoc) {
          await setDoc(doc(db, 'public_tutors', tutorId), pubDoc);
          return;
        }
      }
      await deleteDoc(doc(db, 'public_tutors', tutorId)).catch(() => {});
    } catch {
      // Best-effort non-blocking projection sync
    }
  }
}

async function assertAllowedEmailViaPolicy(email: string): Promise<void> {
  const localCheck = validateEmailAddress(email);
  if (localCheck.valid) return;

  try {
    const res = await fetch('/api/auth/check-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const { data, status } = await parseApiResponse(res);
    if (res.ok && data?.valid) {
      return;
    }
    if (status === 400 && data?.error) {
      throw new AuthApiError(data.error, {
        code: data.code || 'DISPOSABLE_EMAIL_BLOCKED',
        status: 400,
        isFormattedUserMessage: true,
      });
    }
  } catch (err: any) {
    if (err instanceof AuthApiError) throw err;
  }

  throw new AuthApiError(localCheck.error || 'Please use a valid permanent email address.', {
    code: localCheck.code || 'DISPOSABLE_EMAIL_BLOCKED',
    status: 400,
    isFormattedUserMessage: true,
  });
}

export function consumePostLoginDestination(defaultPath = '/dashboard'): string {
  try {
    const dest = localStorage.getItem('auth_post_login_destination');
    if (dest) {
      localStorage.removeItem('auth_post_login_destination');
      return dest;
    }
  } catch (e) {
    console.error("Error retrieving stored auth post-login destination:", e);
  }
  return defaultPath;
}

export interface AvailabilitySlot {
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
}

export interface User {
  id: string;
  role: Role;
  name: string;
  phone: string;
  email: string;
  profileImage?: string;
  profilePhotoKey?: string;
  hasProfilePhoto?: boolean;
  photoVersion?: number;
  balance?: number;
  
  // Shared / Filtering
  subjects?: string[]; // Subjects they teach or study
  classes?: string[]; // Classes they teach or are in
  district?: string;
  area?: string;
  thana?: string;
  teachingAreas?: string[]; // Areas where the tutor provides service
  
  // Student / Guardian Specific
  accountType?: AccountType;
  guardianRelationship?: string;
  activeStudentProfileId?: string;
  studentName?: string;
  address?: string;
  group?: string;
  subject?: string;
  studentClass?: string;
  school?: string;
  profileCompletionPercentage?: number;
  
  // Tutor Specific
  semester?: string;
  year?: string;
  course?: string;
  university?: string;
  nidNumber?: string;
  birthDate?: string;
  isVerified?: boolean;
  verificationStatus?: 'not_submitted' | 'pending' | 'approved' | 'rejected';
  verificationMethod?: TutorVerificationMethod;
  verifiedBy?: string;
  verifiedAt?: string;
  rejectionReason?: string;
  nidStatus?: 'pending' | 'approved' | 'rejected';
  academicStatus?: 'pending' | 'approved' | 'rejected';
  nidFrontImg?: string;
  nidBackImg?: string;
  documents?: string[];
  isTrackingOn?: boolean;
  location?: { lat: number; lng: number };
  rating?: number;
  totalRatings?: number;
  ratingSum?: number;
  
  // New Profile Details
  bio?: string;
  experience?: string;
  hourlyRate?: number;
  daysPerWeek?: number;
  availabilitySlots?: { [key: string]: string[] }; 
  hasDismissedProfileNotice?: boolean;
  isBlocked?: boolean;
  gender?: 'Male' | 'Female' | 'Other' | string;
  showOnHomePage?: boolean;
  showTour?: boolean;
  onboarding?: UserOnboardingState;
  isOnline?: boolean;
  lastLocation?: { lat: number; lng: number };
  lastLocationUpdatedAt?: string;
  lastActiveAt?: string;
  createdAt?: string;
  savedTutors?: string[];
  savedTuitions?: string[];
  notificationPreferences?: NotificationPreferences;
  referralCode?: string;
  referralPoints?: number;
  serviceDiscounts?: number;
  fcmToken?: string;
  whatsappNumber?: string;
  badges?: string[];
  notifyTutorIds?: string[];
  teachingMode?: 'Home' | 'Online' | 'Both' | 'Home Tutoring' | 'Online Tutoring' | 'Home & Online' | string;
  curriculum?: string;
  privacySettings?: TutorPrivacySettings;
}

export interface Referral {
  id: string;
  referrerId: string;
  referrerName: string;
  referrerRole: 'student' | 'tutor';
  refereeId?: string;
  refereeName: string;
  refereeEmail: string;
  refereeRole: 'student' | 'tutor';
  status: 'pending' | 'joined' | 'rewarded';
  rewardType?: 'badge_points' | 'service_discount' | 'none';
  rewardValue?: number;
  createdAt: string;
  rewardedAt?: string;
}

export interface Session {
  id: string;
  studentId: string;
  tutorId: string;
  subject: string;
  status: 'scheduled' | 'active' | 'completed' | 'cancelled' | 'proposed_by_tutor' | 'requested_by_student' | 'rejected';
  startTime?: string;
  endTime?: string;
  scheduledTime: string;
  duration?: number; // in minutes
  meetingLink?: string;
  rating?: number;
  feedback?: string;
  studentPermissionGranted?: boolean;
  tutorRequestedEnd?: boolean;
  studentDisplayName?: string;
  isTrial?: boolean;
  trialStatus?: TrialScheduleStatus;
  trialProposedBy?: string;
  tuitionId?: string;
  note?: string;
  rescheduleCount?: number;
  statusUpdatedAt?: string;
}

export interface Withdrawal {
  id: string;
  tutorId: string;
  amount: number;
  bKashNumber: string;
  paymentMethod: 'bkash' | 'nagad' | 'bank';
  status: 'pending' | 'approved' | 'rejected';
  timestamp: string;
  adminNote?: string;
}

export interface Payment {
  id: string;
  studentId: string;
  tutorId: string;
  bKashNumber: string;
  amount: number;
  transactionId: string;
  status: 'pending' | 'approved' | 'rejected';
  date: string;
}

export interface Message {
  id: string;
  senderId: string;
  receiverId: string;
  participants: string[];
  content: string;
  timestamp: string;
  isRead: boolean;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  isRead: boolean;
  timestamp: string;
}

export interface ClassLog {
  id: string;
  studentId: string;
  tutorId: string;
  date: string; // "YYYY-MM-DD"
  status: 'pending' | 'verified' | 'disputed';
  subject: string;
  loggedAt: string;
  reviewedAt?: string;
  notes?: string;
  tutorNotes?: string;
  homework?: string;
}

export interface HomeworkAssignment {
  id: string;
  tutorId: string;
  studentId: string;
  subject: string;
  title: string;
  text: string;
  pdfUrl?: string;
  dueDate?: string;
  status: 'assigned' | 'submitted' | 'completed' | 'revision';
  createdAt: string;
  submissionNotes?: string;
  submissionFileUrl?: string;
  submittedAt?: string;
  feedback?: string;
  reviewedAt?: string;
}

export interface VerificationAuditRecord {
  id: string;
  tutorId: string;
  tutorName?: string;
  action: 'approve_document' | 'approve_manual' | 'reject' | 'revoke';
  verificationMethod: TutorVerificationMethod;
  adminId: string;
  adminEmail?: string;
  adminName?: string;
  verificationReason?: string;
  hadDocuments?: boolean;
  timestamp: string;
}

interface AppState {
  currentUser: User | null;
  pendingGoogleOnboarding: PendingGoogleOnboarding | null;
  adminPreviewRole: AdminPreviewRole;
  adminPreviewTutorVerified: boolean;
  adminPreviewNotice: string | null;
  users: User[];
  payments: Payment[];
  sessions: Session[];
  withdrawals: Withdrawal[];
  messages: Message[];
  notifications: Notification[];
  classLogs: ClassLog[];
  homeworkAssignments: HomeworkAssignment[];
  referrals: Referral[];
  studentProfiles: StudentProfileRecord[];
  isLoading: boolean;
  isInitialized: boolean;
  isLoggingOut: boolean;
  typingStatus: { [userId: string]: string | null };
  
  // Actions
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (requestedRole?: Role, additionalUserData?: Partial<User>, destinationPath?: string) => Promise<GoogleLoginOutcome>;
  completeGoogleOnboarding: (payload: {
    selectedRole: 'student' | 'guardian' | 'tutor';
    name: string;
    phone: string;
    district: string;
    area?: string;
    thana?: string;
    school?: string;
    studentClass?: string;
    curriculum?: string;
    subjects?: string[];
    childName?: string;
    university?: string;
    course?: string;
    classes?: string[];
    teachingMode?: 'Home Tutoring' | 'Online Tutoring' | 'Home & Online';
    hourlyRate?: number;
  }) => Promise<User>;
  cancelGoogleOnboarding: () => Promise<void>;
  loginAsDemo: (role: Role) => Promise<void>;
  logout: () => Promise<void>;
  signup: (
    userData: Partial<User>,
    password: string,
    referredByCode?: string,
    otpProof?: { verificationToken?: string; challengeId?: string }
  ) => Promise<void>;
  updateUser: (id: string, data: Partial<User>) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  updateLocation: (id: string, lat: number, lng: number) => Promise<void>;
  setUserActiveStatus: (id: string, isOnline: boolean) => Promise<void>;
  toggleTracking: (id: string, isOn: boolean) => Promise<void>;
  updateAvailabilitySlots: (slots: { [key: string]: string[] }) => Promise<void>;

  // Guardian Managed Student Profiles
  createStudentProfile: (profileData: Omit<StudentProfileRecord, 'id' | 'guardianId' | 'createdAt' | 'updatedAt'>) => Promise<StudentProfileRecord>;
  updateStudentProfile: (profileId: string, updates: Partial<Omit<StudentProfileRecord, 'id' | 'guardianId'>>) => Promise<void>;
  deleteStudentProfile: (profileId: string) => Promise<void>;
  setActiveStudentProfile: (profileId: string) => Promise<void>;
  
  // Class verification actions
  logClass: (studentId: string, tutorId: string, subject: string, date: string, notes?: string) => Promise<void>;
  verifyClass: (classLogId: string, status: 'verified' | 'disputed', notes?: string) => Promise<void>;
  assignHomework: (classLogId: string, homework: string) => Promise<void>;
  deleteClassLog: (classLogId: string) => Promise<void>;

  // Homework Assignments actions
  createHomeworkAssignment: (assignment: Omit<HomeworkAssignment, 'id' | 'status' | 'createdAt'>) => Promise<void>;
  submitHomeworkCompletion: (assignmentId: string, submissionNotes: string, submissionFileUrl?: string) => Promise<void>;
  reviewHomeworkAssignment: (assignmentId: string, status: 'completed' | 'revision', feedback?: string) => Promise<void>;
  deleteHomeworkAssignment: (assignmentId: string) => Promise<void>;
  
  // Admin actions
  verifyTutor: (id: string, type: 'nid' | 'academic' | 'both', status: 'approved' | 'rejected', reason?: string) => Promise<void>;
  manuallyVerifyTutor: (id: string, reason: string) => Promise<void>;
  revokeTutorVerification: (id: string, reason?: string) => Promise<void>;
  fetchTutorVerificationAudits: (tutorId: string) => Promise<VerificationAuditRecord[]>;
  setAdminPreviewRole: (role: AdminPreviewRole) => void;
  setAdminPreviewTutorVerified: (verified: boolean) => void;
  exitAdminPreview: () => void;
  showAdminPreviewNotice: (message?: string) => void;
  clearAdminPreviewNotice: () => void;
  approvePayment: (id: string) => Promise<void>;
  rejectPayment: (id: string) => Promise<void>;
  approveWithdrawal: (id: string, adminNote?: string) => Promise<void>;
  rejectWithdrawal: (id: string, reason?: string) => Promise<void>;
  
  // Student actions
  submitPayment: (payment: Omit<Payment, 'id' | 'status' | 'date'>) => Promise<void>;
  bookSession: (session: Omit<Session, 'id'> & { status?: Session['status'] }) => Promise<string>;
  acceptSession: (sessionId: string) => Promise<void>;
  rejectSession: (sessionId: string) => Promise<void>;
  confirmTrialSession: (sessionId: string) => Promise<void>;
  proposeSessionReschedule: (sessionId: string, newScheduledIso: string, isTrial?: boolean) => Promise<void>;
  grantEndPermission: (sessionId: string, granted: boolean) => Promise<void>;
  
  // Tutor actions
  startSession: (sessionId: string) => Promise<void>;
  endSession: (sessionId: string) => Promise<void>;
  cancelSession: (sessionId: string) => Promise<void>;
  rateSession: (sessionId: string, rating: number, feedback: string) => Promise<void>;
  requestWithdrawal: (withdrawal: Omit<Withdrawal, 'id' | 'status' | 'timestamp'>) => Promise<void>;
  requestEndPermission: (sessionId: string) => Promise<void>;
  
  // Messages
  sendMessage: (msg: Omit<Message, 'id' | 'timestamp' | 'isRead' | 'participants'>) => Promise<void>;
  markMessagesAsRead: (senderId: string) => Promise<void>;
  
  // Notifications
  sendNotification: (userId: string, title: string, message: string, type?: Notification['type']) => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: (userId?: string) => Promise<void>;
  toggleNotifyTutor: (tutorId: string) => Promise<boolean>;
  toggleSavedTutor: (tutorId: string) => Promise<boolean>;
  toggleSavedTuition: (tuitionId: string) => Promise<boolean>;
  updateNotificationPreferences: (prefs: Partial<NotificationPreferences>) => Promise<void>;
  
  // Typing
  setTyping: (targetId: string, isTyping: boolean) => Promise<void>;
  
  // Theme state for entire dashboard
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  
  // Promotional banner settings
  promotionalBannerText: string;
  updatePromotionalBannerText: (text: string) => Promise<void>;
  androidAppLink: string;
  updateAndroidAppLink: (link: string) => Promise<void>;

  // Referral actions
  fetchReferrals: () => Promise<void>;
  createReferralInvite: (name: string, email: string, refereeRole: 'student' | 'tutor') => Promise<void>;
  processReferralSignUp: (refereeId: string, refereeName: string, refereeEmail: string, refereeRole: 'student' | 'tutor', referrerCodeOrId: string) => Promise<void>;
  
  // Onboarding Quick Start Tour
  updateQuickStartTourState: (status: QuickStartTourStatus) => Promise<void>;

  // Internal sync
  setLoading: (loading: boolean) => void;
}

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errCode = String((error as any)?.code || '').toLowerCase();
  const errMsg = error instanceof Error ? error.message : String(error);
  const isPermissionError =
    errCode.includes('permission-denied') ||
    errMsg.toLowerCase().includes('missing or insufficient permissions');

  // Expected transient teardown when unauthenticated / logging out
  if (!auth.currentUser && isPermissionError && (operationType === OperationType.LIST || operationType === OperationType.GET)) {
    return;
  }

  const errInfo: FirestoreErrorInfo = {
    error: errMsg,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  
  // Non-blocking background observers should not crash the page or run unhandled rejections
  if (operationType === OperationType.LIST || (operationType === OperationType.GET && path?.startsWith('users/'))) {
    return;
  }
  throw new Error(formatUserFriendlyError(error));
}

function normalizeDateString(val: unknown, fallback = ''): string {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val).toISOString();
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, any>;
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate();
        if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString();
      } catch {}
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return new Date(obj.seconds * 1000).toISOString();
    }
  }
  return fallback;
}

function normalizeSessionRecord(raw: any): Session {
  if (!raw || typeof raw !== 'object') {
    return {
      id: '',
      tutorId: '',
      studentId: '',
      subject: 'General Session',
      status: 'scheduled',
      scheduledTime: '',
      duration: 60,
    };
  }
  const validStatuses: Session['status'][] = [
    'scheduled',
    'active',
    'completed',
    'cancelled',
    'proposed_by_tutor',
    'requested_by_student',
    'rejected',
  ];
  const rawStatus = typeof raw.status === 'string' ? raw.status : 'scheduled';
  const safeStatus: Session['status'] = validStatuses.includes(rawStatus as Session['status'])
    ? (rawStatus as Session['status'])
    : 'scheduled';

  return {
    ...raw,
    id: typeof raw.id === 'string' ? raw.id : String(raw.id || ''),
    tutorId: typeof raw.tutorId === 'string' ? raw.tutorId : '',
    studentId: typeof raw.studentId === 'string' ? raw.studentId : '',
    subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject : 'General Session',
    status: safeStatus,
    scheduledTime: normalizeDateString(raw.scheduledTime || raw.date, ''),
    startTime: raw.startTime ? normalizeDateString(raw.startTime) : undefined,
    endTime: raw.endTime ? normalizeDateString(raw.endTime) : undefined,
    duration: Number.isFinite(Number(raw.duration)) ? Number(raw.duration) : undefined,
  } as Session;
}

function normalizePaymentRecord(raw: any): Payment {
  if (!raw || typeof raw !== 'object') {
    return {
      id: '',
      studentId: '',
      tutorId: '',
      bKashNumber: '',
      amount: 0,
      transactionId: '',
      status: 'pending',
      date: new Date().toISOString(),
    };
  }
  const safeStatus: Payment['status'] =
    raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending';
  return {
    ...raw,
    id: typeof raw.id === 'string' ? raw.id : String(raw.id || ''),
    studentId: typeof raw.studentId === 'string' ? raw.studentId : '',
    tutorId: typeof raw.tutorId === 'string' ? raw.tutorId : '',
    bKashNumber: typeof raw.bKashNumber === 'string' ? raw.bKashNumber : '',
    amount: Number.isFinite(Number(raw.amount)) ? Number(raw.amount) : 0,
    transactionId: typeof raw.transactionId === 'string' ? raw.transactionId : '',
    status: safeStatus,
    date: normalizeDateString(raw.date, new Date().toISOString()),
  } as Payment;
}

function normalizeMessageRecord(raw: any): Message {
  if (!raw || typeof raw !== 'object') {
    return {
      id: '',
      senderId: '',
      receiverId: '',
      participants: [],
      content: '',
      timestamp: new Date().toISOString(),
      isRead: false,
    };
  }
  return {
    ...raw,
    id: typeof raw.id === 'string' ? raw.id : String(raw.id || ''),
    senderId: typeof raw.senderId === 'string' ? raw.senderId : '',
    receiverId: typeof raw.receiverId === 'string' ? raw.receiverId : '',
    participants: Array.isArray(raw.participants) ? raw.participants : [],
    content: typeof raw.content === 'string' ? raw.content : String(raw.content ?? raw.text ?? ''),
    timestamp: normalizeDateString(raw.timestamp, new Date().toISOString()),
    isRead: Boolean(raw.isRead),
  } as Message;
}

function normalizeNotificationRecord(raw: any): Notification {
  if (!raw || typeof raw !== 'object') {
    return {
      id: '',
      userId: '',
      title: 'Notification',
      message: '',
      type: 'info',
      isRead: false,
      timestamp: new Date().toISOString(),
    };
  }
  return {
    ...raw,
    id: typeof raw.id === 'string' ? raw.id : String(raw.id || ''),
    userId: typeof raw.userId === 'string' ? raw.userId : '',
    title: typeof raw.title === 'string' ? raw.title : 'Notification',
    message: typeof raw.message === 'string' ? raw.message : String(raw.message ?? ''),
    type: raw.type === 'success' || raw.type === 'warning' || raw.type === 'error' ? raw.type : 'info',
    isRead: Boolean(raw.isRead),
    timestamp: normalizeDateString(raw.timestamp, new Date().toISOString()),
  } as Notification;
}

function normalizeClassLogRecord(raw: any): ClassLog {
  if (!raw || typeof raw !== 'object') {
    return {
      id: '',
      studentId: '',
      tutorId: '',
      date: '',
      status: 'pending',
      subject: 'General',
      loggedAt: new Date().toISOString(),
    };
  }
  const safeStatus: ClassLog['status'] =
    raw.status === 'verified' || raw.status === 'disputed' ? raw.status : 'pending';
  return {
    ...raw,
    id: typeof raw.id === 'string' ? raw.id : String(raw.id || ''),
    studentId: typeof raw.studentId === 'string' ? raw.studentId : '',
    tutorId: typeof raw.tutorId === 'string' ? raw.tutorId : '',
    date: normalizeDateString(raw.date, ''),
    status: safeStatus,
    subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject : 'General',
    loggedAt: normalizeDateString(raw.loggedAt || raw.createdAt, new Date().toISOString()),
    reviewedAt: raw.reviewedAt ? normalizeDateString(raw.reviewedAt) : undefined,
  } as ClassLog;
}

function normalizeHomeworkRecord(raw: any): HomeworkAssignment {
  if (!raw || typeof raw !== 'object') {
    return {
      id: '',
      tutorId: '',
      studentId: '',
      subject: 'General',
      title: 'Homework',
      text: '',
      dueDate: '',
      status: 'assigned',
      createdAt: new Date().toISOString(),
    };
  }
  const safeStatus: HomeworkAssignment['status'] =
    raw.status === 'submitted' || raw.status === 'completed' || raw.status === 'revision'
      ? raw.status
      : 'assigned';
  return {
    ...raw,
    id: typeof raw.id === 'string' ? raw.id : String(raw.id || ''),
    tutorId: typeof raw.tutorId === 'string' ? raw.tutorId : '',
    studentId: typeof raw.studentId === 'string' ? raw.studentId : '',
    subject: typeof raw.subject === 'string' && raw.subject.trim() ? raw.subject : 'General',
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Homework',
    text: typeof raw.text === 'string' ? raw.text : String(raw.description ?? raw.text ?? ''),
    dueDate: normalizeDateString(raw.dueDate, ''),
    status: safeStatus,
    createdAt: normalizeDateString(raw.createdAt, new Date().toISOString()),
  } as HomeworkAssignment;
}

function cleanUndefined<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(cleanUndefined) as any;
  }
  const entries = Object.entries(obj).filter(([_, value]) => value !== undefined);
  return Object.fromEntries(
    entries.map(([key, value]) => [key, cleanUndefined(value)])
  ) as any;
}

let activeUnsubscribes: (() => void)[] = [];

function cleanupListeners() {
  const subs = activeUnsubscribes;
  activeUnsubscribes = [];
  subs.forEach((unsub) => {
    try {
      if (typeof unsub === 'function') unsub();
    } catch (err) {
      console.warn('Non-blocking error during Firestore listener cleanup:', err);
    }
  });
}

const PENDING_SIGNUP_STORAGE_KEY = 'edutrack_pending_signup';

interface PendingSignupState {
  uid?: string;
  email: string;
  role: string;
}

function getPendingSignupState(): PendingSignupState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.email === 'string' && parsed.email.trim()) {
        return {
          uid: typeof parsed.uid === 'string' ? parsed.uid : undefined,
          email: parsed.email.trim().toLowerCase(),
          role: typeof parsed.role === 'string' ? parsed.role : 'student',
        };
      }
    }
    const googleRequested = localStorage.getItem('google_auth_requested_role');
    if (!googleRequested) {
      const draftRaw = sessionStorage.getItem('edutrack_signup_draft');
      if (draftRaw) {
        const draft = JSON.parse(draftRaw);
        const draftEmail = String(draft?.formData?.email || '').trim().toLowerCase();
        if (draftEmail) {
          return {
            email: draftEmail,
            role: draft?.role === 'tutor' ? 'tutor' : 'student',
          };
        }
      }
    }
  } catch {}
  return null;
}

function setPendingSignupState(state: PendingSignupState | null) {
  if (typeof window === 'undefined') return;
  try {
    if (!state) {
      sessionStorage.removeItem(PENDING_SIGNUP_STORAGE_KEY);
    } else {
      sessionStorage.setItem(PENDING_SIGNUP_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {}
}

export const GUEST_SAVED_TUITIONS_KEY = 'edutrack_saved_tuitions_v1';
const bookingInFlightKeys = new Set<string>();

async function syncGuestSavedTuitionsOnAuth(uid: string, userData: User): Promise<User> {
  if (typeof window === 'undefined' || !uid) return userData;
  try {
    const rawGuest = localStorage.getItem(GUEST_SAVED_TUITIONS_KEY);
    if (!rawGuest) return userData;
    const parsedGuest = JSON.parse(rawGuest);
    if (!Array.isArray(parsedGuest) || parsedGuest.length === 0) {
      localStorage.removeItem(GUEST_SAVED_TUITIONS_KEY);
      return userData;
    }
    const existingSaved = Array.isArray(userData.savedTuitions) ? userData.savedTuitions : [];
    const guestClean = parsedGuest
      .map((id) => String(id || '').trim())
      .filter((id) => id.length > 0 && id.length <= 128);
    const merged = Array.from(new Set([...existingSaved, ...guestClean])).slice(0, 200);
    localStorage.removeItem(GUEST_SAVED_TUITIONS_KEY);
    if (merged.length > existingSaved.length) {
      updateDoc(doc(db, 'users', uid), { savedTuitions: merged }).catch(() => {});
      return { ...userData, savedTuitions: merged };
    }
  } catch {}
  return userData;
}

function clearEphemeralAuthStorage() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem('edutrack_signup_draft');
    sessionStorage.removeItem('edutrack_otp_challenge');
    sessionStorage.removeItem(PENDING_SIGNUP_STORAGE_KEY);
    localStorage.removeItem('google_auth_requested_role');
    localStorage.removeItem('google_auth_additional_user_data');
  } catch {}
}

async function ensureGuardianInitialStudentProfile(
  uid: string,
  userData: User
): Promise<{ userData: User; studentProfiles: StudentProfileRecord[] }> {
  if (
    userData.role !== 'student' ||
    userData.accountType !== 'guardian' ||
    userData.activeStudentProfileId ||
    !(
      cleanMeaningfulString(userData.studentName) ||
      cleanMeaningfulString(userData.studentClass) ||
      cleanMeaningfulString(userData.school)
    )
  ) {
    return { userData, studentProfiles: [] };
  }

  const spId = `sp_${uid}_${Date.now()}`;
  const nowIso = new Date().toISOString();
  const spRecord: StudentProfileRecord = cleanUndefined({
    id: spId,
    guardianId: uid,
    studentName: cleanMeaningfulString(userData.studentName) || 'Student',
    studentClass: cleanMeaningfulString(userData.studentClass) || '',
    school: cleanMeaningfulString(userData.school) || '',
    curriculum: cleanMeaningfulString(userData.curriculum || userData.group) || '',
    subjects: Array.isArray(userData.subjects) ? userData.subjects : [],
    district: cleanMeaningfulString(userData.district) || '',
    thana: cleanMeaningfulString(userData.thana) || '',
    area: cleanMeaningfulString(userData.area) || '',
    address: cleanMeaningfulString(userData.address) || '',
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  try {
    await setDoc(doc(db, 'student_profiles', spId), spRecord);
    const updatedCompletion = calculateProfileCompletion(userData, {
      studentProfiles: [spRecord],
    });
    const nextUser: User = {
      ...userData,
      activeStudentProfileId: spId,
      profileCompletionPercentage: updatedCompletion.percentage,
    };
    await updateDoc(doc(db, 'users', uid), {
      activeStudentProfileId: spId,
      profileCompletionPercentage: updatedCompletion.percentage,
    });
    return { userData: nextUser, studentProfiles: [spRecord] };
  } catch (spErr) {
    console.warn('Non-blocking: could not initialize guardian student profile:', spErr);
    return { userData, studentProfiles: [] };
  }
}

export const useAppStore = create<AppState>((set, get) => {
  // Listen for global system configurations like promotional banner & android app link
  onSnapshot(doc(db, 'system', 'config'), (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data();
      const updates: Partial<AppState> = {};
      if (data) {
        if (data.promotionalBannerText !== undefined) {
          updates.promotionalBannerText = data.promotionalBannerText;
        }
        if (data.androidAppLink !== undefined) {
          updates.androidAppLink = data.androidAppLink;
        }
        if (Object.keys(updates).length > 0) {
          set(updates);
        }
      }
    }
  }, (error) => {
    console.warn("Non-blocking: could not fetch system config:", error);
  });

  // Handle Google Redirect login results (e.g. for iframe environments or popup-blocked fallbacks)
  getRedirectResult(auth)
    .then(async (result) => {
      if (result?.user) {
        const additionalInfo = getAdditionalUserInfo(result);
        try {
          sessionStorage.setItem(
            'google_auth_redirect_is_new_user',
            additionalInfo?.isNewUser ? '1' : '0'
          );
        } catch {}
        console.log("Redirect sign-in completed successfully for:", result.user.email);
      }
    })
    .catch((error) => {
      console.error("Error processing Google redirect login result:", error);
    });

  // Listen for Auth changes
  onAuthStateChanged(auth, async (firebaseUser) => {
    if (firebaseUser) {
      // Wait for any active explicit auth flow (signup / login / Google popup) to complete
      // before reading or creating a Firestore profile document.
      if (activeAuthFlowDepth > 0 && activeAuthFlowPromise) {
        const flowWasSignup = activeAuthFlowWasSignup;
        try {
          await activeAuthFlowPromise;
        } catch {
          // Handled by caller
        }
        if (!auth.currentUser || auth.currentUser.uid !== firebaseUser.uid) {
          return;
        }
        if (get().currentUser?.id === firebaseUser.uid) {
          return;
        }
        if (flowWasSignup) {
          // Do not run fallback 'student' profile creation if an explicit signup failed or aborted
          return;
        }
      }

      // User is signed in, fetch profile
      set({ isLoading: true });
      try {
        let userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
        
        // If doc not found immediately, retry after a short delay (in case redirect is still settling)
        if (!userDoc.exists()) {
          await new Promise((r) => setTimeout(r, 450));
          userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
        }

        if (userDoc.exists()) {
          let userData = normalizeUserProfileFields({ id: firebaseUser.uid, ...userDoc.data() } as User);
          const lowercaseEmail = firebaseUser.email?.toLowerCase();
          if (lowercaseEmail === 'edutrackbangladesh@gmail.com' || lowercaseEmail === 'm13hmahadi.personal@gmail.com') {
            if (userData.role !== 'admin' || !userData.isVerified) {
              userData = { ...userData, role: 'admin', isVerified: true };
              try {
                await updateDoc(doc(db, 'users', firebaseUser.uid), { role: 'admin', isVerified: true });
              } catch (e) {
                console.error("Error upgrading main admin role in Firestore Auth observer:", e);
              }
            }
          }
          if (userData.role === 'admin') {
            if (!userData.profileImage || userData.profileImage.startsWith('https://i.pravatar.cc') || userData.profileImage.includes('googleusercontent.com') || userData.profileImage === '' || userData.profileImage === '/admin_profile.svg') {
              userData.profileImage = '/admin_profile.png';
              try {
                await updateDoc(doc(db, 'users', firebaseUser.uid), { profileImage: '/admin_profile.png' });
              } catch (e) {
                console.error("Error updating admin profile image in Firestore observer:", e);
              }
            }
          }
          const prevUserId = get().currentUser?.id;
          if (prevUserId && prevUserId !== firebaseUser.uid) {
            cleanupListeners();
            clearAuthorizedPhotoCache();
            try {
              localStorage.removeItem('edutrack_cached_home_tutors');
            } catch {}
            set({
              users: [],
              payments: [],
              sessions: [],
              withdrawals: [],
              messages: [],
              notifications: [],
              classLogs: [],
              homeworkAssignments: [],
              referrals: [],
              studentProfiles: [],
              typingStatus: {},
            });
          }
          if (userData.role === 'tutor') {
            try {
              const privateSnap = await getDoc(doc(db, 'users', firebaseUser.uid, 'private', 'media'));
              if (privateSnap.exists()) {
                userData = normalizeUserProfileFields({ ...userData, ...privateSnap.data() } as User);
              }
            } catch {}
          }
          userData = await syncGuestSavedTuitionsOnAuth(firebaseUser.uid, userData);
          set({ currentUser: userData, pendingGoogleOnboarding: null, isLoading: false, isInitialized: true });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(userData));
          } catch (e) {}
          
          // Setup real-time listeners for data
          setupListeners(firebaseUser.uid, userData.role, set, get);
        } else {
          const lowerGEmail = (firebaseUser.email || '').toLowerCase();
          const pendingSignup = getPendingSignupState();
          const requestedRoleStr = localStorage.getItem('google_auth_requested_role') as Role | null;
          // Guard: If an email+password signup created an Auth user before Firestore profile persistence finished,
          // do NOT auto-create a fallback 'student' document or grant premature dashboard access.
          if (pendingSignup && pendingSignup.email === lowerGEmail && !requestedRoleStr) {
            set({ currentUser: null, isLoading: false, isInitialized: true });
            return;
          }

          let additionalUserData: any = {};
          try {
            const storedData = localStorage.getItem('google_auth_additional_user_data');
            if (storedData) {
              additionalUserData = JSON.parse(storedData);
            }
          } catch (e) {
            console.error("Error parsing stored google additional user data:", e);
          }

          const isMainAdmin = lowerGEmail === 'edutrackbangladesh@gmail.com' || lowerGEmail === 'm13hmahadi.personal@gmail.com';
          const hasCompleteSignupData = hasSufficientGoogleSignupProfile(requestedRoleStr, additionalUserData);

          if (!isMainAdmin && !hasCompleteSignupData) {
            let redirectIsNewFlag: boolean | null = null;
            try {
              const rawFlag = sessionStorage.getItem('google_auth_redirect_is_new_user');
              if (rawFlag === '1') redirectIsNewFlag = true;
              else if (rawFlag === '0') redirectIsNewFlag = false;
              sessionStorage.removeItem('google_auth_redirect_is_new_user');
            } catch {}

            const isNewUser =
              redirectIsNewFlag !== null
                ? redirectIsNewFlag
                : isRecentlyCreatedFirebaseUser(firebaseUser);
            const destPath =
              (() => {
                try {
                  return localStorage.getItem('auth_post_login_destination') || '/dashboard';
                } catch {
                  return '/dashboard';
                }
              })();

            localStorage.removeItem('google_auth_requested_role');
            localStorage.removeItem('google_auth_additional_user_data');
            try {
              localStorage.removeItem('edutrack_cached_user');
            } catch {}

            set({
              currentUser: null,
              pendingGoogleOnboarding: {
                uid: firebaseUser.uid,
                email: firebaseUser.email || '',
                name: firebaseUser.displayName || '',
                photoURL: firebaseUser.photoURL || '',
                isNewUser,
                isMissingProfileRecovery: !isNewUser,
                destinationPath: destPath,
                preselectedRole:
                  requestedRoleStr === 'tutor'
                    ? 'tutor'
                    : requestedRoleStr === 'student'
                      ? 'student'
                      : undefined,
                preselectedAccountType:
                  additionalUserData?.accountType === 'guardian' ? 'guardian' : undefined,
              },
              isLoading: false,
              isInitialized: true,
            });
            return;
          }

          // Clean up temporary registration storage
          localStorage.removeItem('google_auth_requested_role');
          localStorage.removeItem('google_auth_additional_user_data');

          const finalRole = isMainAdmin ? 'admin' : (requestedRoleStr || 'student');
          const referralCode = `EDU-${firebaseUser.displayName ? firebaseUser.displayName.split(' ')[0].toUpperCase() : 'USER'}-${firebaseUser.uid.substring(0, 4).toUpperCase()}`;

          const sanitizedAdditionalData = { ...(additionalUserData || {}) };
          delete sanitizedAdditionalData.id;
          delete sanitizedAdditionalData.role;
          delete sanitizedAdditionalData.isVerified;
          delete sanitizedAdditionalData.nidStatus;
          delete sanitizedAdditionalData.academicStatus;
          delete sanitizedAdditionalData.isBlocked;
          delete sanitizedAdditionalData.balance;

          const redirectPhoneRaw = firebaseUser.phoneNumber || (sanitizedAdditionalData?.phone || '');
          let redirectPhoneValue = redirectPhoneRaw;
          if (redirectPhoneRaw && !isMainAdmin) {
            const claimed = await claimUniquePhoneServerFirst(redirectPhoneRaw);
            redirectPhoneValue = claimed.local11;
          }

          const rawGoogleRedirectUser: User = {
            ...sanitizedAdditionalData,
            id: firebaseUser.uid,
            email: firebaseUser.email || '',
            name: firebaseUser.displayName || (isMainAdmin ? 'Main Provider Admin' : (firebaseUser.email ? firebaseUser.email.split('@')[0] : 'EduTrack User')),
            phone: redirectPhoneValue,
            role: finalRole,
            balance: 0,
            isVerified: isMainAdmin || finalRole === 'student',
            isTrackingOn: false,
            rating: isMainAdmin ? 5 : 0,
            profileImage: isMainAdmin ? '/admin_profile.png' : (firebaseUser.photoURL || ''),
            showTour: finalRole !== 'admin',
            onboarding: {
              quickStartTour: {
                status: finalRole === 'admin' ? 'dismissed' : 'not_started',
                role: finalRole === 'student' && sanitizedAdditionalData?.accountType === 'guardian' ? 'guardian' : finalRole,
                updatedAt: new Date().toISOString(),
              },
            },
            createdAt: new Date().toISOString(),
            referralCode,
            referralPoints: 0,
            serviceDiscounts: 0,
          };

          const normalizedRedirectUser = normalizeUserProfileFields(rawGoogleRedirectUser);
          normalizedRedirectUser.profileCompletionPercentage = calculateProfileCompletion(normalizedRedirectUser).percentage;
          let cleanedUser = cleanUndefined(normalizedRedirectUser);
          try {
            await setDoc(doc(db, 'users', firebaseUser.uid), cleanedUser);
          } catch (createErr) {
            console.warn("Could not save initial user doc in onAuthStateChanged:", createErr);
          }

          const guardianInit = await ensureGuardianInitialStudentProfile(firebaseUser.uid, cleanedUser);
          cleanedUser = guardianInit.userData;

          set({
            currentUser: cleanedUser,
            users: [],
            payments: [],
            sessions: [],
            withdrawals: [],
            messages: [],
            notifications: [],
            classLogs: [],
            homeworkAssignments: [],
            referrals: [],
            studentProfiles: guardianInit.studentProfiles,
            typingStatus: {},
            isLoading: false,
            isInitialized: true,
          });

          if (cleanedUser.email && requestedRoleStr) {
            sendWelcomeMail({
              userId: cleanedUser.id,
              profileUrl: cleanedUser.role === 'tutor' ? `https://edutrackbd.vercel.app/teachers/${cleanedUser.id}` : undefined,
              email: cleanedUser.email,
              name: cleanedUser.name,
              role: cleanedUser.role,
              accountType: cleanedUser.accountType,
              studentClass: cleanedUser.studentClass,
              school: cleanedUser.school,
              university: cleanedUser.university,
              course: cleanedUser.course,
              district: cleanedUser.district,
            }).catch((mailErr) => console.error("Welcome mail error:", mailErr));
          }

          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(cleanedUser));
          } catch (e) {}
          setupListeners(firebaseUser.uid, cleanedUser.role, set, get);
        }
      } catch (error) {
        console.error('Error fetching user profile:', error);
        set({ isLoading: false, isInitialized: true });
      }
    } else {
      cleanupListeners();
      clearAuthorizedPhotoCache();
      clearEphemeralAuthStorage();
      try {
        localStorage.removeItem('edutrack_cached_user');
        localStorage.removeItem('edutrack_cached_home_tutors');
        localStorage.removeItem('edutrack_last_gps_location');
        localStorage.removeItem('auth_post_login_destination');
      } catch (e) {}
      set({
        currentUser: null,
        pendingGoogleOnboarding: null,
        users: [],
        payments: [],
        sessions: [],
        withdrawals: [],
        messages: [],
        notifications: [],
        classLogs: [],
        homeworkAssignments: [],
        referrals: [],
        studentProfiles: [],
        typingStatus: {},
        isLoading: false,
        isInitialized: true,
      });
    }
  });

  const cachedUserInitial = typeof window !== 'undefined' ? (() => {
    try {
      const raw = localStorage.getItem('edutrack_cached_user');
      return raw ? normalizeUserProfileFields(JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  })() : null;

  return {
    currentUser: cachedUserInitial,
    pendingGoogleOnboarding: null,
    users: [],
    payments: [],
    sessions: [],
    withdrawals: [],
    messages: [],
    notifications: [],
    classLogs: [],
    homeworkAssignments: [],
    referrals: [],
    studentProfiles: [],
    isLoading: false,
    isInitialized: true,
    isLoggingOut: false,
    adminPreviewRole: 'none' as AdminPreviewRole,
    adminPreviewTutorVerified: true,
    adminPreviewNotice: null as string | null,
    typingStatus: {},
    theme: (typeof window !== 'undefined' ? (localStorage.getItem('theme') as 'light' | 'dark' || 'light') : 'light'),

    promotionalBannerText: "0% COMMISSION FOR INTERNATIONAL ISLAMIC UNIVERSITY CHITTAGONG (IIUC) STUDENTS  • JOIN AS A TUTOR TODAY AND GET 0% COMMISSION FOR THE FIRST 3 MONTHS! • VERIFIED EXPERT MENTORS AVAILABLE IN OUR NEAR • ",
    androidAppLink: "https://github.com/m13hmahadi250/EduTrack-Bangladesh-APP/releases/download/edutrackbd/EduTrack.Bangladesh.apk",

    setAdminPreviewRole: (role: AdminPreviewRole) => {
      const current = get().currentUser;
      const safeRole = resolveSafeAdminPreviewRole(current, role);
      set({
        adminPreviewRole: safeRole,
        adminPreviewNotice: null,
      });
    },

    setAdminPreviewTutorVerified: (verified: boolean) => {
      if (!canUseAdminPreview(get().currentUser)) return;
      set({ adminPreviewTutorVerified: Boolean(verified) });
    },

    exitAdminPreview: () => {
      set({
        adminPreviewRole: 'none',
        adminPreviewNotice: null,
      });
    },

    showAdminPreviewNotice: (message?: string) => {
      const text = message || ADMIN_PREVIEW_BLOCKED_MESSAGE;
      set({ adminPreviewNotice: text });
      if (typeof window !== 'undefined') {
        const prevTimer = (window as any).__edutrackPreviewNoticeTimer;
        if (prevTimer) window.clearTimeout(prevTimer);
        (window as any).__edutrackPreviewNoticeTimer = window.setTimeout(() => {
          if (get().adminPreviewNotice === text) {
            set({ adminPreviewNotice: null });
          }
        }, 4500);
      }
    },

    clearAdminPreviewNotice: () => {
      set({ adminPreviewNotice: null });
    },

    updatePromotionalBannerText: async (text: string) => {
      try {
        await setDoc(doc(db, 'system', 'config'), { promotionalBannerText: text }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'system/config');
      }
    },

    updateAndroidAppLink: async (link: string) => {
      try {
        await setDoc(doc(db, 'system', 'config'), { androidAppLink: link }, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'system/config');
      }
    },

    toggleTheme: () => {
      const currentTheme = get().theme;
      const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
      if (typeof window !== 'undefined') {
        localStorage.setItem('theme', nextTheme);
        const root = document.documentElement;
        const prefersReduced =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        if (!prefersReduced) {
          root.classList.add('theme-transitioning');
          const prevTimer = (window as any).__edutrackThemeTimer;
          if (prevTimer) window.clearTimeout(prevTimer);
          (window as any).__edutrackThemeTimer = window.setTimeout(() => {
            root.classList.remove('theme-transitioning');
          }, 280);
        }

        if (nextTheme === 'dark') {
          root.classList.add('dark');
          root.style.colorScheme = 'dark';
        } else {
          root.classList.remove('dark');
          root.style.colorScheme = 'light';
        }

        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
          metaTheme.setAttribute('content', nextTheme === 'dark' ? '#0B132B' : '#0D5BFF');
        }
      }
      set({ theme: nextTheme });
    },

    fetchReferrals: async () => {
      const currentUser = get().currentUser;
      if (!currentUser) return;
      try {
        let q;
        if (currentUser.role === 'admin') {
          q = query(collection(db, 'referrals'), limit(200));
        } else {
          q = query(collection(db, 'referrals'), where('referrerId', '==', currentUser.id), limit(100));
        }
        const snapshot = await getDocs(q);
        const referrals = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as Referral));
        set({ referrals });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, 'referrals');
      }
    },

    createReferralInvite: async (name: string, email: string, refereeRole: 'student' | 'tutor') => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      const currentUser = get().currentUser;
      if (!currentUser) throw new Error("Must be logged in to invite colleagues");
      
      const referralId = `ref_invite_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const referralData: Referral = {
        id: referralId,
        referrerId: currentUser.id,
        referrerName: currentUser.name,
        referrerRole: currentUser.role as 'student' | 'tutor',
        refereeName: name,
        refereeEmail: email.trim().toLowerCase(),
        refereeRole,
        status: 'pending',
        rewardType: 'none',
        rewardValue: 0,
        createdAt: new Date().toISOString()
      };
      
      try {
        await setDoc(doc(db, 'referrals', referralId), referralData);
        
        await get().sendNotification(
          currentUser.id,
          'Referral Invitation Created',
          `You've sent an invitation to ${name} (${email}). You'll get rewarded once they sign up!`,
          'success'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `referrals/${referralId}`);
      }
    },

    processReferralSignUp: async (refereeId: string, refereeName: string, refereeEmail: string, refereeRole: 'student' | 'tutor', referrerCodeOrId: string) => {
      if (!referrerCodeOrId) return;

      try {
        const fbUser = auth.currentUser;
        if (!fbUser) return;
        const idToken = await fbUser.getIdToken();
        const res = await fetch('/api/referrals/resolve-referrer', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ referrerCodeOrId }),
        });
        const { data } = await parseApiResponse(res);
        const referrerUser = data?.referrer as { id: string; name: string; role: 'student' | 'tutor' } | null;

        if (!res.ok || !referrerUser || !referrerUser.id) {
          console.warn('No referrer found matching:', referrerCodeOrId);
          return;
        }

        if (referrerUser.id === refereeId) {
          console.warn('Self referral is not allowed');
          return;
        }

        const cleanEmail = refereeEmail.trim().toLowerCase();
        const referralId = `ref_join_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

        const referralData: Referral = {
          id: referralId,
          referrerId: referrerUser.id,
          referrerName: referrerUser.name || 'EduTrack Member',
          referrerRole: referrerUser.role === 'tutor' ? 'tutor' : 'student',
          refereeId,
          refereeName,
          refereeEmail: cleanEmail,
          refereeRole,
          status: 'joined',
          createdAt: new Date().toISOString(),
        };

        await setDoc(doc(db, 'referrals', referralId), referralData);

        const rewardMessage =
          referrerUser.role === 'tutor'
            ? `Your friend ${refereeName} joined EduTrack using your referral! Once verified, Featured Tutor points will be credited.`
            : `Your friend ${refereeName} joined EduTrack using your referral!`;

        await get().sendNotification(
          referrerUser.id,
          'Referral Joined! 🎉',
          rewardMessage,
          'success'
        );
      } catch (error) {
        console.error('Error processing referral signup:', error);
      }
    },

    setLoading: (loading) => set({ isLoading: loading }),

    login: async (email, password) => {
      return runWithAuthFlowGuard({ isSignup: false }, async () => {
        set({ isLoading: true });
        const trimmedEmail = email.trim();
        try {
          const result = await signInWithEmailAndPassword(auth, trimmedEmail, password);
          const firebaseUser = result.user;

          // Retrieve the user document from Firestore
          let userDoc = await retryOnTransientFirestoreError(() => getDoc(doc(db, 'users', firebaseUser.uid)));
          if (!userDoc.exists()) {
            // Short retry in case it's in flight
            await new Promise((r) => setTimeout(r, 400));
            userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
          }

          let userData: User;
          if (userDoc.exists()) {
            userData = normalizeUserProfileFields({ id: firebaseUser.uid, ...userDoc.data() } as User);
            const lowerEmail = trimmedEmail.toLowerCase();
            if (lowerEmail === 'edutrackbangladesh@gmail.com' || lowerEmail === 'm13hmahadi.personal@gmail.com') {
              if (userData.role !== 'admin' || !userData.isVerified) {
                userData = { ...userData, role: 'admin', isVerified: true };
                try {
                  await updateDoc(doc(db, 'users', firebaseUser.uid), { role: 'admin', isVerified: true });
                } catch (e) {
                  console.error("Error upgrading main admin role in login:", e);
                }
              }
            }
            if (userData.role === 'tutor') {
              try {
                const privateSnap = await getDoc(doc(db, 'users', firebaseUser.uid, 'private', 'media'));
                if (privateSnap.exists()) {
                  userData = normalizeUserProfileFields({ ...userData, ...privateSnap.data() } as User);
                }
              } catch {}
            }
            userData = await syncGuestSavedTuitionsOnAuth(firebaseUser.uid, userData);
          } else {
            // Self-heal user document if user authenticated in Firebase Auth
            const lowerEmail = trimmedEmail.toLowerCase();
            const isMainAdmin = lowerEmail === 'edutrackbangladesh@gmail.com' || lowerEmail === 'm13hmahadi.personal@gmail.com';
            const finalRole: Role = isMainAdmin ? 'admin' : 'student';
            const referralCode = `EDU-${firebaseUser.displayName ? firebaseUser.displayName.split(' ')[0].toUpperCase() : 'USER'}-${firebaseUser.uid.substring(0, 4).toUpperCase()}`;
            
            userData = normalizeUserProfileFields({
              id: firebaseUser.uid,
              email: lowerEmail,
              name: (firebaseUser.displayName || (isMainAdmin ? 'Main Provider Admin' : lowerEmail.split('@')[0])).slice(0, 128),
              phone: firebaseUser.phoneNumber || '',
              role: finalRole,
              balance: 0,
              isVerified: isMainAdmin || finalRole === 'student',
              isTrackingOn: false,
              rating: isMainAdmin ? 5 : 0,
              profileImage: isMainAdmin ? '/admin_profile.png' : (firebaseUser.photoURL || ''),
              showTour: finalRole !== 'admin',
              onboarding: {
                quickStartTour: {
                  status: finalRole === 'admin' ? 'dismissed' : 'not_started',
                  role: finalRole,
                  updatedAt: new Date().toISOString(),
                },
              },
              createdAt: new Date().toISOString(),
              referralCode,
              referralPoints: 0,
              serviceDiscounts: 0,
            });

            try {
              await setDoc(doc(db, 'users', firebaseUser.uid), cleanUndefined(userData));
            } catch (createErr) {
              console.warn("Could not save initial user doc in login:", createErr);
            }
          }

          cleanupListeners();
          clearAuthorizedPhotoCache();
          // Reset stale collection slices before binding authenticated user's listeners
          set({
            currentUser: userData,
            users: [],
            payments: [],
            sessions: [],
            withdrawals: [],
            messages: [],
            notifications: [],
            classLogs: [],
            homeworkAssignments: [],
            referrals: [],
            typingStatus: {},
            isLoading: false,
            isInitialized: true,
          });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(userData));
            localStorage.removeItem('edutrack_cached_home_tutors');
          } catch (e) {}

          // Setup real-time listeners for data
          setupListeners(firebaseUser.uid, userData.role, set, get);
        } catch (error: any) {
          set({ isLoading: false });
          throw error;
        }
      });
    },

    loginWithGoogle: async (requestedRole, additionalUserData, destinationPath) => {
      return runWithAuthFlowGuard({ isSignup: false }, async (): Promise<GoogleLoginOutcome> => {
        set({ isLoading: true });

      // Store intended post-login destination in localStorage before initiating Google auth / redirect
      const destinationToStore = destinationPath || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('redirect') : null) || '/dashboard';
      try {
        localStorage.setItem('auth_post_login_destination', destinationToStore);
      } catch (e) {
        console.error("Error storing auth post-login destination in localStorage:", e);
      }

      // Store registration details in localStorage to persist across redirect if fallback happens
      if (requestedRole) {
        localStorage.setItem('google_auth_requested_role', requestedRole);
      } else {
        localStorage.removeItem('google_auth_requested_role');
      }
      if (additionalUserData) {
        localStorage.setItem('google_auth_additional_user_data', JSON.stringify(additionalUserData));
      } else {
        localStorage.removeItem('google_auth_additional_user_data');
      }

      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });

        let firebaseUser: FirebaseUser | null = null;
        let isNewAuthUser = false;
        try {
          const result = await signInWithPopup(auth, provider);
          firebaseUser = result.user;
          isNewAuthUser = Boolean(getAdditionalUserInfo(result)?.isNewUser);
        } catch (popupErr: any) {
          console.warn("signInWithPopup failed, falling back to signInWithRedirect:", popupErr);
          const popupErrStr = String(popupErr).toLowerCase();
          const popupErrCode = (popupErr?.code || '').toLowerCase();
          
          if (
            popupErrCode === 'auth/popup-closed-by-user' || 
            popupErrCode === 'auth/cancelled-popup-request' ||
            popupErrCode === 'auth/account-exists-with-different-credential' ||
            popupErrCode === 'auth/user-disabled' ||
            popupErrStr.includes('popup-closed-by-user') ||
            popupErrStr.includes('popup closed by user')
          ) {
            set({ isLoading: false });
            throw popupErr;
          }

          // Fallback to redirect if popup is blocked
          await signInWithRedirect(auth, provider);
          return 'redirecting';
        }

        if (firebaseUser) {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);

          let userData: User;
          let googleStudentProfiles: StudentProfileRecord[] = [];
          if (userDoc.exists()) {
            userData = normalizeUserProfileFields({ id: firebaseUser.uid, ...userDoc.data() } as User);
            const lowercaseEmail = firebaseUser.email?.toLowerCase();
            if (lowercaseEmail === 'edutrackbangladesh@gmail.com' || lowercaseEmail === 'm13hmahadi.personal@gmail.com') {
              if (userData.role !== 'admin' || !userData.isVerified) {
                userData = { ...userData, role: 'admin', isVerified: true };
                try {
                  await updateDoc(userDocRef, { role: 'admin', isVerified: true });
                } catch (e) {
                  console.error("Error updating admin role in Google login:", e);
                }
              }
            }
            if (userData.role === 'tutor') {
              try {
                const privateSnap = await getDoc(doc(db, 'users', firebaseUser.uid, 'private', 'media'));
                if (privateSnap.exists()) {
                  userData = normalizeUserProfileFields({ ...userData, ...privateSnap.data() } as User);
                }
              } catch {}
            }
          } else {
            const lowerGEmail = firebaseUser.email?.toLowerCase();
            const isMainAdmin = lowerGEmail === 'edutrackbangladesh@gmail.com' || lowerGEmail === 'm13hmahadi.personal@gmail.com';
            const hasCompleteSignupData = hasSufficientGoogleSignupProfile(requestedRole, additionalUserData);

            // Brand-new Google user OR existing Firebase Auth user without a Firestore profile:
            // Do NOT silently drop them into an incomplete student dashboard. Guide them through role + profile setup.
            if (!isMainAdmin && !hasCompleteSignupData) {
              cleanupListeners();
              clearAuthorizedPhotoCache();
              try {
                localStorage.removeItem('edutrack_cached_user');
                localStorage.removeItem('google_auth_requested_role');
                localStorage.removeItem('google_auth_additional_user_data');
              } catch {}
              set({
                currentUser: null,
                pendingGoogleOnboarding: {
                  uid: firebaseUser.uid,
                  email: firebaseUser.email || '',
                  name: firebaseUser.displayName || '',
                  photoURL: firebaseUser.photoURL || '',
                  isNewUser: isNewAuthUser,
                  isMissingProfileRecovery: !isNewAuthUser,
                  destinationPath: destinationToStore,
                  preselectedRole:
                    requestedRole === 'tutor'
                      ? 'tutor'
                      : requestedRole === 'student'
                        ? 'student'
                        : undefined,
                  preselectedAccountType:
                    additionalUserData?.accountType === 'guardian' ? 'guardian' : undefined,
                },
                isLoading: false,
                isInitialized: true,
              });
              return 'onboarding_required';
            }

            const finalRole = isMainAdmin ? 'admin' : (requestedRole || 'student');
            const referralCode = `EDU-${firebaseUser.displayName ? firebaseUser.displayName.split(' ')[0].toUpperCase() : 'USER'}-${firebaseUser.uid.substring(0, 4).toUpperCase()}`;

            const sanitizedAdditionalData = { ...(additionalUserData || {}) };
            delete sanitizedAdditionalData.id;
            delete sanitizedAdditionalData.role;
            delete sanitizedAdditionalData.isVerified;
            delete sanitizedAdditionalData.nidStatus;
            delete sanitizedAdditionalData.academicStatus;
            delete sanitizedAdditionalData.isBlocked;
            delete sanitizedAdditionalData.balance;

            if (!isMainAdmin && firebaseUser.email) {
              await assertAllowedEmailViaPolicy(firebaseUser.email);
            }

            const googleRawPhone = firebaseUser.phoneNumber || (sanitizedAdditionalData?.phone || '');
            let canonicalGooglePhone = googleRawPhone;
            if (googleRawPhone && !isMainAdmin) {
              const claimedPhone = await claimUniquePhoneServerFirst(googleRawPhone);
              canonicalGooglePhone = claimedPhone.local11;
            }

            const rawGoogleUser: User = {
              ...sanitizedAdditionalData,
              id: firebaseUser.uid,
              email: firebaseUser.email!,
              name: firebaseUser.displayName || (isMainAdmin ? 'Main Provider Admin' : 'Google User'),
              phone: canonicalGooglePhone,
              role: finalRole,
              balance: 0,
              isVerified: isMainAdmin || finalRole === 'student',
              isTrackingOn: false,
              rating: isMainAdmin ? 5 : 0,
              profileImage: isMainAdmin ? '/admin_profile.png' : (firebaseUser.photoURL || ''),
              showTour: finalRole !== 'admin',
              onboarding: {
                quickStartTour: {
                  status: finalRole === 'admin' ? 'dismissed' : 'not_started',
                  role: finalRole === 'student' && sanitizedAdditionalData?.accountType === 'guardian' ? 'guardian' : finalRole,
                  updatedAt: new Date().toISOString(),
                },
              },
              createdAt: new Date().toISOString(),
              referralCode,
              referralPoints: 0,
              serviceDiscounts: 0,
            };
            const newUser = normalizeUserProfileFields(rawGoogleUser);
            const initialCompletion = calculateProfileCompletion(newUser);
            newUser.profileCompletionPercentage = initialCompletion.percentage;

            const cleanedUser = cleanUndefined(newUser);
            await setDoc(userDocRef, cleanedUser);
            userData = cleanedUser;

            const guardianInit = await ensureGuardianInitialStudentProfile(firebaseUser.uid, userData);
            userData = guardianInit.userData;
            googleStudentProfiles = guardianInit.studentProfiles;

            if (userData.email) {
              sendWelcomeMail({
                userId: userData.id,
                profileUrl: userData.role === 'tutor' ? `https://edutrackbd.vercel.app/teachers/${userData.id}` : undefined,
                email: userData.email,
                name: userData.name,
                role: userData.role,
                accountType: userData.accountType,
                studentClass: userData.studentClass,
                school: userData.school,
                university: userData.university,
                course: userData.course,
                district: userData.district,
              }).catch((mailErr) => console.error("Welcome mail error on Google Auth:", mailErr));
            }
          }

          cleanupListeners();
          clearAuthorizedPhotoCache();
          set({
            currentUser: userData,
            pendingGoogleOnboarding: null,
            users: [],
            payments: [],
            sessions: [],
            withdrawals: [],
            messages: [],
            notifications: [],
            classLogs: [],
            homeworkAssignments: [],
            referrals: [],
            studentProfiles: googleStudentProfiles,
            typingStatus: {},
            isLoading: false,
            isInitialized: true,
          });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(userData));
            localStorage.removeItem('edutrack_cached_home_tutors');
          } catch (e) {}
          localStorage.removeItem('google_auth_requested_role');
          localStorage.removeItem('google_auth_additional_user_data');
          setupListeners(firebaseUser.uid, userData.role, set, get);
          return 'signed_in';
        }
        return 'redirecting';
      } catch (error: any) {
        if (error?.code && !String(error.message || '').includes('closed')) {
          console.error("Error initiating Google sign-in:", error);
        }
        set({ isLoading: false });
        throw error;
      }
      });
    },

    completeGoogleOnboarding: async (payload) => {
      return runWithAuthFlowGuard({ isSignup: true }, async () => {
        const firebaseUser = auth.currentUser;
        const pending = get().pendingGoogleOnboarding;
        if (!firebaseUser || !pending || firebaseUser.uid !== pending.uid) {
          throw new Error('Your Google sign-in session has expired. Please sign in with Google again.');
        }

        set({ isLoading: true });
        try {
          // Strict role allowlist: never allow self-assignment to admin
          const finalRole: 'student' | 'tutor' =
            payload.selectedRole === 'tutor' ? 'tutor' : 'student';
          const accountType: AccountType | undefined =
            finalRole === 'student'
              ? payload.selectedRole === 'guardian'
                ? 'guardian'
                : 'student'
              : undefined;

          const accountEmail = firebaseUser.email || pending.email;
          if (accountEmail) {
            await assertAllowedEmailViaPolicy(accountEmail);
          }

          const cleanName = cleanMeaningfulString(payload.name) || pending.name || 'EduTrack User';
          const claimedPhone = await claimUniquePhoneServerFirst(payload.phone);
          const cleanPhone = claimedPhone.local11;
          const cleanDistrict = cleanMeaningfulString(payload.district);
          const cleanArea = cleanMeaningfulString(payload.area);
          const cleanThana = cleanMeaningfulString(payload.thana) || cleanArea;
          const cleanSubjects = Array.isArray(payload.subjects)
            ? payload.subjects.map((s) => cleanMeaningfulString(s)).filter(Boolean)
            : [];
          const cleanClasses = Array.isArray(payload.classes)
            ? payload.classes.map((c) => cleanMeaningfulString(c)).filter(Boolean)
            : [];

          const referralCode = `EDU-${cleanName.split(' ')[0].toUpperCase().replace(/[^A-Z0-9]/g, '') || 'USER'}-${firebaseUser.uid.substring(0, 4).toUpperCase()}`;

          const rawUser: User = {
            id: firebaseUser.uid,
            email: accountEmail,
            name: cleanName,
            phone: cleanPhone,
            role: finalRole,
            ...(accountType ? { accountType } : {}),
            district: cleanDistrict,
            area: cleanArea || undefined,
            thana: cleanThana || undefined,
            ...(finalRole === 'student'
              ? {
                  school: cleanMeaningfulString(payload.school) || undefined,
                  studentClass: cleanMeaningfulString(payload.studentClass) || undefined,
                  curriculum: cleanMeaningfulString(payload.curriculum) || 'Bangla Medium',
                  subjects: cleanSubjects,
                  subject: cleanSubjects.join(', ') || undefined,
                  ...(accountType === 'guardian' && cleanMeaningfulString(payload.childName)
                    ? {
                        guardianName: cleanName,
                        studentName: cleanMeaningfulString(payload.childName),
                      }
                    : {}),
                }
              : {
                  university: cleanMeaningfulString(payload.university) || undefined,
                  course: cleanMeaningfulString(payload.course) || undefined,
                  subjects: cleanSubjects,
                  classes: cleanClasses,
                  teachingAreas: cleanArea ? [cleanArea] : cleanDistrict ? [cleanDistrict] : [],
                  teachingMode: payload.teachingMode || 'Home & Online',
                  ...(payload.hourlyRate && payload.hourlyRate > 0 ? { hourlyRate: Number(payload.hourlyRate) } : {}),
                }),
            balance: 0,
            // Tutors ALWAYS require Admin Approval after One-Document submission; Students/Guardians are immediately active
            isVerified: finalRole === 'student',
            isTrackingOn: false,
            rating: 0,
            profileImage: pending.photoURL || '',
            showTour: true,
            onboarding: {
              quickStartTour: {
                status: 'not_started',
                role: payload.selectedRole,
                updatedAt: new Date().toISOString(),
              },
            },
            createdAt: new Date().toISOString(),
            referralCode,
            referralPoints: 0,
            serviceDiscounts: 0,
          };

          const normalized = normalizeUserProfileFields(rawUser);
          normalized.profileCompletionPercentage = calculateProfileCompletion(normalized).percentage;
          const cleanedUser = cleanUndefined(normalized);

          const userDocRef = doc(db, 'users', firebaseUser.uid);
          await setDoc(userDocRef, cleanedUser);

          let finalUserData = cleanedUser;
          let studentProfilesList: StudentProfileRecord[] = [];
          if (finalRole === 'student' && accountType === 'guardian') {
            const guardianInit = await ensureGuardianInitialStudentProfile(firebaseUser.uid, finalUserData);
            finalUserData = guardianInit.userData;
            studentProfilesList = guardianInit.studentProfiles;
          }

          if (finalUserData.email) {
            sendWelcomeMail({
              userId: finalUserData.id,
              profileUrl:
                finalUserData.role === 'tutor'
                  ? `https://edutrackbd.vercel.app/teachers/${finalUserData.id}`
                  : undefined,
              email: finalUserData.email,
              name: finalUserData.name,
              role: finalUserData.role,
              accountType: finalUserData.accountType,
              studentClass: finalUserData.studentClass,
              school: finalUserData.school,
              university: finalUserData.university,
              course: finalUserData.course,
              district: finalUserData.district,
            }).catch((mailErr) => console.error('Welcome mail error on Google onboarding:', mailErr));
          }

          cleanupListeners();
          clearAuthorizedPhotoCache();
          set({
            currentUser: finalUserData,
            pendingGoogleOnboarding: null,
            users: [],
            payments: [],
            sessions: [],
            withdrawals: [],
            messages: [],
            notifications: [],
            classLogs: [],
            homeworkAssignments: [],
            referrals: [],
            studentProfiles: studentProfilesList,
            typingStatus: {},
            isLoading: false,
            isInitialized: true,
          });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(finalUserData));
            localStorage.removeItem('edutrack_cached_home_tutors');
          } catch {}
          setupListeners(firebaseUser.uid, finalUserData.role, set, get);
          return finalUserData;
        } catch (err) {
          set({ isLoading: false });
          throw err;
        }
      });
    },

    cancelGoogleOnboarding: async () => {
      cleanupListeners();
      clearAuthorizedPhotoCache();
      clearEphemeralAuthStorage();
      try {
        await signOut(auth);
      } catch (e) {
        console.warn('Cancel Google onboarding signOut warning:', e);
      }
      set({
        currentUser: null,
        pendingGoogleOnboarding: null,
        isLoading: false,
        isInitialized: true,
      });
    },

    loginAsDemo: async (_role: Role) => {
      set({ isLoading: false });
      throw new Error('Quick demo login is disabled for security. Please sign in with your verified EduTrack account.');
    },

    logout: async () => {
      const prevUid = get().currentUser?.id;
      set({ isLoggingOut: true });
      cleanupListeners();
      clearAuthorizedPhotoCache();
      clearEphemeralAuthStorage();
      try {
        localStorage.removeItem('edutrack_cached_user');
        localStorage.removeItem('edutrack_cached_home_tutors');
        localStorage.removeItem('edutrack_last_gps_location');
        localStorage.removeItem('auth_post_login_destination');
        if (prevUid) {
          localStorage.removeItem(`edutrack_offline_cache_${prevUid}`);
        }
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_AUTH_CACHE' });
        }
      } catch (e) {}
      // Allow the UI logout transition animation to execute smoothly
      await new Promise((resolve) => setTimeout(resolve, 600));
      try {
        await signOut(auth);
      } catch (e) {
        console.warn('Sign out warning:', e);
      }
      set({
        currentUser: null,
        pendingGoogleOnboarding: null,
        adminPreviewRole: 'none',
        adminPreviewTutorVerified: true,
        adminPreviewNotice: null,
        users: [],
        payments: [],
        sessions: [],
        withdrawals: [],
        messages: [],
        notifications: [],
        classLogs: [],
        homeworkAssignments: [],
        referrals: [],
        studentProfiles: [],
        typingStatus: {},
        isLoggingOut: false,
      });
    },

    signup: async (userData, password, referredByCode, otpProof) => {
      return runWithAuthFlowGuard({ isSignup: true }, async () => {
        set({ isLoading: true });
        try {
          const cleanEmail = String(userData.email || '').trim().toLowerCase().slice(0, 128);
          await assertAllowedEmailViaPolicy(cleanEmail);

          // Enforce strong password policy (>= 15 chars, preserves whitespace, rejects weak/common patterns)
          const pwEval = evaluatePasswordStrength(password, {
            email: cleanEmail,
            name: userData.name,
            phone: userData.phone,
          });
          if (!pwEval.valid) {
            throw new AuthApiError(pwEval.error || 'Please choose a stronger password (at least 15 characters).', {
              code: pwEval.code || 'PASSWORD_COMMON_OR_WEAK',
              isFormattedUserMessage: true,
            });
          }

          // Server-side password validation before creating Firebase Auth account
          try {
            const valRes = await fetch('/api/auth/validate-password', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                password,
                email: cleanEmail,
                name: userData.name,
                phone: userData.phone,
              }),
            });
            const { data: valData, status: valStatus } = await parseApiResponse(valRes);
            if (valStatus === 400 || valData?.valid === false) {
              throw new AuthApiError(
                valData?.error || 'Please choose a stronger password (at least 15 characters).',
                {
                  code: valData?.code || 'PASSWORD_COMMON_OR_WEAK',
                  status: 400,
                  isFormattedUserMessage: true,
                }
              );
            }
          } catch (valErr: any) {
            if (valErr instanceof AuthApiError) throw valErr;
            // Ignore transient network errors if offline
          }

          const rawPhoneInput = String(userData.phone || '').trim();
          const phoneNorm = rawPhoneInput ? normalizeBdPhoneDetails(rawPhoneInput) : null;
          if (rawPhoneInput && phoneNorm && !phoneNorm.valid) {
            throw new AuthApiError(phoneNorm.error || 'Please enter a valid 11-digit Bangladeshi mobile number.', {
              code: 'INVALID_PHONE',
              isFormattedUserMessage: true,
            });
          }

          // Determine authorized role before Auth/Firestore operations
          let finalRole: Role = userData.role === 'tutor' ? 'tutor' : 'student';
          if (cleanEmail === 'edutrackbangladesh@gmail.com' || cleanEmail === 'm13hmahadi.personal@gmail.com') {
            finalRole = 'admin';
          }

          setPendingSignupState({ email: cleanEmail, role: finalRole });

          let uid = '';
          let existingUserDocData: Record<string, any> | null = null;
          let signedInForRecovery = false;

          // 1. Reuse already-authenticated session if this browser is recovering an incomplete signup for the same email
          if (auth.currentUser && auth.currentUser.email?.toLowerCase() === cleanEmail) {
            uid = auth.currentUser.uid;
            signedInForRecovery = true;
          } else {
            try {
              const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
              uid = result.user.uid;
              setPendingSignupState({ uid, email: cleanEmail, role: finalRole });
            } catch (authErr: any) {
              const code = authErr?.code || '';
              const errStr = String(authErr).toLowerCase();
              if (code === 'auth/email-already-in-use' || errStr.includes('email-already-in-use')) {
                try {
                  const signinRes = await signInWithEmailAndPassword(auth, cleanEmail, password);
                  uid = signinRes.user.uid;
                  signedInForRecovery = true;
                  setPendingSignupState({ uid, email: cleanEmail, role: finalRole });
                } catch (signinErr: any) {
                  const signinCode = signinErr?.code || '';
                  if (
                    signinCode === 'auth/wrong-password' ||
                    signinCode === 'auth/invalid-credential' ||
                    signinCode === 'auth/user-disabled' ||
                    signinCode === 'auth/too-many-requests'
                  ) {
                    throw new AuthApiError('An account with this email already exists. Please sign in instead.', {
                      code: 'auth/email-already-in-use',
                      isFormattedUserMessage: true,
                    });
                  }
                  throw signinErr;
                }
              } else if (code === 'auth/weak-password' || errStr.includes('weak-password')) {
                throw new AuthApiError('Please choose a stronger password with at least 15 characters.', {
                  code: 'auth/weak-password',
                  isFormattedUserMessage: true,
                });
              } else if (code === 'auth/invalid-email' || errStr.includes('invalid-email')) {
                throw new AuthApiError('Please enter a valid email address.', {
                  code: 'auth/invalid-email',
                  isFormattedUserMessage: true,
                });
              } else {
                throw authErr;
              }
            }
          }

          // Sync Brevo 6-digit OTP verification onto Firebase Auth email_verified claim before Firestore writes
          if (auth.currentUser && !auth.currentUser.emailVerified && otpProof?.verificationToken && otpProof?.challengeId) {
            try {
              const idToken = await auth.currentUser.getIdToken();
              const confirmRes = await fetch('/api/auth/confirm-email-verified', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                  verificationToken: otpProof.verificationToken,
                  challengeId: otpProof.challengeId,
                }),
              });
              if (confirmRes.ok) {
                await auth.currentUser.reload().catch(() => {});
                await auth.currentUser.getIdToken(true);
              }
            } catch (confirmErr) {
              console.warn('Non-fatal email_verified sync skipped:', confirmErr);
            }
          }

          // 2. Check existing Firestore profile outside credential-check catch so real Firestore errors surface cleanly
          if (signedInForRecovery && uid) {
            const existingDoc = await retryOnTransientFirestoreError(() => getDoc(doc(db, 'users', uid)));
            if (existingDoc.exists()) {
              const existingData = existingDoc.data();
              existingUserDocData = existingData;
              const existingRole = existingData?.role;
              const existingProfileExists = Boolean(
                existingRole &&
                  cleanMeaningfulString(existingData?.name) &&
                  cleanMeaningfulString(existingData?.phone)
              );

              if (existingRole && existingRole !== finalRole) {
                await signOut(auth).catch(() => {});
                throw new AuthApiError('An account with this email already exists. Please sign in instead.', {
                  code: 'auth/email-already-in-use',
                  isFormattedUserMessage: true,
                });
              }

              if (existingProfileExists) {
                let needsSubdocRecovery = false;
                if (finalRole === 'tutor') {
                  const privMedia = await getDoc(doc(db, 'users', uid, 'private', 'media')).catch(() => null);
                  if (!privMedia?.exists()) {
                    needsSubdocRecovery = true;
                  }
                } else if (finalRole === 'student' && userData.accountType === 'guardian' && !existingData?.activeStudentProfileId) {
                  needsSubdocRecovery = true;
                }

                if (!needsSubdocRecovery) {
                  await signOut(auth).catch(() => {});
                  throw new AuthApiError('An account with this email already exists. Please sign in instead.', {
                    code: 'auth/email-already-in-use',
                    isFormattedUserMessage: true,
                  });
                }
              }
            }
          }

          // Strip protected server-controlled and role-mismatched fields so Firestore security rules never reject signup
          const sanitizedInput: Record<string, any> = { ...(userData as Record<string, any>) };
          delete sanitizedInput.id;
          delete sanitizedInput.role;
          delete sanitizedInput.balance;
          delete sanitizedInput.isVerified;
          delete sanitizedInput.isBlocked;
          delete sanitizedInput.nidStatus;
          delete sanitizedInput.academicStatus;
          delete sanitizedInput.rating;
          delete sanitizedInput.totalRatings;
          delete sanitizedInput.ratingSum;
          delete (sanitizedInput as any).password;

          if (finalRole === 'tutor') {
            delete sanitizedInput.accountType;
            delete sanitizedInput.guardianRelationship;
            delete sanitizedInput.studentName;
            delete sanitizedInput.studentClass;
          }

          // Atomically claim unique BD phone number in global registry BEFORE writing user profile
          if (phoneNorm && phoneNorm.valid) {
            const claimed = await claimUniquePhoneServerFirst(
              phoneNorm.local11,
              existingUserDocData?.phone ? String(existingUserDocData.phone) : undefined
            );
            sanitizedInput.phone = claimed.local11;
          }
          if (typeof sanitizedInput.whatsappNumber === 'string' && sanitizedInput.whatsappNumber.trim()) {
            const waNorm = normalizeBdPhoneDetails(sanitizedInput.whatsappNumber);
            if (waNorm.valid) {
              sanitizedInput.whatsappNumber = waNorm.local11;
            }
          }

          const cleanName = (cleanMeaningfulString(sanitizedInput.name) || String(sanitizedInput.name || '').trim() || cleanEmail.split('@')[0]).slice(0, 128);
          const referralPrefix = cleanName.split(' ')[0].replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'USER';
          const referralCode =
            (existingUserDocData?.referralCode && String(existingUserDocData.referralCode)) ||
            `EDU-${referralPrefix.slice(0, 12)}-${uid.substring(0, 4).toUpperCase()}`;

          const rawNewUser: User = {
            ...sanitizedInput,
            id: uid,
            email: existingUserDocData?.email || cleanEmail,
            name: cleanName,
            role: (existingUserDocData?.role as Role) || finalRole,
            balance: typeof existingUserDocData?.balance === 'number' ? existingUserDocData.balance : 0,
            isVerified:
              typeof existingUserDocData?.isVerified === 'boolean'
                ? existingUserDocData.isVerified
                : finalRole === 'admin' || finalRole === 'student',
            isTrackingOn: typeof existingUserDocData?.isTrackingOn === 'boolean' ? existingUserDocData.isTrackingOn : false,
            rating: typeof existingUserDocData?.rating === 'number' ? existingUserDocData.rating : 0,
            showTour: typeof existingUserDocData?.showTour === 'boolean' ? existingUserDocData.showTour : finalRole !== 'admin',
            onboarding: existingUserDocData?.onboarding || {
              quickStartTour: {
                status: existingUserDocData?.showTour === false || finalRole === 'admin' ? 'dismissed' : 'not_started',
                role: finalRole === 'student' && sanitizedInput?.accountType === 'guardian' ? 'guardian' : finalRole,
                updatedAt: existingUserDocData?.createdAt || new Date().toISOString(),
              },
            },
            createdAt: existingUserDocData?.createdAt || new Date().toISOString(),
            profileImage: finalRole === 'admin' ? '/admin_profile.png' : (sanitizedInput.profileImage || ''),
            referralCode,
            referralPoints: typeof existingUserDocData?.referralPoints === 'number' ? existingUserDocData.referralPoints : 0,
            serviceDiscounts: typeof existingUserDocData?.serviceDiscounts === 'number' ? existingUserDocData.serviceDiscounts : 0,
          } as User;

          const newUser = normalizeUserProfileFields(rawNewUser);
          let initialStudentProfiles: StudentProfileRecord[] = [];

          if (
            finalRole === 'student' &&
            newUser.accountType === 'guardian' &&
            (cleanMeaningfulString(newUser.studentName) ||
              cleanMeaningfulString(newUser.studentClass) ||
              cleanMeaningfulString(newUser.school))
          ) {
            const spId =
              (typeof existingUserDocData?.activeStudentProfileId === 'string' &&
                existingUserDocData.activeStudentProfileId.trim()) ||
              `sp_${uid}_primary`;
            const nowIso = new Date().toISOString();
            const initialStudentProfile: StudentProfileRecord = cleanUndefined({
              id: spId,
              guardianId: uid,
              studentName: (cleanMeaningfulString(newUser.studentName) || 'Student').slice(0, 128),
              studentClass: (cleanMeaningfulString(newUser.studentClass) || '').slice(0, 128),
              school: (cleanMeaningfulString(newUser.school) || '').slice(0, 200),
              curriculum: cleanMeaningfulString(newUser.curriculum || newUser.group) || '',
              subjects: newUser.subjects || [],
              district: newUser.district || '',
              thana: newUser.thana || '',
              area: newUser.area || '',
              address: newUser.address || '',
              createdAt: nowIso,
              updatedAt: nowIso,
            });
            initialStudentProfiles = [initialStudentProfile];
            newUser.activeStudentProfileId = spId;
          }

          const completion = calculateProfileCompletion(newUser, {
            studentProfiles: initialStudentProfiles,
          });
          newUser.profileCompletionPercentage = completion.percentage;

          const cleanedUser = cleanUndefined(newUser);
          const publicUserToSave: Record<string, any> = { ...cleanedUser };

          if (cleanedUser.role === 'tutor') {
            const tutorPrivateMedia = cleanUndefined({
              profileImage: cleanedUser.profileImage || '',
              profilePhotoKey: (cleanedUser as any).profilePhotoKey || '',
              nidFrontImg: cleanedUser.nidFrontImg,
              nidBackImg: cleanedUser.nidBackImg,
              documents: cleanedUser.documents,
              updatedAt: new Date().toISOString(),
            });
            publicUserToSave.hasProfilePhoto = Boolean(cleanMeaningfulString(cleanedUser.profileImage));
            publicUserToSave.photoVersion = Date.now();
            publicUserToSave.profileImage = '';
            delete publicUserToSave.profilePhotoKey;
            delete publicUserToSave.nidFrontImg;
            delete publicUserToSave.nidBackImg;
            delete publicUserToSave.documents;
            delete publicUserToSave.accountType;

            await retryOnTransientFirestoreError(async () => {
              await setDoc(doc(db, 'users', uid), publicUserToSave, { merge: true });
              await setDoc(doc(db, 'users', uid, 'private', 'media'), tutorPrivateMedia, { merge: true });
            });
          } else {
            await retryOnTransientFirestoreError(() =>
              setDoc(doc(db, 'users', uid), cleanedUser, { merge: true })
            );
          }

          if (initialStudentProfiles.length > 0) {
            await retryOnTransientFirestoreError(() =>
              setDoc(doc(db, 'student_profiles', initialStudentProfiles[0].id), initialStudentProfiles[0], { merge: true })
            );
          }

          clearEphemeralAuthStorage();
          set({
            currentUser: cleanedUser,
            studentProfiles: initialStudentProfiles,
            isLoading: false,
            isInitialized: true,
          });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(cleanedUser));
          } catch (e) {}
          setupListeners(uid, cleanedUser.role, set, get);

          // Trigger Brevo Welcome Email once on account activation (Student, Guardian, or Tutor)
          if (cleanedUser.email) {
            sendWelcomeMail({
              userId: cleanedUser.id,
              profileUrl: cleanedUser.role === 'tutor' ? `https://edutrackbd.vercel.app/teachers/${cleanedUser.id}` : undefined,
              email: cleanedUser.email,
              name: cleanedUser.name,
              role: cleanedUser.role,
              accountType: cleanedUser.accountType,
              studentClass: cleanedUser.studentClass,
              school: cleanedUser.school,
              university: cleanedUser.university,
              course: cleanedUser.course,
              district: cleanedUser.district,
            }).catch((mailErr) => console.error("Welcome mail error on signup:", mailErr));
          }

          if (referredByCode) {
            try {
              await get().processReferralSignUp(uid, newUser.name, newUser.email, newUser.role as 'student' | 'tutor', referredByCode);
            } catch (refErr) {
              console.error("Non-blocking referral signup processing failed:", refErr);
            }
          }
        } catch (error: any) {
          // Do not delete partially created Auth accounts — preserve recovery markers for idempotent retry
          set({ isLoading: false });
          const errMsg = error?.message || String(error);
          if (errMsg.startsWith('{') && errMsg.includes('"error"')) {
            try {
              const parsed = JSON.parse(errMsg);
              throw new AuthApiError(parsed.error || 'Account registration failed.', {
                code: error?.code || parsed?.code,
              });
            } catch {
              throw error;
            }
          }
          throw error;
        }
      });
    },

    updateUser: async (id, data) => {
      try {
        const current = get().currentUser;
        if (
          isSyntheticPreviewUserId(id) ||
          (isAdminPreviewActive(current, get().adminPreviewRole) && id === current?.id)
        ) {
          get().showAdminPreviewNotice();
          return;
        }
        const baseUser = current?.id === id ? current : get().users.find(u => u.id === id);
        let payloadToWrite: Partial<User> = cleanUndefined(data);
        // Never allow private Admin verificationReason on the public users/{id} document
        delete (payloadToWrite as any).verificationReason;
        if (current?.role !== 'admin') {
          delete payloadToWrite.isVerified;
          delete payloadToWrite.isBlocked;
          delete payloadToWrite.balance;
          delete payloadToWrite.role;
          delete payloadToWrite.verificationMethod;
          delete payloadToWrite.verifiedBy;
          delete payloadToWrite.verifiedAt;
          delete payloadToWrite.rejectionReason;
          if (payloadToWrite.verificationStatus && payloadToWrite.verificationStatus !== 'pending') {
            delete payloadToWrite.verificationStatus;
          }
          if (payloadToWrite.nidStatus && payloadToWrite.nidStatus !== 'pending') {
            delete payloadToWrite.nidStatus;
          }
          if (payloadToWrite.academicStatus && payloadToWrite.academicStatus !== 'pending') {
            delete payloadToWrite.academicStatus;
          }
        }

        // Enforce One Phone Number, One Account & normalize BD formats on profile updates
        if (typeof payloadToWrite.phone === 'string') {
          const cleanPhoneStr = cleanMeaningfulString(payloadToWrite.phone);
          if (cleanPhoneStr) {
            const phoneNorm = normalizeBdPhoneDetails(cleanPhoneStr);
            if (!phoneNorm.valid) {
              throw new AuthApiError(
                phoneNorm.error || 'Please enter a valid 11-digit Bangladeshi mobile number.',
                { code: 'INVALID_PHONE', isFormattedUserMessage: true }
              );
            }
            payloadToWrite.phone = phoneNorm.local11;
            const prevNorm = normalizeBdPhoneDetails(baseUser?.phone);
            const isSelfUpdate = current?.id === id;
            if (isSelfUpdate && (!prevNorm.valid || prevNorm.registryKey !== phoneNorm.registryKey)) {
              await claimUniquePhoneServerFirst(phoneNorm.local11, baseUser?.phone, {
                atomicUserUpdate: true,
              });
            }
          }
        }
        if (typeof payloadToWrite.whatsappNumber === 'string' && cleanMeaningfulString(payloadToWrite.whatsappNumber)) {
          const waNorm = normalizeBdPhoneDetails(payloadToWrite.whatsappNumber);
          if (waNorm.valid) {
            payloadToWrite.whatsappNumber = waNorm.local11;
          }
        }

        if (baseUser) {
          const mergedNormalized = normalizeUserProfileFields({
            ...baseUser,
            ...payloadToWrite,
          });
          // Sync canonical mirror fields if related fields were updated
          if (payloadToWrite.school !== undefined) {
            payloadToWrite.school = mergedNormalized.school;
          }
          if (payloadToWrite.curriculum !== undefined || payloadToWrite.group !== undefined) {
            payloadToWrite.curriculum = mergedNormalized.curriculum;
            payloadToWrite.group = mergedNormalized.group;
          }
          if (payloadToWrite.subjects !== undefined || payloadToWrite.subject !== undefined) {
            payloadToWrite.subjects = mergedNormalized.subjects;
            payloadToWrite.subject = mergedNormalized.subject;
          }
          const isProfileMutation = Object.keys(payloadToWrite).some(
            (k) =>
              ![
                'location',
                'lastLocation',
                'lastLocationUpdatedAt',
                'lastActiveAt',
                'isOnline',
                'showTour',
                'onboarding',
                'hasDismissedProfileNotice',
              ].includes(k)
          );
          if (isProfileMutation) {
            const completion = calculateProfileCompletion(mergedNormalized, {
              studentProfiles: current?.id === id ? get().studentProfiles : undefined,
            });
            payloadToWrite.profileCompletionPercentage = completion.percentage;
          }
        }

        payloadToWrite = cleanUndefined(payloadToWrite);
        const isTargetTutor = baseUser?.role === 'tutor' || payloadToWrite.role === 'tutor';
        const privateMediaUpdates: Record<string, any> = {};
        const publicPayload: Record<string, any> = { ...payloadToWrite };

        if (isTargetTutor) {
          const privateKeys = ['profileImage', 'profilePhotoKey', 'nidFrontImg', 'nidBackImg', 'documents'] as const;
          for (const key of privateKeys) {
            if (Object.prototype.hasOwnProperty.call(publicPayload, key)) {
              privateMediaUpdates[key] = publicPayload[key];
              delete publicPayload[key];
            }
          }

          if (Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'profileImage')) {
            const hasPhoto = Boolean(cleanMeaningfulString(privateMediaUpdates.profileImage));
            publicPayload.hasProfilePhoto = hasPhoto;
            publicPayload.photoVersion = Date.now();
            publicPayload.profileImage = '';
            if (!hasPhoto && !Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'profilePhotoKey')) {
              privateMediaUpdates.profilePhotoKey = '';
            }
            clearAuthorizedPhotoCache(id);
          }

          if (Object.keys(privateMediaUpdates).length > 0) {
            privateMediaUpdates.updatedAt = new Date().toISOString();
            await setDoc(doc(db, 'users', id, 'private', 'media'), privateMediaUpdates, { merge: true });
          }

          // Clean up any legacy private doc fields if updating tutor media
          if (Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'nidFrontImg')) {
            publicPayload.nidFrontImg = deleteField();
          }
          if (Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'nidBackImg')) {
            publicPayload.nidBackImg = deleteField();
          }
          if (Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'documents')) {
            publicPayload.documents = deleteField();
          }
        }

        if (Object.keys(publicPayload).length > 0) {
          await updateDoc(doc(db, 'users', id), publicPayload as any);
        }

        // Update local state and localStorage cache immediately after confirmed write
        if (current?.id === id) {
          const updatedCurrent = normalizeUserProfileFields({
            ...current,
            ...payloadToWrite,
            ...(isTargetTutor && Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'profileImage')
              ? {
                  hasProfilePhoto: publicPayload.hasProfilePhoto,
                  photoVersion: publicPayload.photoVersion,
                }
              : {}),
          } as User);
          set({ currentUser: updatedCurrent });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedCurrent));
          } catch {}

          // Keep guardian child records' location in sync when guardian updates their primary home location
          if (
            updatedCurrent.role === 'student' &&
            updatedCurrent.accountType === 'guardian' &&
            (payloadToWrite.district !== undefined ||
              payloadToWrite.thana !== undefined ||
              payloadToWrite.area !== undefined ||
              payloadToWrite.address !== undefined)
          ) {
            const locationSync: Partial<StudentProfileRecord> = cleanUndefined({
              ...(payloadToWrite.district !== undefined ? { district: updatedCurrent.district } : {}),
              ...(payloadToWrite.thana !== undefined ? { thana: updatedCurrent.thana } : {}),
              ...(payloadToWrite.area !== undefined ? { area: updatedCurrent.area } : {}),
              ...(payloadToWrite.address !== undefined ? { address: updatedCurrent.address } : {}),
              updatedAt: new Date().toISOString(),
            });
            const linkedProfiles = get().studentProfiles.filter((sp) => sp.guardianId === id);
            if (linkedProfiles.length > 0 && Object.keys(locationSync).length > 0) {
              set({
                studentProfiles: get().studentProfiles.map((sp) =>
                  sp.guardianId === id ? { ...sp, ...locationSync } : sp
                ),
              });
              Promise.all(
                linkedProfiles.map((sp) =>
                  updateDoc(doc(db, 'student_profiles', sp.id), locationSync as any).catch(() => {})
                )
              ).catch(() => {});
            }
          }
        }
        const usersList = get().users;
        if (usersList.some(u => u.id === id)) {
          set({
            users: usersList.map(u =>
              u.id === id
                ? normalizeUserProfileFields({
                    ...u,
                    ...payloadToWrite,
                    ...(isTargetTutor && Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'profileImage')
                      ? {
                          hasProfilePhoto: publicPayload.hasProfilePhoto,
                          photoVersion: publicPayload.photoVersion,
                        }
                      : {}),
                  } as User)
                : u
            )
          });
        }
        if (isTargetTutor) {
          const mergedForProjection = normalizeUserProfileFields({
            ...(baseUser || {}),
            ...payloadToWrite,
            ...(Object.prototype.hasOwnProperty.call(privateMediaUpdates, 'profileImage')
              ? {
                  hasProfilePhoto: publicPayload.hasProfilePhoto,
                  photoVersion: publicPayload.photoVersion,
                }
              : {}),
          } as User);
          syncPublicTutorProjectionClient(id, mergedForProjection, current?.role === 'admin').catch(() => {});
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${id}`);
      }
    },

    updateQuickStartTourState: async (status) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        return;
      }
      const current = get().currentUser;
      if (!current) return;

      writeLocalQuickStartTourStatus(current.id, status);
      const patch = buildQuickStartTourPersistencePatch(current, status);
      const updatedCurrent: User = {
        ...current,
        showTour: patch.showTour,
        onboarding: patch.onboarding,
      };

      set({
        currentUser: updatedCurrent,
        users: get().users.map((u) =>
          u.id === current.id ? { ...u, showTour: patch.showTour, onboarding: patch.onboarding } : u
        ),
      });
      try {
        localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedCurrent));
      } catch {}

      try {
        await updateDoc(doc(db, 'users', current.id), patch as any);
      } catch (error) {
        console.warn('Could not persist onboarding tour state to Firestore:', error);
      }
    },

    createStudentProfile: async (profileData) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        throw new Error(ADMIN_PREVIEW_BLOCKED_MESSAGE);
      }
      if (!current) {
        throw new Error('You must be signed in to add a student profile.');
      }
      const id = `sp_${current.id}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const nowIso = new Date().toISOString();
      const record: StudentProfileRecord = cleanUndefined({
        ...profileData,
        id,
        guardianId: current.id,
        studentName: cleanMeaningfulString(profileData.studentName) || profileData.studentName.trim(),
        studentClass: cleanMeaningfulString(profileData.studentClass) || profileData.studentClass.trim(),
        school: cleanMeaningfulString(profileData.school) || profileData.school.trim(),
        curriculum: cleanMeaningfulString(profileData.curriculum) || '',
        subjects: Array.isArray(profileData.subjects) ? profileData.subjects.filter(Boolean) : [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      try {
        await setDoc(doc(db, 'student_profiles', id), record);
        const nextProfiles = [...get().studentProfiles.filter(p => p.id !== id), record];
        set({ studentProfiles: nextProfiles });

        const summaryUpdate: Partial<User> = {
          activeStudentProfileId: id,
          studentName: record.studentName,
          studentClass: record.studentClass,
          school: record.school,
          curriculum: record.curriculum || '',
          group: record.curriculum || '',
          subjects: record.subjects || current.subjects || [],
        };
        const updatedUserCandidate = normalizeUserProfileFields({
          ...current,
          ...summaryUpdate,
        });
        const completion = calculateProfileCompletion(updatedUserCandidate, {
          studentProfiles: nextProfiles,
        });
        summaryUpdate.profileCompletionPercentage = completion.percentage;

        await updateDoc(doc(db, 'users', current.id), cleanUndefined(summaryUpdate) as any);
        const finalUser = normalizeUserProfileFields({
          ...current,
          ...summaryUpdate,
        } as User);
        set({ currentUser: finalUser });
        try {
          localStorage.setItem('edutrack_cached_user', JSON.stringify(finalUser));
        } catch {}
        return record;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `student_profiles/${id}`);
        throw error;
      }
    },

    updateStudentProfile: async (profileId, updates) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      const current = get().currentUser;
      if (!current) return;
      const existing = get().studentProfiles.find((p) => p.id === profileId);
      if (!existing) {
        throw new Error('Student profile not found.');
      }
      const nextRecord: StudentProfileRecord = cleanUndefined({
        ...existing,
        ...updates,
        studentName:
          updates.studentName !== undefined
            ? cleanMeaningfulString(updates.studentName) || updates.studentName.trim()
            : existing.studentName,
        studentClass:
          updates.studentClass !== undefined
            ? cleanMeaningfulString(updates.studentClass) || updates.studentClass.trim()
            : existing.studentClass,
        school:
          updates.school !== undefined
            ? cleanMeaningfulString(updates.school) || updates.school.trim()
            : existing.school,
        curriculum:
          updates.curriculum !== undefined
            ? cleanMeaningfulString(updates.curriculum)
            : existing.curriculum,
        updatedAt: new Date().toISOString(),
      });

      try {
        await updateDoc(doc(db, 'student_profiles', profileId), cleanUndefined(nextRecord) as any);
        const nextProfiles = get().studentProfiles.map((p) =>
          p.id === profileId ? nextRecord : p
        );
        set({ studentProfiles: nextProfiles });

        const isActive =
          !current.activeStudentProfileId || current.activeStudentProfileId === profileId;
        if (isActive) {
          const summaryUpdate: Partial<User> = {
            activeStudentProfileId: profileId,
            studentName: nextRecord.studentName,
            studentClass: nextRecord.studentClass,
            school: nextRecord.school,
            curriculum: nextRecord.curriculum || '',
            group: nextRecord.curriculum || '',
            subjects: nextRecord.subjects || current.subjects || [],
          };
          const updatedCandidate = normalizeUserProfileFields({
            ...current,
            ...summaryUpdate,
          });
          summaryUpdate.profileCompletionPercentage = calculateProfileCompletion(updatedCandidate, {
            studentProfiles: nextProfiles,
          }).percentage;

          await updateDoc(doc(db, 'users', current.id), cleanUndefined(summaryUpdate) as any);
          const finalUser = normalizeUserProfileFields({
            ...current,
            ...summaryUpdate,
          } as User);
          set({ currentUser: finalUser });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(finalUser));
          } catch {}
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `student_profiles/${profileId}`);
        throw error;
      }
    },

    deleteStudentProfile: async (profileId) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      const current = get().currentUser;
      if (!current) return;
      try {
        await deleteDoc(doc(db, 'student_profiles', profileId));
        const nextProfiles = get().studentProfiles.filter((p) => p.id !== profileId);
        set({ studentProfiles: nextProfiles });

        if (current.activeStudentProfileId === profileId) {
          const fallback = nextProfiles[0];
          const summaryUpdate: Partial<User> = fallback
            ? {
                activeStudentProfileId: fallback.id,
                studentName: fallback.studentName,
                studentClass: fallback.studentClass,
                school: fallback.school,
                curriculum: fallback.curriculum || '',
                group: fallback.curriculum || '',
                subjects: fallback.subjects || [],
              }
            : {
                activeStudentProfileId: '',
                studentName: '',
                studentClass: '',
                school: '',
              };
          const updatedCandidate = normalizeUserProfileFields({
            ...current,
            ...summaryUpdate,
          });
          summaryUpdate.profileCompletionPercentage = calculateProfileCompletion(updatedCandidate, {
            studentProfiles: nextProfiles,
          }).percentage;
          await updateDoc(doc(db, 'users', current.id), cleanUndefined(summaryUpdate) as any);
          const finalUser = normalizeUserProfileFields({
            ...current,
            ...summaryUpdate,
          } as User);
          set({ currentUser: finalUser });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(finalUser));
          } catch {}
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `student_profiles/${profileId}`);
        throw error;
      }
    },

    setActiveStudentProfile: async (profileId) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      const current = get().currentUser;
      if (!current) return;
      const target = get().studentProfiles.find((p) => p.id === profileId);
      if (!target) return;
      const summaryUpdate: Partial<User> = {
        activeStudentProfileId: target.id,
        studentName: target.studentName,
        studentClass: target.studentClass,
        school: target.school,
        curriculum: target.curriculum || '',
        group: target.curriculum || '',
        subjects: target.subjects || [],
      };
      const updatedCandidate = normalizeUserProfileFields({
        ...current,
        ...summaryUpdate,
      });
      summaryUpdate.profileCompletionPercentage = calculateProfileCompletion(updatedCandidate, {
        studentProfiles: get().studentProfiles,
      }).percentage;
      await get().updateUser(current.id, summaryUpdate);
    },

    deleteUser: async (id) => {
      try {
        await deleteDoc(doc(db, 'users', id));
        // Remove from local users list
        const usersList = get().users;
        set({
          users: usersList.filter(u => u.id !== id)
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${id}`);
      }
    },

    updateLocation: async (id, lat, lng) => {
      if (isSyntheticPreviewUserId(id) || isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        return;
      }
      try {
        const now = new Date().toISOString();
        const location = { lat, lng };
        const updatesPayload: Record<string, any> = { 
          location,
          lastLocation: location,
          lastLocationUpdatedAt: now,
          lastActiveAt: now,
          isOnline: true
        };

        // Cache to local storage immediately for fast restoration on reload
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem('edutrack_last_gps_location', JSON.stringify({ lat, lng, updatedAt: now }));
          } catch (e) {}
        }

        // Attempt non-blocking reverse geocoding to keep user area & district accurate in real-time
        try {
          const geoData = await reverseGeocodeLocation(lat, lng);
          if (geoData) {
            if (geoData.area) updatesPayload.area = geoData.area;
            if (geoData.district) updatesPayload.district = geoData.district;
          }
        } catch (e) {
          // Non-critical reverse geocoding fallback
        }

        await updateDoc(doc(db, 'users', id), updatesPayload);

        // Update local state immediately
        const current = get().currentUser;
        if (current?.id === id) {
          set({ currentUser: { ...current, ...updatesPayload } });
        }

        // Keep users list in state synchronized
        const usersList = get().users;
        set({
          users: usersList.map(u => u.id === id ? { ...u, ...updatesPayload } : u)
        });
      } catch (error) {
        console.warn('Non-blocking location update failed:', error);
      }
    },

    setUserActiveStatus: async (id: string, isOnline: boolean) => {
      try {
        const now = new Date().toISOString();
        const updatesPayload: Record<string, any> = {
          isOnline,
          lastActiveAt: now
        };
        await updateDoc(doc(db, 'users', id), updatesPayload);

        const current = get().currentUser;
        if (current?.id === id) {
          set({ currentUser: { ...current, ...updatesPayload } });
        }
        const usersList = get().users;
        set({
          users: usersList.map(u => u.id === id ? { ...u, ...updatesPayload } : u)
        });
      } catch (error) {
        // Non-critical presence update error
      }
    },

    toggleTracking: async (id, isOn) => {
      const current = get().currentUser;
      if (isSyntheticPreviewUserId(id) || isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!current || (current.id !== id && current.role !== 'admin')) {
        return;
      }
      try {
        await updateDoc(doc(db, 'users', id), { isTrackingOn: isOn });

        // Notify ONLY students with an active or scheduled session with this tutor (never historical/cancelled)
        const tutor = get().users.find(u => u.id === id) || current;
        if (isOn && tutor) {
          const activeStudentIds = Array.from(
            new Set(
              get()
                .sessions.filter(
                  (s) => s.tutorId === id && (s.status === 'active' || s.status === 'scheduled')
                )
                .map((s) => s.studentId)
            )
          );

          for (const sId of activeStudentIds) {
            await get().sendNotification(
              sId,
              'Session In Transit',
              `${tutor.name} has started broadcasting their live location.`,
              'success'
            );
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${id}`);
      }
    },

    updateAvailabilitySlots: async (slots) => {
      const user = get().currentUser;
      if (isAdminPreviewActive(user, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!user) return;
      const normalized = normalizeAvailabilitySlots(slots);
      const candidateUser = normalizeUserProfileFields({
        ...user,
        availabilitySlots: normalized,
      } as User);
      const completion = calculateProfileCompletion(candidateUser, {
        studentProfiles: get().studentProfiles,
      });
      const updatedUser: User = {
        ...candidateUser,
        profileCompletionPercentage: completion.percentage,
      };
      try {
        await updateDoc(doc(db, 'users', user.id), {
          availabilitySlots: normalized,
          profileCompletionPercentage: completion.percentage,
        });
        set((state) => ({
          currentUser: updatedUser,
          users: state.users.map((u) => (u.id === user.id ? updatedUser : u)),
        }));
        try {
          localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedUser));
        } catch (_e) {
          // Ignore storage quota errors
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.id}`);
      }
    },

    verifyTutor: async (id, type, status, reason) => {
      const admin = get().currentUser;
      if (!admin || admin.role !== 'admin') {
        throw new Error('Only authorized administrators can modify tutor verification status.');
      }

      try {
        const user = get().users.find(u => u.id === id);
        const currentVerif = getTutorVerificationStatus(user);
        const nowIso = new Date().toISOString();
        const trimmedReason = typeof reason === 'string' ? reason.trim() : '';

        const updateData: Record<string, any> = {};
        const localUpdateData: Partial<User> = {};

        // Never fabricate nidStatus/academicStatus approvals when approving a tutor who has no uploaded documents
        const hasNid = currentVerif.hasNidSubmission;
        const hasAcademic = currentVerif.hasAcademicSubmission;
        const hasAnyDoc = currentVerif.hasSubmittedAnyDocument;

        if (status === 'approved' && type === 'both' && !hasAnyDoc) {
          // Route document-less approval through legitimate Manual Admin Verification without fabricating uploads
          updateData.isVerified = true;
          updateData.verificationStatus = 'approved';
          updateData.verificationMethod = 'manual_admin';
          updateData.verifiedBy = admin.id;
          updateData.verifiedAt = nowIso;
          updateData.rejectionReason = deleteField();

          localUpdateData.isVerified = true;
          localUpdateData.verificationStatus = 'approved';
          localUpdateData.verificationMethod = 'manual_admin';
          localUpdateData.verifiedBy = admin.id;
          localUpdateData.verifiedAt = nowIso;
          localUpdateData.rejectionReason = undefined;
        } else {
          if (type === 'nid' || (type === 'both' && (hasNid || status === 'rejected'))) {
            updateData.nidStatus = status;
            localUpdateData.nidStatus = status;
          }
          if (type === 'academic' || (type === 'both' && (hasAcademic || status === 'rejected'))) {
            updateData.academicStatus = status;
            localUpdateData.academicStatus = status;
          }

          const nextNidStatus = localUpdateData.nidStatus ?? user?.nidStatus;
          const nextAcademicStatus = localUpdateData.academicStatus ?? user?.academicStatus;

          let nextIsVerified = status === 'approved';
          if (user) {
            const hasAnyApproval = nextNidStatus === 'approved' || nextAcademicStatus === 'approved';
            const hasAnyRejection = nextNidStatus === 'rejected' || nextAcademicStatus === 'rejected';
            nextIsVerified = Boolean(hasAnyApproval && !hasAnyRejection);
          }

          updateData.isVerified = nextIsVerified;
          localUpdateData.isVerified = nextIsVerified;

          if (nextIsVerified) {
            const method: TutorVerificationMethod = hasAnyDoc ? 'document' : 'manual_admin';
            updateData.verificationStatus = 'approved';
            updateData.verificationMethod = method;
            updateData.verifiedBy = admin.id;
            updateData.verifiedAt = nowIso;
            updateData.rejectionReason = deleteField();

            localUpdateData.verificationStatus = 'approved';
            localUpdateData.verificationMethod = method;
            localUpdateData.verifiedBy = admin.id;
            localUpdateData.verifiedAt = nowIso;
            localUpdateData.rejectionReason = undefined;
          } else if (status === 'rejected') {
            updateData.verificationStatus = 'rejected';
            updateData.verificationMethod = 'none';
            updateData.verifiedBy = deleteField();
            updateData.verifiedAt = deleteField();
            if (trimmedReason) {
              updateData.rejectionReason = trimmedReason.slice(0, 1000);
              localUpdateData.rejectionReason = trimmedReason.slice(0, 1000);
            }
            localUpdateData.verificationStatus = 'rejected';
            localUpdateData.verificationMethod = 'none';
            localUpdateData.verifiedBy = undefined;
            localUpdateData.verifiedAt = undefined;
          }
        }

        await updateDoc(doc(db, 'users', id), updateData);

        // Record Admin-only immutable verification audit log
        const auditId = `vaudit_${id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const auditMethod: TutorVerificationMethod = localUpdateData.isVerified
          ? (localUpdateData.verificationMethod || (hasAnyDoc ? 'document' : 'manual_admin'))
          : 'none';
        const auditRecord: VerificationAuditRecord = {
          id: auditId,
          tutorId: id,
          tutorName: user?.name || 'Tutor',
          action: status === 'rejected'
            ? 'reject'
            : auditMethod === 'manual_admin'
            ? 'approve_manual'
            : 'approve_document',
          verificationMethod: auditMethod,
          adminId: admin.id,
          adminEmail: admin.email || '',
          adminName: admin.name || 'Admin',
          verificationReason: trimmedReason || (status === 'approved' ? `Approved via ${type}` : `Rejected ${type}`),
          hadDocuments: hasAnyDoc,
          timestamp: nowIso,
        };
        try {
          await setDoc(doc(db, 'verification_audits', auditId), cleanUndefined(auditRecord));
        } catch (auditErr) {
          console.warn('Non-blocking: could not save verification audit record:', auditErr);
        }

        // Immediately sync local users state so sequential/bulk calls never read stale statuses
        const mergedUpdatedUser = user ? ({ ...user, ...localUpdateData } as User) : ({ id, role: 'tutor', ...localUpdateData } as User);
        set((state) => ({
          users: state.users.map((u) => (u.id === id ? { ...u, ...localUpdateData } : u)),
          currentUser: state.currentUser?.id === id ? { ...state.currentUser, ...localUpdateData } : state.currentUser,
        }));
        syncPublicTutorProjectionClient(id, mergedUpdatedUser, true).catch(() => {});

        const typeLabel =
          localUpdateData.verificationMethod === 'manual_admin' && !hasAnyDoc
            ? 'tutor account'
            : type === 'both'
            ? 'Identity Documents (NID & Academic ID)'
            : type === 'nid'
            ? 'National ID (NID)'
            : 'University / College ID Card';

        if (localUpdateData.isVerified) {
          const msg =
            localUpdateData.verificationMethod === 'manual_admin' && !hasAnyDoc
              ? 'Your tutor account has been manually verified by EduTrack Bangladesh Admin. Full verified tutor privileges are now active!'
              : `Your ${typeLabel} approved. Your tutor profile is now verified on EduTrack Bangladesh!`;
          await get().sendNotification(id, 'Verification Complete', msg, 'success');
        } else {
          const message =
            status === 'approved'
              ? `Your ${typeLabel} has been approved.`
              : trimmedReason
              ? `Your ${typeLabel} verification was rejected (${trimmedReason}). Please re-upload a clear identity document.`
              : `Your ${typeLabel} verification was rejected. Please re-upload a clear identity document.`;
          await get().sendNotification(id, 'Verification Update', message, status === 'approved' ? 'success' : 'error');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${id}`);
      }
    },

    manuallyVerifyTutor: async (id, reason) => {
      const admin = get().currentUser;
      if (!admin || admin.role !== 'admin') {
        throw new Error('Only authorized administrators can manually verify tutors.');
      }

      const trimmedReason = String(reason || '').trim();
      if (trimmedReason.length < 4) {
        throw new Error('A private verification reason is required for Manual Admin Verification.');
      }

      try {
        const user = get().users.find((u) => u.id === id);
        const currentVerif = getTutorVerificationStatus(user);
        const nowIso = new Date().toISOString();

        // Preserve actual document statuses untouched — NEVER falsely claim NID/University ID was uploaded
        const updateData: Record<string, any> = {
          isVerified: true,
          verificationStatus: 'approved',
          verificationMethod: 'manual_admin',
          verifiedBy: admin.id,
          verifiedAt: nowIso,
          rejectionReason: deleteField(),
        };

        await updateDoc(doc(db, 'users', id), updateData);

        const auditId = `vaudit_${id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const auditRecord: VerificationAuditRecord = {
          id: auditId,
          tutorId: id,
          tutorName: user?.name || 'Tutor',
          action: 'approve_manual',
          verificationMethod: 'manual_admin',
          adminId: admin.id,
          adminEmail: admin.email || '',
          adminName: admin.name || 'Admin',
          verificationReason: trimmedReason.slice(0, 2000),
          hadDocuments: currentVerif.hasSubmittedAnyDocument,
          timestamp: nowIso,
        };
        await setDoc(doc(db, 'verification_audits', auditId), cleanUndefined(auditRecord));

        const localPatch: Partial<User> = {
          isVerified: true,
          verificationStatus: 'approved',
          verificationMethod: 'manual_admin',
          verifiedBy: admin.id,
          verifiedAt: nowIso,
          rejectionReason: undefined,
        };

        set((state) => ({
          users: state.users.map((u) => (u.id === id ? { ...u, ...localPatch } : u)),
          currentUser: state.currentUser?.id === id ? { ...state.currentUser, ...localPatch } : state.currentUser,
        }));
        syncPublicTutorProjectionClient(id, user ? { ...user, ...localPatch } : { id, role: 'tutor', ...localPatch }, true).catch(() => {});

        await get().sendNotification(
          id,
          'Identity Verified by Admin',
          'Your tutor account has been verified directly by an authorized EduTrack Bangladesh administrator. All verified tutor privileges are now active!',
          'success'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${id}`);
      }
    },

    revokeTutorVerification: async (id, reason) => {
      const admin = get().currentUser;
      if (!admin || admin.role !== 'admin') {
        throw new Error('Only authorized administrators can revoke tutor verification.');
      }

      try {
        const user = get().users.find((u) => u.id === id);
        const currentVerif = getTutorVerificationStatus(user);
        const nowIso = new Date().toISOString();
        const trimmedReason = typeof reason === 'string' ? reason.trim() : '';

        const nextStatus: User['verificationStatus'] = currentVerif.hasSubmittedAnyDocument ? 'pending' : 'not_submitted';
        const updateData: Record<string, any> = {
          isVerified: false,
          verificationStatus: nextStatus,
          verificationMethod: 'none',
          verifiedBy: deleteField(),
          verifiedAt: deleteField(),
        };

        const localPatch: Partial<User> = {
          isVerified: false,
          verificationStatus: nextStatus,
          verificationMethod: 'none',
          verifiedBy: undefined,
          verifiedAt: undefined,
        };

        // Reset approved doc flags accurately without deleting uploaded files
        if (user?.nidStatus === 'approved') {
          if (currentVerif.hasNidSubmission) {
            updateData.nidStatus = 'pending';
            localPatch.nidStatus = 'pending';
          } else {
            updateData.nidStatus = deleteField();
            localPatch.nidStatus = undefined;
          }
        }
        if (user?.academicStatus === 'approved') {
          if (currentVerif.hasAcademicSubmission) {
            updateData.academicStatus = 'pending';
            localPatch.academicStatus = 'pending';
          } else {
            updateData.academicStatus = deleteField();
            localPatch.academicStatus = undefined;
          }
        }

        await updateDoc(doc(db, 'users', id), updateData);

        const auditId = `vaudit_${id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const auditRecord: VerificationAuditRecord = {
          id: auditId,
          tutorId: id,
          tutorName: user?.name || 'Tutor',
          action: 'revoke',
          verificationMethod: 'none',
          adminId: admin.id,
          adminEmail: admin.email || '',
          adminName: admin.name || 'Admin',
          verificationReason: trimmedReason || 'Verification revoked by Admin',
          hadDocuments: currentVerif.hasSubmittedAnyDocument,
          timestamp: nowIso,
        };
        try {
          await setDoc(doc(db, 'verification_audits', auditId), cleanUndefined(auditRecord));
        } catch (auditErr) {
          console.warn('Non-blocking: could not save revocation audit record:', auditErr);
        }

        set((state) => ({
          users: state.users.map((u) => (u.id === id ? { ...u, ...localPatch } : u)),
          currentUser: state.currentUser?.id === id ? { ...state.currentUser, ...localPatch } : state.currentUser,
        }));
        syncPublicTutorProjectionClient(id, user ? { ...user, ...localPatch } : { id, role: 'tutor', ...localPatch }, true).catch(() => {});

        await get().sendNotification(
          id,
          'Verification Status Updated',
          currentVerif.hasSubmittedAnyDocument
            ? 'Your tutor verification has been revoked pending re-review. Marketplace actions are temporarily restricted.'
            : 'Your tutor verification has been revoked. Please upload either your NID or College/University ID for Admin verification.',
          'warning'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${id}`);
      }
    },

    fetchTutorVerificationAudits: async (tutorId) => {
      const admin = get().currentUser;
      if (!admin || admin.role !== 'admin' || !tutorId) return [];
      try {
        const q = query(
          collection(db, 'verification_audits'),
          where('tutorId', '==', tutorId),
          limit(25)
        );
        const snap = await getDocs(q);
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) } as VerificationAuditRecord))
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
      } catch (err) {
        console.warn('Could not load verification audit records:', err);
        return [];
      }
    },

    approvePayment: async (id) => {
      const actor = get().currentUser;
      if (isAdminPreviewActive(actor, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!actor || actor.role !== 'admin') {
        throw new Error('Only administrators can approve payments.');
      }
      const lockKey = `pay_approve_${id}`;
      if (bookingInFlightKeys.has(lockKey)) return;
      const payment = get().payments.find(p => p.id === id);
      if (!payment || payment.status !== 'pending') return;

      bookingInFlightKeys.add(lockKey);
      try {
        await updateDoc(doc(db, 'payments', id), { status: 'approved' });
        await updateDoc(doc(db, 'users', payment.tutorId), {
          balance: increment(payment.amount)
        });

        await get().sendNotification(payment.studentId, 'Payment Approved', `Your payment of ৳${payment.amount} has been cleared.`, 'success');
        await get().sendNotification(payment.tutorId, 'Balance Updated', `৳${payment.amount} has been added to your teaching wallet.`, 'success');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'payments/approval');
      } finally {
        bookingInFlightKeys.delete(lockKey);
      }
    },

    rejectPayment: async (id) => {
      const actor = get().currentUser;
      if (isAdminPreviewActive(actor, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!actor || actor.role !== 'admin') {
        throw new Error('Only administrators can reject payments.');
      }
      const lockKey = `pay_reject_${id}`;
      if (bookingInFlightKeys.has(lockKey)) return;
      const payment = get().payments.find(p => p.id === id);
      if (!payment || payment.status !== 'pending') return;

      bookingInFlightKeys.add(lockKey);
      try {
        await updateDoc(doc(db, 'payments', id), { status: 'rejected' });
        await get().sendNotification(payment.studentId, 'Payment Rejected', `Your payment of ৳${payment.amount} could not be verified.`, 'error');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `payments/${id}`);
      } finally {
        bookingInFlightKeys.delete(lockKey);
      }
    },

    approveWithdrawal: async (id, adminNote?: string) => {
      const actor = get().currentUser;
      if (isAdminPreviewActive(actor, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!actor || actor.role !== 'admin') {
        throw new Error('Only administrators can approve withdrawals.');
      }
      const lockKey = `wd_approve_${id}`;
      if (bookingInFlightKeys.has(lockKey)) return;
      const withdrawal = get().withdrawals.find(w => w.id === id);
      if (!withdrawal || withdrawal.status !== 'pending') return;

      bookingInFlightKeys.add(lockKey);
      try {
        await updateDoc(doc(db, 'withdrawals', id), {
          status: 'approved',
          adminNote: adminNote || 'Batch payment processed successfully.'
        });

        // Add to global ledger for auditing
        const ledgerId = `ledger_${Date.now()}`;
        await setDoc(doc(db, 'ledger', ledgerId), {
          id: ledgerId,
          type: 'withdrawal',
          amount: withdrawal.amount,
          referenceId: id,
          description: `Payout to expert: ${withdrawal.tutorId} via ${withdrawal.paymentMethod?.toUpperCase()}`,
          timestamp: new Date().toISOString()
        });

        await get().sendNotification(
          withdrawal.tutorId,
          'Withdrawal Processed',
          `Your withdrawal of ৳${withdrawal.amount} has been approved and sent via ${withdrawal.paymentMethod?.toUpperCase() || 'bKash'}.`,
          'success'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${id}`);
      } finally {
        bookingInFlightKeys.delete(lockKey);
      }
    },

    rejectWithdrawal: async (id, reason?: string) => {
      const actor = get().currentUser;
      if (isAdminPreviewActive(actor, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!actor || actor.role !== 'admin') {
        throw new Error('Only administrators can reject withdrawals.');
      }
      const lockKey = `wd_reject_${id}`;
      if (bookingInFlightKeys.has(lockKey)) return;
      const withdrawal = get().withdrawals.find(w => w.id === id);
      if (!withdrawal || withdrawal.status !== 'pending') return;

      bookingInFlightKeys.add(lockKey);
      try {
        await updateDoc(doc(db, 'withdrawals', id), {
          status: 'rejected',
          adminNote: reason || 'Information mismatch or insufficient verified sessions.'
        });
        await updateDoc(doc(db, 'users', withdrawal.tutorId), {
          balance: increment(withdrawal.amount)
        });
        await get().sendNotification(
          withdrawal.tutorId,
          'Withdrawal Rejected',
          `Withdrawal of ৳${withdrawal.amount} was rejected. Reason: ${reason || 'Contact support'}. Funds returned to wallet.`,
          'error'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${id}`);
      } finally {
        bookingInFlightKeys.delete(lockKey);
      }
    },

    submitPayment: async (paymentData) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      const id = `pay_${Date.now()}`;
      try {
        await setDoc(doc(db, 'payments', id), {
          ...paymentData,
          id,
          status: 'pending',
          date: new Date().toISOString()
        });
        
        // Notify Admin
        const admin = get().users.find(u => u.role === 'admin');
        if (admin) {
          await get().sendNotification(admin.id, 'New Payment Request', `A new deposit of ৳${paymentData.amount} requires validation.`, 'warning');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `payments/${id}`);
      }
    },

    bookSession: async (sessionData) => {
      if (
        isAdminPreviewActive(get().currentUser, get().adminPreviewRole) ||
        isSyntheticPreviewUserId(sessionData.studentId) ||
        isSyntheticPreviewUserId(sessionData.tutorId)
      ) {
        get().showAdminPreviewNotice();
        throw new Error(ADMIN_PREVIEW_BLOCKED_MESSAGE);
      }
      const bookingLockKey = `${sessionData.studentId}:${sessionData.tutorId}`;
      if (bookingInFlightKeys.has(bookingLockKey)) {
        throw new Error('A booking request with this tutor is already being submitted. Please wait a moment.');
      }

      const existing = hasActiveOrPendingBooking(
        sessionData.studentId,
        sessionData.tutorId,
        get().sessions
      );
      if (existing) {
        throw new Error(
          existing.status === 'active' || existing.status === 'scheduled'
            ? 'You already have an active or scheduled session with this tutor.'
            : 'A booking request or proposal is already pending with this tutor.'
        );
      }

      const normalizedScheduledIso =
        normalizeBangladeshScheduleIso(sessionData.scheduledTime) || sessionData.scheduledTime;
      const conflictCheck = hasScheduleConflict(normalizedScheduledIso, get().sessions, {
        tutorId: sessionData.tutorId,
        studentId: sessionData.studentId,
      });
      if (conflictCheck.conflict) {
        throw new Error(
          conflictCheck.reason ||
            'Schedule conflict detected. Please choose another available time slot.'
        );
      }

      const id = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      const targetStatus: Session['status'] = sessionData.status || 'scheduled';
      const cleanRecord = cleanUndefined({
        ...sessionData,
        id,
        scheduledTime: normalizedScheduledIso,
        status: targetStatus,
        statusUpdatedAt: nowIso,
      });

      bookingInFlightKeys.add(bookingLockKey);
      try {
        await setDoc(doc(db, 'sessions', id), cleanRecord);
        const recipientId =
          targetStatus === 'proposed_by_tutor' ? sessionData.studentId : sessionData.tutorId;
        const scheduleFormatted = formatDhakaDateTime(normalizedScheduledIso);
        const isTrialBooking = Boolean(sessionData.isTrial);
        const noteTitle = isTrialBooking ? 'New Trial Class Proposed' : 'New Booking Request';
        const noteMsg =
          targetStatus === 'proposed_by_tutor'
            ? `A tutor sent you a tuition proposal for ${sessionData.subject} (${scheduleFormatted}).`
            : isTrialBooking
            ? `A student proposed a trial class for ${sessionData.subject} on ${scheduleFormatted}.`
            : `A student requested a tuition session for ${sessionData.subject} (${scheduleFormatted}).`;
        await get().sendNotification(recipientId, noteTitle, noteMsg, 'info');

        if (
          targetStatus === 'requested_by_student' ||
          targetStatus === 'proposed_by_tutor' ||
          targetStatus === 'scheduled'
        ) {
          sendWorkflowEmailNotification({
            eventType: isTrialBooking ? 'trial_scheduled' : 'tutor_request_created',
            sessionId: id,
            tuitionId: sessionData.tuitionId,
            scheduleIso: normalizedScheduledIso,
            summaryNote: sessionData.note,
            idempotencyKey: `book:${id}`,
          }).catch(() => {});
        }
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `sessions/${id}`);
        return id;
      } finally {
        bookingInFlightKeys.delete(bookingLockKey);
      }
    },

    acceptSession: async (id) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!current) return;
      try {
        const s = get().sessions.find((x) => x.id === id);
        if (s) {
          if (['completed', 'cancelled', 'rejected'].includes(s.status)) return;
          if (s.status === 'requested_by_student' && current.id === s.studentId && current.role !== 'admin') {
            throw new Error('Only the tutor can accept a student session request.');
          }
          if (s.status === 'proposed_by_tutor' && current.id === s.tutorId && current.role !== 'admin') {
            throw new Error('Only the student or guardian can accept a tutor proposal.');
          }
        }
        const nowIso = new Date().toISOString();
        const updates: Partial<Session> = {
          status: 'scheduled',
          statusUpdatedAt: nowIso,
          ...(s?.isTrial ? { trialStatus: 'confirmed' as TrialScheduleStatus } : {}),
        };
        await updateDoc(doc(db, 'sessions', id), updates as any);
        if (s) {
          await get().sendNotification(
            s.studentId,
            s.isTrial ? 'Trial Class Confirmed' : 'Tuition Accepted',
            s.isTrial
              ? `Your trial class for ${s.subject} is confirmed for ${formatDhakaDateTime(s.scheduledTime)}.`
              : 'The tuition session has been accepted and scheduled.',
            'success'
          );
          await get().sendNotification(
            s.tutorId,
            s.isTrial ? 'Trial Class Confirmed' : 'Tuition Accepted',
            s.isTrial
              ? `Trial class confirmed for ${formatDhakaDateTime(s.scheduledTime)}.`
              : 'The tuition session has been accepted and scheduled.',
            'success'
          );
          sendWorkflowEmailNotification({
            eventType: s.isTrial ? 'trial_confirmed' : 'request_accepted',
            sessionId: id,
            tuitionId: s.tuitionId,
            scheduleIso: s.scheduledTime,
            idempotencyKey: `accept:${id}`,
          }).catch(() => {});
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${id}`);
      }
    },

    rejectSession: async (id) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!current) return;
      try {
        const s = get().sessions.find((x) => x.id === id);
        if (s && ['completed', 'cancelled', 'rejected'].includes(s.status)) return;
        const nowIso = new Date().toISOString();
        await updateDoc(doc(db, 'sessions', id), {
          status: 'rejected',
          statusUpdatedAt: nowIso,
          ...(s?.isTrial ? { trialStatus: 'cancelled' } : {}),
        });
        if (s) {
          await get().sendNotification(s.studentId, 'Tuition Proposal Declined', 'The tuition session was declined.', 'error');
          await get().sendNotification(s.tutorId, 'Tuition Proposal Declined', 'The tuition session was declined.', 'error');
          sendWorkflowEmailNotification({
            eventType: 'request_declined',
            sessionId: id,
            tuitionId: s.tuitionId,
            idempotencyKey: `decline:${id}`,
          }).catch(() => {});
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${id}`);
      }
    },

    confirmTrialSession: async (sessionId) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      const s = get().sessions.find((x) => x.id === sessionId);
      if (!s || !current) return;
      if (['completed', 'cancelled', 'rejected'].includes(s.status)) return;
      if (s.status === 'requested_by_student' && current.id === s.studentId && current.role !== 'admin') {
        throw new Error('Waiting for tutor confirmation on your proposed trial time.');
      }
      if (s.status === 'proposed_by_tutor' && current.id === s.tutorId && current.role !== 'admin') {
        throw new Error('Waiting for student confirmation on your rescheduled trial time.');
      }
      const nowIso = new Date().toISOString();
      try {
        await updateDoc(doc(db, 'sessions', sessionId), {
          status: 'scheduled',
          trialStatus: 'confirmed',
          statusUpdatedAt: nowIso,
        });
        const label = formatDhakaDateTime(s.scheduledTime);
        await get().sendNotification(
          s.studentId,
          'Trial Class Confirmed',
          `Your trial class for ${s.subject} is confirmed for ${label}.`,
          'success'
        );
        await get().sendNotification(
          s.tutorId,
          'Trial Class Confirmed',
          `Trial class for ${s.subject} is confirmed for ${label}.`,
          'success'
        );
        sendWorkflowEmailNotification({
          eventType: 'trial_confirmed',
          sessionId,
          tuitionId: s.tuitionId,
          scheduleIso: s.scheduledTime,
          idempotencyKey: `trial_confirmed:${sessionId}:${s.scheduledTime}`,
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${sessionId}`);
      }
    },

    proposeSessionReschedule: async (sessionId, newScheduledIso, isTrial) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        throw new Error(ADMIN_PREVIEW_BLOCKED_MESSAGE);
      }
      const s = get().sessions.find((x) => x.id === sessionId);
      const current = get().currentUser;
      if (!s || !current) return;
      if (['completed', 'cancelled', 'rejected'].includes(s.status)) return;

      const normalizedIso = normalizeBangladeshScheduleIso(newScheduledIso);
      if (!normalizedIso) {
        throw new Error('Please choose a valid date and time in Bangladesh Standard Time.');
      }
      const conflictCheck = hasScheduleConflict(normalizedIso, get().sessions, {
        tutorId: s.tutorId,
        studentId: s.studentId,
        ignoreSessionId: sessionId,
      });
      if (conflictCheck.conflict) {
        throw new Error(
          conflictCheck.reason || 'That date and time overlaps with another active or pending session.'
        );
      }

      const actorIsTutor = current.id === s.tutorId;
      const effectiveIsTrial = isTrial ?? Boolean(s.isTrial);
      const nextStatus: Session['status'] = actorIsTutor
        ? 'proposed_by_tutor'
        : 'requested_by_student';
      const nextTrialStatus: TrialScheduleStatus | undefined = effectiveIsTrial
        ? actorIsTutor
          ? 'rescheduled_by_tutor'
          : 'proposed_by_student'
        : undefined;
      const nowIso = new Date().toISOString();

      try {
        await updateDoc(
          doc(db, 'sessions', sessionId),
          cleanUndefined({
            scheduledTime: normalizedIso,
            status: nextStatus,
            isTrial: effectiveIsTrial,
            trialStatus: nextTrialStatus,
            trialProposedBy: current.id,
            rescheduleCount: increment(1),
            statusUpdatedAt: nowIso,
          }) as any
        );

        const recipientId = actorIsTutor ? s.studentId : s.tutorId;
        const formatted = formatDhakaDateTime(normalizedIso);
        await get().sendNotification(
          recipientId,
          effectiveIsTrial ? 'Alternate Trial Time Suggested' : 'Schedule Update Proposed',
          `${current.name} suggested ${formatted} for ${s.subject}. Please review and confirm.`,
          'info'
        );

        sendWorkflowEmailNotification({
          eventType: effectiveIsTrial ? 'trial_rescheduled' : 'schedule_changed',
          sessionId,
          tuitionId: s.tuitionId,
          scheduleIso: normalizedIso,
          idempotencyKey: `resched:${sessionId}:${normalizedIso}`,
        }).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${sessionId}`);
      }
    },

    startSession: async (id) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const sess = get().sessions.find(s => s.id === id);
        if (sess && sess.status !== 'scheduled') return;
        if (sess && current && current.id !== sess.tutorId && current.role !== 'admin') return;
        await updateDoc(doc(db, 'sessions', id), {
          status: 'active',
          startTime: new Date().toISOString(),
          studentPermissionGranted: false,
          tutorRequestedEnd: false
        });
        if (sess) {
          await get().sendNotification(sess.studentId, 'Session Started', 'Your session has just begun. Connect now!', 'success');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${id}`);
      }
    },

    endSession: async (id) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const sess = get().sessions.find(s => s.id === id);
        if (sess && sess.status !== 'active') return;
        if (sess && !sess.studentPermissionGranted) {
          throw new Error('Teacher cannot finish this session without student permission.');
        }
        await updateDoc(doc(db, 'sessions', id), {
          status: 'completed',
          endTime: new Date().toISOString()
        });
        // Automatically disable live GPS broadcast if tutor has no other active sessions
        if (sess && current && current.id === sess.tutorId && current.isTrackingOn) {
          const hasOtherActive = get().sessions.some(
            (other) => other.id !== id && other.tutorId === sess.tutorId && other.status === 'active'
          );
          if (!hasOtherActive) {
            await updateDoc(doc(db, 'users', sess.tutorId), { isTrackingOn: false }).catch(() => {});
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${id}`);
      }
    },

    grantEndPermission: async (id, granted) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const sess = get().sessions.find(s => s.id === id);
        if (sess && current && current.id !== sess.studentId && current.role !== 'admin') return;
        await updateDoc(doc(db, 'sessions', id), {
          studentPermissionGranted: granted
        });
        if (sess) {
          if (granted) {
            await get().sendNotification(sess.tutorId, 'Permission Granted', 'Your student has granted you permission to complete the active lesson.', 'success');
          } else {
            await get().sendNotification(sess.tutorId, 'Permission Revoked', 'Your student has revoked or declined permission to complete the lesson.', 'error');
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${id}`);
      }
    },

    requestEndPermission: async (id) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        await updateDoc(doc(db, 'sessions', id), {
          tutorRequestedEnd: true
        });
        const sess = get().sessions.find(s => s.id === id);
        if (sess) {
          await get().sendNotification(sess.studentId, 'Completion Permission Requested', 'Your tutor wishes to complete the session. Please grant permission.', 'info');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${id}`);
      }
    },

    cancelSession: async (id) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const sess = get().sessions.find((s) => s.id === id);
        if (sess && ['completed', 'cancelled', 'rejected'].includes(sess.status)) return;
        await updateDoc(doc(db, 'sessions', id), {
          status: 'cancelled',
          statusUpdatedAt: new Date().toISOString(),
          ...(sess?.isTrial ? { trialStatus: 'cancelled' } : {}),
        });
        // Auto-stop live tracking if cancelling the tutor's last active session
        if (sess && current && current.id === sess.tutorId && current.isTrackingOn) {
          const hasOtherActive = get().sessions.some(
            (other) => other.id !== id && other.tutorId === sess.tutorId && other.status === 'active'
          );
          if (!hasOtherActive) {
            await updateDoc(doc(db, 'users', sess.tutorId), { isTrackingOn: false }).catch(() => {});
          }
        }
        if (sess && current) {
          const otherId = current.id === sess.tutorId ? sess.studentId : sess.tutorId;
          await get().sendNotification(
            otherId,
            sess.isTrial ? 'Trial Class Cancelled' : 'Booking Cancelled',
            `${current.name} cancelled the ${sess.isTrial ? 'trial class' : 'booking'} for ${sess.subject}.`,
            'warning'
          );
          sendWorkflowEmailNotification({
            eventType: sess.isTrial ? 'trial_cancelled' : 'booking_cancelled',
            sessionId: id,
            tuitionId: sess.tuitionId,
            idempotencyKey: `cancel:${id}`,
          }).catch(() => {});
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${id}`);
      }
    },

    rateSession: async (sessionId, rating, feedback) => {
      const current = get().currentUser;
      if (isAdminPreviewActive(current, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const session = get().sessions.find(s => s.id === sessionId);
        if (!session || !current) return;
        if (session.studentId !== current.id && current.role !== 'admin') return;
        if (session.status !== 'completed') return;
        if (typeof session.rating === 'number' && session.rating > 0) return;
        const safeRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 0)));
        if (safeRating < 1 || safeRating > 5) return;

        const cleanFeedback = String(feedback || '').slice(0, 1000);
        const fbUser = auth.currentUser;
        if (fbUser) {
          try {
            const idToken = await fbUser.getIdToken();
            const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/rate`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                rating: safeRating,
                feedback: cleanFeedback,
              }),
            });
            const { data } = await parseApiResponse(res);
            if (res.ok && data?.success) {
              set((state) => ({
                sessions: state.sessions.map((s) =>
                  s.id === sessionId ? { ...s, rating: safeRating, feedback: cleanFeedback } : s
                ),
              }));
              return;
            }
          } catch {
            // Fall through to client session/public_reviews update only if server unreachable
          }
        }

        // Fallback: update session + sanitized public_reviews doc without mutating /users/{tutorId}
        await updateDoc(doc(db, 'sessions', sessionId), {
          rating: safeRating,
          feedback: cleanFeedback,
          studentDisplayName: 'Verified Student',
        });

        const publicReview = sanitizePublicReview({
          id: sessionId,
          tutorId: session.tutorId,
          studentName: current.name,
          rating: safeRating,
          feedback: cleanFeedback,
          subject: session.subject,
          createdAt: new Date().toISOString(),
        });
        await setDoc(doc(db, 'public_reviews', sessionId), publicReview).catch(() => {});
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `sessions/${sessionId}`);
      }
    },

    logClass: async (studentId, tutorId, subject, date, notes = '') => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      const id = `clog_${Date.now()}`;
      try {
        await setDoc(doc(db, 'class_logs', id), {
          id,
          studentId,
          tutorId,
          subject,
          date,
          status: 'pending',
          notes,
          loggedAt: new Date().toISOString()
        });
        
        // Notify the tutor
        const student = get().currentUser;
        const studentName = student?.name || 'A student';
        await get().sendNotification(
          tutorId,
          'Class Verification Request',
          `${studentName} has marked ${date} as a conducted class for ${subject}. Please verify or dispute.`,
          'info'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `class_logs/${id}`);
      }
    },

    verifyClass: async (classLogId, status, notes = '') => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const updates: any = { 
          status,
          reviewedAt: new Date().toISOString()
        };
        if (notes) {
          updates.tutorNotes = notes;
        }
        await updateDoc(doc(db, 'class_logs', classLogId), updates);

        const log = get().classLogs.find(l => l.id === classLogId);
        if (log) {
          const tutor = get().currentUser;
          const tutorName = tutor?.name || 'Your tutor';
          const notificationTitle = status === 'verified' ? 'Class Log Verified' : 'Class Log Disputed';
          const notificationBody = status === 'verified'
            ? `${tutorName} verified that the class on ${log.date} took place.`
            : `${tutorName} disputed the class on ${log.date}.`;

          await get().sendNotification(
            log.studentId,
            notificationTitle,
            notificationBody,
            status === 'verified' ? 'success' : 'error'
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `class_logs/${classLogId}`);
      }
    },

    assignHomework: async (classLogId, homework) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        await updateDoc(doc(db, 'class_logs', classLogId), { homework });

        const log = get().classLogs.find(l => l.id === classLogId);
        if (log) {
          const tutor = get().currentUser;
          const tutorName = tutor?.name || 'Your tutor';
          await get().sendNotification(
            log.studentId,
            'New Homework Assigned',
            `${tutorName} has assigned homework for ${log.subject} on ${log.date}.`,
            'info'
          );
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `class_logs/${classLogId}`);
      }
    },

    deleteClassLog: async (classLogId) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        await deleteDoc(doc(db, 'class_logs', classLogId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `class_logs/${classLogId}`);
      }
    },

    createHomeworkAssignment: async (assignmentData) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const id = `hw_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const newAssignment: HomeworkAssignment = {
          ...assignmentData,
          id,
          status: 'assigned',
          createdAt: new Date().toISOString()
        };
        
        // Remove undefined values to prevent Firestore validation failures
        const cleanedAssignment = Object.fromEntries(
          Object.entries(newAssignment).filter(([_, value]) => value !== undefined)
        );

        await setDoc(doc(db, 'homework_assignments', id), cleanedAssignment);

        // Notify Student
        const tutor = get().currentUser;
        const tutorName = tutor?.name || 'Your tutor';
        await get().sendNotification(
          assignmentData.studentId,
          'New Homework Assignment',
          `${tutorName} has assigned you a new homework: "${assignmentData.title}".`,
          'info'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, 'homework_assignments');
      }
    },

    submitHomeworkCompletion: async (assignmentId, submissionNotes, submissionFileUrl) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const assignment = get().homeworkAssignments.find(h => h.id === assignmentId);
        if (!assignment) throw new Error('Homework assignment not found');

        const updates: Partial<HomeworkAssignment> = {
          status: 'submitted',
          submissionNotes,
          submittedAt: new Date().toISOString()
        };
        if (submissionFileUrl !== undefined) {
          updates.submissionFileUrl = submissionFileUrl;
        }

        await updateDoc(doc(db, 'homework_assignments', assignmentId), updates);

        // Notify Tutor
        const student = get().currentUser;
        const studentName = student?.name || 'Your student';
        await get().sendNotification(
          assignment.tutorId,
          'Homework Submitted',
          `${studentName} has submitted completion report for: "${assignment.title}".`,
          'success'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `homework_assignments/${assignmentId}`);
      }
    },

    reviewHomeworkAssignment: async (assignmentId, status, feedback) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        const assignment = get().homeworkAssignments.find(h => h.id === assignmentId);
        if (!assignment) throw new Error('Homework assignment not found');

        const updates: Partial<HomeworkAssignment> = {
          status,
          reviewedAt: new Date().toISOString()
        };
        if (feedback !== undefined) {
          updates.feedback = feedback;
        }

        await updateDoc(doc(db, 'homework_assignments', assignmentId), updates);

        // Notify Student
        const tutor = get().currentUser;
        const tutorName = tutor?.name || 'Your tutor';
        const titleText = status === 'completed' ? 'Homework Completed' : 'Homework Needs Revision';
        const bodyText = status === 'completed'
          ? `${tutorName} marked your homework "${assignment.title}" as completed!`
          : `${tutorName} requested revision for your homework "${assignment.title}".`;

        await get().sendNotification(
          assignment.studentId,
          titleText,
          bodyText,
          status === 'completed' ? 'success' : 'warning'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `homework_assignments/${assignmentId}`);
      }
    },

    deleteHomeworkAssignment: async (assignmentId) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      try {
        await deleteDoc(doc(db, 'homework_assignments', assignmentId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `homework_assignments/${assignmentId}`);
      }
    },

    requestWithdrawal: async (withdrawalData) => {
      if (isAdminPreviewActive(get().currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        throw new Error(ADMIN_PREVIEW_BLOCKED_MESSAGE);
      }
      const id = `with_${Date.now()}`;

      // Real-world validations
      if (withdrawalData.amount < 500) {
        throw new Error('Minimum withdrawal amount is ৳500');
      }

      const tutor = get().currentUser;
      if (!tutor || (tutor.balance || 0) < withdrawalData.amount) {
        throw new Error('Insufficient balance for this request');
      }

      const fbUser = auth.currentUser;
      let handledByServer = false;
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/withdrawals/request', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              amount: withdrawalData.amount,
              paymentMethod: withdrawalData.paymentMethod,
              bKashNumber: withdrawalData.bKashNumber,
            }),
          });
          const { data, status } = await parseApiResponse(res);
          if (status === 400 || status === 401 || status === 403 || status === 404 || status === 409) {
            throw new Error(data?.error || 'Could not process withdrawal request.');
          }
          if (res.ok && data?.success) {
            handledByServer = true;
            if (typeof data.balance === 'number') {
              set({ currentUser: { ...tutor, balance: data.balance } });
            }
          }
        } catch (apiErr: any) {
          if (
            apiErr instanceof Error &&
            !apiErr.message.toLowerCase().includes('fetch') &&
            !apiErr.message.toLowerCase().includes('network')
          ) {
            throw apiErr;
          }
        }
      }

      try {
        if (!handledByServer) {
          // Atomic client-side transaction matching Firestore rules lastWithdrawalId invariant
          const batch = writeBatch(db);
          batch.update(doc(db, 'users', withdrawalData.tutorId), {
            balance: increment(-withdrawalData.amount),
            lastWithdrawalId: id,
          });
          batch.set(doc(db, 'withdrawals', id), {
            ...withdrawalData,
            id,
            status: 'pending',
            timestamp: new Date().toISOString(),
          });
          await batch.commit();
        }

        // Notify Admin
        const admin = get().users.find(u => u.role === 'admin');
        if (admin) {
          await get().sendNotification(admin.id, 'Financial: Payout Hook', `Expert ${tutor.name} requested ৳${withdrawalData.amount} via ${withdrawalData.paymentMethod.toUpperCase()}`, 'warning');
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `withdrawals/${id}`);
      }
    },

    sendMessage: async (msgData) => {
      if (
        isAdminPreviewActive(get().currentUser, get().adminPreviewRole) ||
        isSyntheticPreviewUserId(msgData.senderId) ||
        isSyntheticPreviewUserId(msgData.receiverId)
      ) {
        get().showAdminPreviewNotice();
        return;
      }
      const cleanContent = String(msgData.content || '').trim();
      if (!cleanContent) {
        throw new Error('Message content cannot be empty.');
      }
      const id = `msg_${Date.now()}`;
      try {
        await setDoc(doc(db, 'messages', id), {
          ...msgData,
          content: cleanContent,
          id,
          participants: [msgData.senderId, msgData.receiverId],
          timestamp: new Date().toISOString(),
          isRead: false
        });
        
        // Notify Receiver
        const senderName = get().currentUser?.role === 'admin' ? 'EDUTRACK ADMIN' : (get().currentUser?.name || 'User');
        await get().sendNotification(
          msgData.receiverId, 
          'New Secure Transmission', 
          `Received a message from ${senderName}`, 
          'info'
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `messages/${id}`);
      }
    },

    markMessagesAsRead: async (senderId) => {
      const user = get().currentUser;
      if (!user) return;
      
      const unreadMessages = get().messages.filter(m => 
        m.receiverId === user.id && m.senderId === senderId && !m.isRead
      );

      if (unreadMessages.length === 0) return;

      try {
        const promises = unreadMessages.map(m => 
          updateDoc(doc(db, 'messages', m.id), { isRead: true })
        );
        await Promise.all(promises);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'messages/markAsRead');
      }
    },

    sendNotification: async (userId, title, message, type = 'info') => {
      // Prevent creating duplicate unread notifications with identical title and message
      const existingNotifs = get().notifications || [];
      const duplicate = existingNotifs.find(n => 
        n.userId === userId && 
        !n.isRead && 
        n.title === title && 
        n.message === message
      );
      if (duplicate) return;

      const current = get().currentUser;
      const fbUser = auth.currentUser;
      if (userId !== current?.id && current?.role !== 'admin' && fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/notifications/dispatch-in-app', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ userId, title, message, type }),
          });
          if (res.ok) return;
          if (res.status === 403 || res.status === 400) {
            console.warn('In-app notification dispatch rejected:', res.status);
            return;
          }
        } catch (apiErr) {
          console.warn('Non-blocking backend notification dispatch error, falling back:', apiErr);
        }
      }

      const id = `notif_${Date.now()}`;
      try {
        await setDoc(doc(db, 'notifications', id), {
          id,
          userId,
          title,
          message,
          type,
          isRead: false,
          timestamp: new Date().toISOString()
        });
      } catch (error) {
        console.warn('Non-blocking notification write failed:', error);
      }
    },

    markAsRead: async (id) => {
      try {
        await updateDoc(doc(db, 'notifications', id), { isRead: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
      }
    },

    markAllAsRead: async (userId?: string) => {
      const targetUid = userId || get().currentUser?.id;
      if (!targetUid) return;

      const unread = get().notifications.filter(
        (n) => n.userId === targetUid && !n.isRead && Boolean(n.id)
      );
      if (unread.length === 0) return;

      set((state) => ({
        notifications: state.notifications.map((n) =>
          n.userId === targetUid ? { ...n, isRead: true } : n
        ),
      }));

      try {
        const CHUNK_SIZE = 450;
        for (let i = 0; i < unread.length; i += CHUNK_SIZE) {
          const chunk = unread.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const notif of chunk) {
            batch.update(doc(db, 'notifications', notif.id), { isRead: true });
          }
          await batch.commit();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `notifications/${targetUid}/markAllAsRead`);
      }
    },

    toggleNotifyTutor: async (tutorId: string) => {
      const currentUser = get().currentUser;
      if (isAdminPreviewActive(currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return false;
      }
      if (!currentUser) return false;

      const currentList = Array.isArray(currentUser.notifyTutorIds) ? currentUser.notifyTutorIds : [];
      const isAlreadySubscribed = currentList.includes(tutorId);
      const updatedList = isAlreadySubscribed
        ? currentList.filter(id => id !== tutorId)
        : [...currentList, tutorId];

      const tutor = get().users.find(u => u.id === tutorId);
      const tutorName = tutor?.name || 'Your Tutor';

      try {
        await updateDoc(doc(db, 'users', currentUser.id), {
          notifyTutorIds: updatedList
        });

        const updatedUser = { ...currentUser, notifyTutorIds: updatedList };
        set({ currentUser: updatedUser });
        try {
          localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedUser));
        } catch (e) {}

        if (!isAlreadySubscribed) {
          await get().sendNotification(
            currentUser.id,
            '🔔 Class Alerts Activated',
            `You will receive a push notification 30 minutes before every scheduled class starts with ${tutorName}.`,
            'success'
          );
        } else {
          await get().sendNotification(
            currentUser.id,
            '🔕 Class Alerts Muted',
            `You will no longer receive 30-minute pre-class push alerts for ${tutorName}.`,
            'info'
          );
        }

        return !isAlreadySubscribed;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${currentUser.id}`);
        return isAlreadySubscribed;
      }
    },

    toggleSavedTutor: async (tutorId: string) => {
      const currentUser = get().currentUser;
      if (isAdminPreviewActive(currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return false;
      }
      if (!currentUser || !tutorId) return false;

      const currentSaved = Array.isArray(currentUser.savedTutors) ? currentUser.savedTutors : [];
      const isAlreadySaved = currentSaved.includes(tutorId);
      const updatedSaved = isAlreadySaved
        ? currentSaved.filter((id) => id !== tutorId)
        : Array.from(new Set([...currentSaved, tutorId])).slice(0, 200);

      try {
        await updateDoc(doc(db, 'users', currentUser.id), {
          savedTutors: updatedSaved,
        });

        const updatedUser = { ...currentUser, savedTutors: updatedSaved };
        set({ currentUser: updatedUser });
        try {
          localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedUser));
        } catch {}
        return !isAlreadySaved;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${currentUser.id}`);
        return isAlreadySaved;
      }
    },

    toggleSavedTuition: async (tuitionId: string) => {
      const currentUser = get().currentUser;
      if (isAdminPreviewActive(currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return false;
      }
      const cleanId = String(tuitionId || '').trim();
      if (!cleanId) return false;

      if (!currentUser) {
        try {
          const raw = localStorage.getItem(GUEST_SAVED_TUITIONS_KEY);
          const list: string[] = raw ? JSON.parse(raw) : [];
          const exists = Array.isArray(list) && list.includes(cleanId);
          const next = exists ? list.filter((id) => id !== cleanId) : Array.from(new Set([...(list || []), cleanId]));
          localStorage.setItem(GUEST_SAVED_TUITIONS_KEY, JSON.stringify(next));
          return !exists;
        } catch {
          return false;
        }
      }

      const currentSaved = Array.isArray(currentUser.savedTuitions) ? currentUser.savedTuitions : [];
      const isAlreadySaved = currentSaved.includes(cleanId);
      const updatedSaved = isAlreadySaved
        ? currentSaved.filter((id) => id !== cleanId)
        : Array.from(new Set([...currentSaved, cleanId])).slice(0, 200);

      try {
        await updateDoc(doc(db, 'users', currentUser.id), {
          savedTuitions: updatedSaved,
        });

        const updatedUser = { ...currentUser, savedTuitions: updatedSaved };
        set({ currentUser: updatedUser });
        try {
          localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedUser));
        } catch {}
        return !isAlreadySaved;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${currentUser.id}`);
        return isAlreadySaved;
      }
    },

    updateNotificationPreferences: async (prefs: Partial<NotificationPreferences>) => {
      const currentUser = get().currentUser;
      if (isAdminPreviewActive(currentUser, get().adminPreviewRole)) {
        get().showAdminPreviewNotice();
        return;
      }
      if (!currentUser) return;
      const existing = currentUser.notificationPreferences || {
        emailAlertsEnabled: true,
        tuitionAlertFrequency: 'instant',
        inAppAlertsEnabled: true,
      };
      const merged: NotificationPreferences = {
        emailAlertsEnabled:
          prefs.emailAlertsEnabled !== undefined
            ? Boolean(prefs.emailAlertsEnabled)
            : existing.emailAlertsEnabled !== false,
        tuitionAlertFrequency:
          prefs.tuitionAlertFrequency === 'instant' ||
          prefs.tuitionAlertFrequency === 'daily_digest' ||
          prefs.tuitionAlertFrequency === 'off'
            ? prefs.tuitionAlertFrequency
            : existing.tuitionAlertFrequency || 'instant',
        inAppAlertsEnabled:
          prefs.inAppAlertsEnabled !== undefined
            ? Boolean(prefs.inAppAlertsEnabled)
            : existing.inAppAlertsEnabled !== false,
      };
      try {
        await updateDoc(doc(db, 'users', currentUser.id), {
          notificationPreferences: merged,
        });
        const updatedUser = { ...currentUser, notificationPreferences: merged };
        set({ currentUser: updatedUser });
        try {
          localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedUser));
        } catch {}
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${currentUser.id}`);
      }
    },

    setTyping: async (targetId, isTyping) => {
      const user = get().currentUser;
      if (!user) return;
      try {
        await setDoc(doc(db, 'typing', user.id), {
          typingTo: isTyping ? targetId : null,
          updatedAt: Timestamp.now()
        }, { merge: true });
      } catch (error) {
        // Silently fail for typing status to avoid UI flicker
        console.warn('Typing status update failed');
      }
    }
  };
});

function persistOfflineData(uid: string, state: any) {
  if (!uid) return;
  try {
    const viewerRole: Role | undefined = state.currentUser?.role;
    const currentSessions: Session[] = Array.isArray(state.sessions) ? state.sessions : [];
    const safeUsers = Array.isArray(state.users)
      ? state.users.map((u: User) =>
          viewerRole && viewerRole !== 'admin' && u.role === 'tutor' && u.id !== uid
            ? sanitizeTutorProfileForViewer(u, { id: uid, role: viewerRole }, currentSessions).tutor
            : u
        )
      : [];

    const cacheData = {
      sessions: currentSessions,
      classLogs: state.classLogs || [],
      messages: state.messages || [],
      users: safeUsers,
      homeworkAssignments: state.homeworkAssignments || [],
      payments: state.payments || [],
      notifications: state.notifications || [],
      withdrawals: state.withdrawals || [],
      referrals: state.referrals || [],
      studentProfiles: state.studentProfiles || [],
      cachedAt: new Date().toISOString()
    };
    localStorage.setItem(`edutrack_offline_cache_${uid}`, JSON.stringify(cacheData));
  } catch (err) {
    console.warn('Failed to persist offline state cache:', err);
  }
}

function loadOfflineData(uid: string, role: Role, set: any) {
  if (!uid) return;
  try {
    const raw = localStorage.getItem(`edutrack_offline_cache_${uid}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed) {
        const cachedSessions: Session[] = Array.isArray(parsed.sessions)
          ? parsed.sessions.filter(Boolean).map(normalizeSessionRecord)
          : [];
        const cachedUsers: User[] = Array.isArray(parsed.users)
          ? parsed.users
              .filter(Boolean)
              .map((rawU: User) => {
                const u = normalizeUserProfileFields(rawU);
                return role !== 'admin' && u.role === 'tutor' && u.id !== uid
                  ? (sanitizeTutorProfileForViewer(u, { id: uid, role }, cachedSessions).tutor as User)
                  : u;
              })
          : [];
        set({
          sessions: cachedSessions,
          classLogs: Array.isArray(parsed.classLogs) ? parsed.classLogs.filter(Boolean).map(normalizeClassLogRecord) : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages.filter(Boolean).map(normalizeMessageRecord) : [],
          users: cachedUsers,
          homeworkAssignments: Array.isArray(parsed.homeworkAssignments) ? parsed.homeworkAssignments.filter(Boolean).map(normalizeHomeworkRecord) : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments.filter(Boolean).map(normalizePaymentRecord) : [],
          notifications: Array.isArray(parsed.notifications) ? parsed.notifications.filter(Boolean).map(normalizeNotificationRecord) : [],
          withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals.filter(Boolean) : [],
          referrals: Array.isArray(parsed.referrals) ? parsed.referrals.filter(Boolean) : [],
          studentProfiles: Array.isArray(parsed.studentProfiles) ? parsed.studentProfiles.filter(Boolean) : []
        });
      }
    }
  } catch (err) {
    console.warn('Failed to load offline state cache:', err);
  }
}

function setupListeners(uid: string, role: Role, set: any, get: any) {
  cleanupListeners();

  // Load local offline cached schedules & messages immediately so app works seamlessly offline
  loadOfflineData(uid, role, set);

  let rawUsersList: User[] = [];
  const privateMediaByUserId = new Map<string, Partial<User>>();
  let previousConfirmedTutorIds = new Set<string>();
  let legacyMediaMigrated = false;

  const syncUsersWithSessions = () => {
    const currentSessions: Session[] = get().sessions || [];
    let users = rawUsersList.map((raw) => {
      const privateMedia = privateMediaByUserId.get(raw.id);
      const merged = privateMedia ? ({ ...raw, ...privateMedia } as User) : raw;
      const hydrated = normalizeUserProfileFields(merged);

      if (hydrated.role === 'admin') {
        return {
          id: hydrated.id,
          name: 'ADMIN ACCOUNT',
          email: hydrated.email,
          role: 'admin',
          profileImage: '/admin_profile.png',
          isVerified: true,
        } as User;
      }

      if (role !== 'admin' && hydrated.id !== uid) {
        if (hydrated.role === 'tutor') {
          return sanitizeTutorProfileForViewer(
            hydrated,
            { id: uid, role },
            currentSessions
          ).tutor as User;
        }
        const sanitized = { ...hydrated };
        delete sanitized.nidNumber;
        delete sanitized.nidFrontImg;
        delete sanitized.nidBackImg;
        delete sanitized.documents;
        delete sanitized.profilePhotoKey;
        delete sanitized.balance;
        delete sanitized.fcmToken;
        delete (sanitized as any).password;
        return sanitized;
      }

      return hydrated;
    }).filter((user): user is User => Boolean(user && user.id));

    if (role !== 'admin') {
      users = users.filter((user) => !user.isBlocked);
    }
    set({ users });
    persistOfflineData(uid, get());
  };

  // 1. Listen to OWN user document for real-time profile updates (balance, verification, etc.)
  const unsubSelf = onSnapshot(doc(db, 'users', uid), async (snapshot) => {
    if (snapshot.exists()) {
      const rawData = { id: snapshot.id, ...snapshot.data() } as User;
      const ownPrivateMedia = privateMediaByUserId.get(uid);
      const mergedSelf = ownPrivateMedia ? ({ ...rawData, ...ownPrivateMedia } as User) : rawData;
      const userData = normalizeUserProfileFields(mergedSelf);
      const lowerSelfEmail = userData.email?.toLowerCase();
      if (lowerSelfEmail === 'edutrackbangladesh@gmail.com' || lowerSelfEmail === 'm13hmahadi.personal@gmail.com') {
        if (userData.role !== 'admin' || !userData.isVerified) {
          const updatedData = { ...userData, role: 'admin' as Role, isVerified: true };
          set({ currentUser: updatedData });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedData));
          } catch {}
          try {
            await updateDoc(doc(db, 'users', uid), { role: 'admin', isVerified: true });
          } catch (e) {
            console.error("Error upgrading main admin role in Firestore:", e);
          }
          return;
        }
      }

      // Auto-migrate legacy tutor private media fields off the public user doc without losing any existing photo/NID/docs
      if (
        rawData.role === 'tutor' &&
        auth.currentUser?.uid === uid &&
        !legacyMediaMigrated &&
        (cleanMeaningfulString(rawData.profileImage) ||
          cleanMeaningfulString(rawData.nidFrontImg) ||
          cleanMeaningfulString(rawData.nidBackImg) ||
          (Array.isArray(rawData.documents) && rawData.documents.length > 0))
      ) {
        legacyMediaMigrated = true;
        try {
          const mediaRef = doc(db, 'users', uid, 'private', 'media');
          const existingMediaSnap = await getDoc(mediaRef);
          const existingMedia = existingMediaSnap.exists() ? existingMediaSnap.data() : {};
          const migratedMedia = cleanUndefined({
            profileImage: existingMedia.profileImage || rawData.profileImage || '',
            profilePhotoKey: existingMedia.profilePhotoKey || rawData.profilePhotoKey || '',
            nidFrontImg: existingMedia.nidFrontImg || rawData.nidFrontImg,
            nidBackImg: existingMedia.nidBackImg || rawData.nidBackImg,
            documents:
              Array.isArray(existingMedia.documents) && existingMedia.documents.length > 0
                ? existingMedia.documents
                : rawData.documents,
            updatedAt: new Date().toISOString(),
          });
          privateMediaByUserId.set(uid, migratedMedia);
          await setDoc(mediaRef, migratedMedia, { merge: true });
          await updateDoc(doc(db, 'users', uid), {
            hasProfilePhoto: resolveTutorHasProfilePhoto({
              ...rawData,
              profileImage: migratedMedia.profileImage,
            }),
            photoVersion: rawData.photoVersion || Date.now(),
            profileImage: '',
            nidFrontImg: deleteField(),
            nidBackImg: deleteField(),
            documents: deleteField(),
            profilePhotoKey: deleteField(),
          });
        } catch (migErr) {
          console.warn('Non-blocking legacy tutor media isolation skipped:', migErr);
        }
      }

      // Safe idempotent migration: if a legacy student doc saved school into `university` or saved literal "Not Specified", heal canonical `school` field in Firestore
      if (
        rawData.role === 'student' &&
        auth.currentUser?.uid === uid &&
        ((rawData.school === 'Not Specified' || !cleanMeaningfulString(rawData.school)) && cleanMeaningfulString(rawData.university))
      ) {
        try {
          await updateDoc(doc(db, 'users', uid), {
            school: userData.school || '',
          });
        } catch (migErr) {
          console.warn('Non-blocking legacy student school migration skipped:', migErr);
        }
      }

      const finalMergedSelf = normalizeUserProfileFields({
        ...userData,
        ...(privateMediaByUserId.get(uid) || {}),
      } as User);
      const computedSelfCompletion = calculateProfileCompletion(finalMergedSelf, {
        studentProfiles: get().studentProfiles,
      });
      finalMergedSelf.profileCompletionPercentage = computedSelfCompletion.percentage;
      set({ currentUser: finalMergedSelf });
      try {
        localStorage.setItem('edutrack_cached_user', JSON.stringify(finalMergedSelf));
      } catch {}
    } else {
      // User document not found in snapshot: check if auth is still active before clearing
      if (!auth.currentUser || auth.currentUser.uid !== uid) {
        set({ currentUser: null });
      }
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  });
  activeUnsubscribes.push(unsubSelf);

  // 1a. Subscribe to owner's private media doc for tutors, or all private media docs for admins
  if (role === 'tutor') {
    const unsubOwnPrivateMedia = onSnapshot(
      doc(db, 'users', uid, 'private', 'media'),
      (snap) => {
        if (snap.exists()) {
          const mediaData = snap.data() as Partial<User>;
          privateMediaByUserId.set(uid, mediaData);
          const cur = get().currentUser;
          if (cur && cur.id === uid) {
            const hydrated = normalizeUserProfileFields({ ...cur, ...mediaData } as User);
            set({ currentUser: hydrated });
            try {
              localStorage.setItem('edutrack_cached_user', JSON.stringify(hydrated));
            } catch {}
          }
        }
      },
      (err) => {
        console.warn('Non-blocking: could not listen to own private media:', err);
      }
    );
    activeUnsubscribes.push(unsubOwnPrivateMedia);
  } else if (role === 'admin') {
    const unsubAdminPrivateMedia = onSnapshot(
      query(collectionGroup(db, 'private'), limit(500)),
      (snapshot) => {
        snapshot.docs.forEach((docSnap) => {
          if (docSnap.id !== 'media') return;
          const parentUserId = docSnap.ref.parent.parent?.id;
          if (parentUserId) {
            privateMediaByUserId.set(parentUserId, docSnap.data() as Partial<User>);
          }
        });
        syncUsersWithSessions();
      },
      (err) => {
        console.warn('Non-blocking: admin private media group listener error:', err);
      }
    );
    activeUnsubscribes.push(unsubAdminPrivateMedia);
  }

  // 1b. Listen to Guardian-managed student profiles for student/guardian accounts
  if (role === 'student') {
    const studentProfilesQuery = query(
      collection(db, 'student_profiles'),
      where('guardianId', '==', uid),
      limit(50)
    );
    const unsubStudentProfiles = onSnapshot(
      studentProfilesQuery,
      (snapshot) => {
        const studentProfiles = snapshot.docs.map(
          (docSnap) => ({ id: docSnap.id, ...docSnap.data() } as StudentProfileRecord)
        );
        const cur = get().currentUser;
        if (cur && cur.id === uid) {
          const nextCompletion = calculateProfileCompletion(cur, { studentProfiles });
          const updatedCur: User = {
            ...cur,
            profileCompletionPercentage: nextCompletion.percentage,
          };
          set({ studentProfiles, currentUser: updatedCur });
          try {
            localStorage.setItem('edutrack_cached_user', JSON.stringify(updatedCur));
          } catch {}
        } else {
          set({ studentProfiles });
        }
        persistOfflineData(uid, get());
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'student_profiles');
      }
    );
    activeUnsubscribes.push(unsubStudentProfiles);
  }

  // 2. Listen to verified public tutors (for students/tutors) or full users collection (admin only)
  let publicTutorsList: User[] = [];
  let authorizedPeersList: User[] = [];
  let lastPeersFetchKey = '';
  let peersFetchInFlight = false;

  const mergeAndSyncNonAdminUsers = () => {
    const mergedById = new Map<string, User>();
    for (const pubTutor of publicTutorsList) {
      if (pubTutor && pubTutor.id) {
        mergedById.set(pubTutor.id, pubTutor);
      }
    }
    for (const peer of authorizedPeersList) {
      if (!peer || !peer.id) continue;
      const existing = mergedById.get(peer.id);
      mergedById.set(peer.id, existing ? ({ ...existing, ...peer } as User) : peer);
    }
    rawUsersList = Array.from(mergedById.values());
    syncUsersWithSessions();
  };

  const refreshAuthorizedPeers = async (force = false) => {
    if (role === 'admin') return;
    const currentSessions: Session[] = get().sessions || [];
    const currentMessages: Message[] = get().messages || [];
    const peerKey = [
      uid,
      ...currentSessions.map((s) => `${s.id}:${s.status}`).sort(),
      ...Array.from(
        new Set(
          currentMessages.flatMap((m) => [m.senderId, m.receiverId]).filter((id) => id && id !== uid)
        )
      ).sort(),
    ].join('|');

    if (!force && (peersFetchInFlight || peerKey === lastPeersFetchKey)) {
      return;
    }
    const fbUser = auth.currentUser;
    if (!fbUser || fbUser.uid !== uid) return;

    peersFetchInFlight = true;
    lastPeersFetchKey = peerKey;
    try {
      const idToken = await fbUser.getIdToken();
      const res = await fetch('/api/users/peers', {
        headers: {
          Authorization: `Bearer ${idToken}`,
          Accept: 'application/json',
        },
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data?.peers)) {
          authorizedPeersList = data.peers.filter((p: any) => p && p.id) as User[];
          mergeAndSyncNonAdminUsers();
        }
      }
    } catch {
      // Non-blocking peer hydration
    } finally {
      peersFetchInFlight = false;
    }
  };

  if (role === 'admin') {
    const usersQuery = query(collection(db, 'users'), limit(600));
    const unsubUsers = onSnapshot(usersQuery, (snapshot) => {
      rawUsersList = snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() } as User));
      syncUsersWithSessions();
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    });
    activeUnsubscribes.push(unsubUsers);
  } else {
    const publicTutorsQuery = query(
      collection(db, 'public_tutors'),
      where('isVerified', '==', true),
      limit(250)
    );
    const unsubPublicTutors = onSnapshot(publicTutorsQuery, (snapshot) => {
      publicTutorsList = snapshot.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() } as User));
      mergeAndSyncNonAdminUsers();
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'public_tutors');
    });
    activeUnsubscribes.push(unsubPublicTutors);
    refreshAuthorizedPeers(true).catch(() => {});
  }

  // Listen to relevant payments
  let paymentsQuery = query(collection(db, 'payments'), limit(400));
  if (role === 'student') {
    paymentsQuery = query(collection(db, 'payments'), where('studentId', '==', uid), limit(150));
  } else if (role === 'tutor') {
    paymentsQuery = query(collection(db, 'payments'), where('tutorId', '==', uid), limit(150));
  }
  
  const unsubPayments = onSnapshot(paymentsQuery, (snapshot) => {
    const payments = snapshot.docs.map(doc => normalizePaymentRecord({ id: doc.id, ...doc.data() }));
    set({ payments });
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'payments');
  });
  activeUnsubscribes.push(unsubPayments);

  // Listen to sessions
  let sessionsQuery = query(collection(db, 'sessions'), limit(400));
  if (role === 'student') {
    sessionsQuery = query(collection(db, 'sessions'), where('studentId', '==', uid), limit(150));
  } else if (role === 'tutor') {
    sessionsQuery = query(collection(db, 'sessions'), where('tutorId', '==', uid), limit(150));
  }
  const unsubSessions = onSnapshot(sessionsQuery, (snapshot) => {
    const sessions = snapshot.docs.map(doc => normalizeSessionRecord({ id: doc.id, ...doc.data() }));
    const nextConfirmedTutorIds = new Set(
      sessions
        .filter((s) => s.studentId === uid && CONFIRMED_PHOTO_STATUSES.has(s.status))
        .map((s) => s.tutorId)
    );
    for (const prevTutorId of previousConfirmedTutorIds) {
      if (!nextConfirmedTutorIds.has(prevTutorId)) {
        clearAuthorizedPhotoCache(prevTutorId);
      }
    }
    previousConfirmedTutorIds = nextConfirmedTutorIds;
    set({ sessions });
    syncUsersWithSessions();
    if (role !== 'admin') {
      refreshAuthorizedPeers(false).catch(() => {});
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'sessions');
  });
  activeUnsubscribes.push(unsubSessions);

  // Listen to withdrawals
  if (role === 'tutor' || role === 'admin') {
    let withdrawalsQuery = query(collection(db, 'withdrawals'), limit(300));
    if (role === 'tutor') {
      withdrawalsQuery = query(collection(db, 'withdrawals'), where('tutorId', '==', uid), limit(100));
    }
    const unsubWithdrawals = onSnapshot(withdrawalsQuery, (snapshot) => {
      const withdrawals = snapshot.docs.map(doc => {
        const raw = doc.data() || {};
        const rawMethod = typeof raw.paymentMethod === 'string' ? raw.paymentMethod.toLowerCase() : typeof raw.method === 'string' ? raw.method.toLowerCase() : 'bkash';
        const safeMethod: Withdrawal['paymentMethod'] =
          rawMethod === 'nagad' || rawMethod === 'bank' ? rawMethod : 'bkash';
        const safeStatus: Withdrawal['status'] =
          raw.status === 'approved' || raw.status === 'rejected' ? raw.status : 'pending';
        return {
          ...raw,
          id: doc.id,
          tutorId: typeof raw.tutorId === 'string' ? raw.tutorId : '',
          amount: Number.isFinite(Number(raw.amount)) ? Number(raw.amount) : 0,
          bKashNumber: typeof raw.bKashNumber === 'string' ? raw.bKashNumber : String(raw.accountDetails || ''),
          paymentMethod: safeMethod,
          status: safeStatus,
          timestamp: normalizeDateString(raw.timestamp || raw.date, new Date().toISOString()),
        } as Withdrawal;
      });
      set({ withdrawals });
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'withdrawals');
    });
    activeUnsubscribes.push(unsubWithdrawals);
  }

  // Listen to messages where user is sender or receiver
  const messagesQuery = query(collection(db, 'messages'), where('participants', 'array-contains', uid), limit(300));
  
  const unsubMessages = onSnapshot(messagesQuery, (snapshot) => {
    const messages = snapshot.docs.map(doc => normalizeMessageRecord({ id: doc.id, ...doc.data() }));
    set({ messages });
    persistOfflineData(uid, get());
    if (role !== 'admin') {
      refreshAuthorizedPeers(false).catch(() => {});
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'messages');
  });
  activeUnsubscribes.push(unsubMessages);

  // Listen to notifications
  const notificationsQuery = query(collection(db, 'notifications'), where('userId', '==', uid), limit(100));
  const unsubNotifs = onSnapshot(notificationsQuery, (snapshot) => {
    const notifications = snapshot.docs.map(doc => normalizeNotificationRecord({ id: doc.id, ...doc.data() }));
    set({ notifications });
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  });
  activeUnsubscribes.push(unsubNotifs);

  // Listen to class verifications
  let classLogsQuery;
  if (role === 'student') {
    classLogsQuery = query(collection(db, 'class_logs'), where('studentId', '==', uid), limit(200));
  } else if (role === 'tutor') {
    classLogsQuery = query(collection(db, 'class_logs'), where('tutorId', '==', uid), limit(200));
  } else {
    classLogsQuery = query(collection(db, 'class_logs'), limit(400));
  }
  const unsubClassLogs = onSnapshot(classLogsQuery, (snapshot) => {
    const classLogs = snapshot.docs.map(doc => normalizeClassLogRecord({ id: doc.id, ...doc.data() }));
    set({ classLogs });
    persistOfflineData(uid, get());
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'class_logs');
  });
  activeUnsubscribes.push(unsubClassLogs);

  // Listen to homework assignments
  let homeworkQuery;
  if (role === 'student') {
    homeworkQuery = query(collection(db, 'homework_assignments'), where('studentId', '==', uid), limit(200));
  } else if (role === 'tutor') {
    homeworkQuery = query(collection(db, 'homework_assignments'), where('tutorId', '==', uid), limit(200));
  } else {
    homeworkQuery = query(collection(db, 'homework_assignments'), limit(400));
  }
  const unsubHomework = onSnapshot(homeworkQuery, (snapshot) => {
    const homeworkAssignments = snapshot.docs.map(doc => normalizeHomeworkRecord({ id: doc.id, ...doc.data() }));
    set({ homeworkAssignments });
    persistOfflineData(uid, get());
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'homework_assignments');
  });
  activeUnsubscribes.push(unsubHomework);

  // Listen to typing indicators (bounded to prevent full-collection streaming at scale)
  const unsubTyping = onSnapshot(
    query(collection(db, 'typing'), limit(100)),
    (snapshot) => {
      const typingStatus: { [userId: string]: string | null } = {};
      snapshot.docs.forEach((docSnap) => {
        const data = docSnap.data();
        if (data) {
          typingStatus[docSnap.id] = data.typingTo ?? null;
        }
      });
      set({ typingStatus });
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'typing');
    }
  );
  activeUnsubscribes.push(unsubTyping);

  // Listen to referrals
  let referralsQuery;
  if (role === 'admin') {
    referralsQuery = query(collection(db, 'referrals'), limit(300));
  } else {
    referralsQuery = query(collection(db, 'referrals'), where('referrerId', '==', uid), limit(100));
  }
  const unsubReferrals = onSnapshot(referralsQuery, (snapshot) => {
    const referrals = snapshot.docs.map(doc => ({ id: doc.id, ...(doc.data() as any) } as Referral));
    set({ referrals });
  }, (error) => {
    handleFirestoreError(error, OperationType.LIST, 'referrals');
  });
  activeUnsubscribes.push(unsubReferrals);
}
