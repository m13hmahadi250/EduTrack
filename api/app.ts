import "dotenv/config";
import express from "express";
import path from "path";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";
import compression from "compression";
import multer from "multer";
import sharp from "sharp";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import crypto from "crypto";
import dns from "dns";
import { generateSitemap } from "./sitemap.js";
import {
  buildEduTrackSystemInstruction,
  ChatRateLimiter,
  SanitizedChatMessage,
  SafeChatRole,
  sanitizeChatbotPublicError,
  validateAndSanitizeChatPayload,
} from "./chatbotConfig.js";
import {
  sendBrevoEmail,
  generateWelcomeEmailHtml,
  generateWelcomeEmailText,
  generateOtpEmailHtml,
  generateOtpEmailText,
  generatePasswordResetEmailHtml,
  generatePasswordResetEmailText,
  generateBulkCampaignEmailHtml,
  generateBulkCampaignEmailText,
  generateWorkflowNotificationEmailHtml,
  generateWorkflowNotificationEmailText,
  WorkflowNotificationEventType,
  redactSensitiveContactText,
} from "./mailService.js";
import {
  AuthChallengeStore,
  StorageUnavailableError,
  getAuthChallengeStore,
} from "./authStore.js";
import {
  isFirebaseAdminConfigured,
  lookupFirebaseUserByEmail,
  updateFirebaseUserPassword,
  updateFirebaseUserEmailVerified,
  firestoreGetDoc,
  firestoreSetDoc,
  firestoreQueryByField,
  verifyFirebaseIdToken,
  firestoreGetDocWithToken,
  firestoreGetSubdoc,
  firestoreHasConfirmedSession,
  firestoreCreateDocIfAbsentWithToken,
  firestorePatchDocWithToken,
  firestoreDeleteDocWithToken,
  firestoreCommitAtomicWrites,
  firestoreSetDocWithToken,
  firestoreSetSubdocWithToken,
  firestoreListSubcollectionWithToken,
  firestoreQueryByFieldWithToken,
  firestoreQueryArrayContainsWithToken,
  firestoreQueryApplicationsForTutor,
  firestoreQueryUsersByPhoneVariants,
  firestoreListCollectionWithToken,
  firestoreGetPublicSystemDoc,
  firestoreQueryVerifiedPublicTutors,
  firestoreGetPublicTutorById,
  firestoreQueryPublicTutorReviews,
  firestoreQueryPublicTuitions,
  firestoreGetPublicTuitionById,
  VerifiedFirebaseToken,
} from "./firebaseAdmin.js";
import {
  pickPublicTutorFields,
  pickPublicTuitionFields,
  pickAuthorizedPeerFields,
  sanitizePublicReview,
  sanitizeLegacyReviewRecord,
  redactPublicFreeText,
} from "../shared/tutorPrivacy.js";
import { isTutorEligibleForHome, isTutorVerified } from "../shared/tutorListing.js";
import { evaluatePasswordStrength } from "../shared/passwordPolicy.js";
import {
  normalizeBdPhoneDetails,
  PHONE_CONFLICT_ERROR_MESSAGE,
} from "../shared/phoneValidation.js";
import {
  DISPOSABLE_EMAIL_ERROR_BILINGUAL,
  DISPOSABLE_EMAIL_ERROR_BN,
  DISPOSABLE_EMAIL_ERROR_EN,
  isTrustedInstitutionalOrMajorDomain,
  normalizeEmailDomain,
  validateEmailAddress,
} from "../shared/emailValidation.js";
import {
  generateRequestId,
  getFirebasePublicConfig,
  getSafeHealthStatus,
  getServerOtpSigningSecret,
  recordAuthFailureEvent,
} from "./config.js";

export interface FirebaseResetAdapter {
  isConfigured: () => boolean;
  lookupUserByEmail: (email: string) => Promise<{
    uid: string;
    email: string;
    emailVerified: boolean;
    providers: string[];
    disabled: boolean;
  } | null>;
  updatePassword: (uid: string, newPassword: string) => Promise<void>;
  confirmOobReset?: (oobCode: string, newPassword: string) => Promise<{ ok: boolean; error?: string; code?: string }>;
  sendOobResetEmail?: (email: string, continueUrl?: string) => Promise<{ ok: boolean; error?: string }>;
  setEmailVerified?: (uid: string, emailVerified: boolean) => Promise<void>;
}

export type EmailSender = (params: {
  toEmail: string;
  toName?: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
}) => Promise<{
  success: boolean;
  simulated?: boolean;
  messageId?: string;
  error?: string;
  message?: any;
  isIpError?: boolean;
  isKeyError?: boolean;
  isEmailError?: boolean;
  isNetworkError?: boolean;
  brevoLink?: string;
}>;

export type VerificationDocKind = "nid-front" | "nid-back" | "academic";

export interface MediaAuthorizationStore {
  getUserRoleAndStatus: (
    uid: string,
    callerIdToken?: string
  ) => Promise<{ role: string; isBlocked?: boolean } | null>;
  getTutorPhotoSource: (
    tutorId: string,
    callerIdToken?: string
  ) => Promise<{ key?: string; url?: string } | null>;
  getVerificationDocSource?: (
    tutorId: string,
    docKind: VerificationDocKind,
    index: number,
    callerIdToken?: string
  ) => Promise<{ key?: string; url?: string } | null>;
  hasConfirmedSession: (
    studentId: string,
    tutorId: string,
    callerIdToken?: string
  ) => Promise<boolean>;
}

export interface WorkflowNotificationStore {
  getSessionDoc: (sessionId: string, callerIdToken?: string) => Promise<Record<string, any> | null>;
  getTuitionDoc: (tuitionId: string, callerIdToken?: string) => Promise<Record<string, any> | null>;
  getUserDoc: (userId: string, callerIdToken?: string) => Promise<Record<string, any> | null>;
  claimIdempotencyKey: (
    eventKey: string,
    metadata: Record<string, any>,
    callerIdToken?: string
  ) => Promise<"claimed" | "already_exists">;
  updateEventStatus?: (
    eventKey: string,
    status: "sent" | "failed" | "skipped",
    details?: Record<string, any>,
    callerIdToken?: string
  ) => Promise<void>;
}

export interface EmailDomainExceptionsConfig {
  allowedDomains: string[];
  extraBlockedDomains: string[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface SecurityComplianceStore {
  getEmailDomainExceptions: () => Promise<EmailDomainExceptionsConfig>;
  saveEmailDomainExceptions: (
    config: EmailDomainExceptionsConfig,
    callerIdToken?: string
  ) => Promise<void>;
  findPhoneOwners: (
    registryKey: string,
    variants: string[],
    callerIdToken?: string
  ) => Promise<{ checked: boolean; ownerIds: string[] }>;
  claimPhoneRegistry: (
    registryKey: string,
    ownerUid: string,
    canonicalPhone: string,
    callerIdToken?: string
  ) => Promise<"claimed" | "conflict" | "unavailable">;
  releasePhoneRegistryIfOwner: (
    registryKey: string,
    ownerUid: string,
    callerIdToken?: string
  ) => Promise<void>;
  adminSetPhoneRegistryOwner?: (
    registryKey: string,
    ownerUid: string,
    canonicalPhone: string,
    callerIdToken?: string
  ) => Promise<void>;
  listAllUsersForAdmin: (
    callerIdToken?: string
  ) => Promise<Array<{ id: string; data: Record<string, any> }>>;
  getPhoneResolutionNotes: (
    callerIdToken?: string
  ) => Promise<Record<string, { note?: string; resolvedAt?: string; resolvedBy?: string; primaryUid?: string }>>;
  savePhoneResolutionNotes: (
    notes: Record<string, { note?: string; resolvedAt?: string; resolvedBy?: string; primaryUid?: string }>,
    callerIdToken?: string
  ) => Promise<void>;
  updateUserPhoneAdmin: (
    uid: string,
    phone: string,
    callerIdToken?: string
  ) => Promise<void>;
}

export interface AppDeps {
  now?: () => number;
  authStore?: AuthChallengeStore;
  emailSender?: EmailSender;
  firebaseResetAdapter?: FirebaseResetAdapter;
  verifyIdToken?: (idToken: string) => Promise<VerifiedFirebaseToken>;
  mediaStore?: MediaAuthorizationStore;
  notificationStore?: WorkflowNotificationStore;
  securityStore?: SecurityComplianceStore;
  checkEmailDomainMx?: (domain: string) => Promise<boolean>;
  r2ObjectFetcher?: (keyOrUrl: string) => Promise<{ buffer: Buffer; contentType: string } | null>;
  storageUploader?: (params: {
    folder: string;
    fileName: string;
    mimetype: string;
    buffer: Buffer;
  }) => Promise<{ publicUrl: string; key: string }>;
  aiChatCompleter?: (params: {
    messages: SanitizedChatMessage[];
    roleContext: SafeChatRole;
    systemInstruction: string;
  }) => Promise<{ reply: string }>;
  aiAvailable?: () => boolean;
}

function maskEmailForLog(email: string): string {
  const parts = String(email || "").split("@");
  if (parts.length !== 2) return "***";
  const local = parts[0];
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${parts[1]}`;
}

function parseRequestCookies(req: express.Request): Record<string, string> {
  const header = req.headers?.cookie;
  const out: Record<string, string> = {};
  if (!header || typeof header !== "string") return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function setOtpChallengeCookies(
  res: express.Response,
  req: express.Request,
  opts: { challengeToken?: string; stateToken?: string; clear?: boolean }
) {
  const protoHeader = String(req.headers?.["x-forwarded-proto"] || "").toLowerCase();
  const isHttps = req.secure || protoHeader.includes("https");
  const baseAttrs = [
    "Path=/api/auth",
    "HttpOnly",
    "SameSite=Lax",
    ...(isHttps ? ["Secure"] : []),
  ];
  const cookies: string[] = [];
  if (opts.clear) {
    cookies.push(`edutrack_otp_token=; Max-Age=0; ${baseAttrs.join("; ")}`);
    cookies.push(`edutrack_otp_state=; Max-Age=0; ${baseAttrs.join("; ")}`);
  } else {
    if (opts.challengeToken) {
      cookies.push(
        `edutrack_otp_token=${encodeURIComponent(opts.challengeToken)}; Max-Age=360; ${baseAttrs.join("; ")}`
      );
    }
    if (opts.stateToken) {
      cookies.push(
        `edutrack_otp_state=${encodeURIComponent(opts.stateToken)}; Max-Age=360; ${baseAttrs.join("; ")}`
      );
    }
  }
  if (cookies.length > 0) {
    res.setHeader("Set-Cookie", cookies);
  }
}

function isSensitiveStorageKeyOrUrl(candidate: string): boolean {
  const normalized = String(candidate || "").trim().toLowerCase();
  return (
    normalized.startsWith("nid/") ||
    normalized.startsWith("documents/") ||
    normalized.startsWith("homework/") ||
    normalized.includes("/nid/") ||
    normalized.includes("/documents/") ||
    normalized.includes("/homework/")
  );
}

const SUPER_ADMIN_EMAILS = new Set([
  "edutrackbangladesh@gmail.com",
  "m13hmahadi.personal@gmail.com",
]);

function extractR2KeyFromUrl(urlOrKey: string): string | null {
  const raw = String(urlOrKey || "").trim();
  if (!raw || raw.startsWith("data:") || raw.startsWith("blob:")) return null;
  if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
    return raw.split("?")[0].split("#")[0].replace(/^\/+/, "");
  }
  try {
    const parsed = new URL(raw);
    const cleanPath = decodeURIComponent(parsed.pathname || "");
    const rawPubBase = process.env.R2_PUBLIC_URL?.trim().replace(/\/$/, "");
    const pubBase = rawPubBase
      ? rawPubBase.startsWith("http://") || rawPubBase.startsWith("https://")
        ? rawPubBase
        : `https://${rawPubBase}`
      : "";
    if (pubBase && raw.startsWith(pubBase + "/")) {
      return decodeURIComponent(raw.slice(pubBase.length + 1).split("?")[0].split("#")[0]).replace(/^\/+/, "");
    }
    const bucket = process.env.R2_BUCKET_NAME?.trim();
    if (bucket && cleanPath.startsWith(`/${bucket}/`)) {
      return cleanPath.slice(bucket.length + 2).replace(/^\/+/, "");
    }
    if (parsed.hostname.endsWith(".r2.dev") || parsed.hostname.endsWith(".r2.cloudflarestorage.com")) {
      return cleanPath.replace(/^\/+/, "");
    }
    const folderMatch = cleanPath.match(/\/((?:nid|documents|profiles|homework)\/[^?#]+)$/i);
    if (folderMatch && folderMatch[1]) {
      return folderMatch[1].replace(/^\/+/, "");
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeExternalMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      !host ||
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "::" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      host.startsWith("0.") ||
      /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^fe80:/i.test(host) ||
      /^fc[0-9a-f]{2}:/i.test(host) ||
      /^fd[0-9a-f]{2}:/i.test(host) ||
      /^::ffff:/i.test(host) ||
      host === "metadata.google.internal" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".localhost")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const DEFAULT_PUBLIC_APP_ORIGIN = "https://edutrackbd.vercel.app";

function isTrustedAppOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const isHttps = parsed.protocol === "https:";
    if (isHttps) {
      if (host === "edutrackbd.vercel.app" || host === "www.edutrackbd.vercel.app") return true;
      if (/^edutrack[a-z0-9-]*\.vercel\.app$/i.test(host)) return true;
      if (host.endsWith(".run.app")) return true;
    }
    const configuredAppUrl = process.env.APP_URL?.trim();
    if (configuredAppUrl) {
      try {
        const configuredOrigin = new URL(configuredAppUrl).origin.toLowerCase();
        if (parsed.origin.toLowerCase() === configuredOrigin) return true;
      } catch {}
    }
    if (
      process.env.NODE_ENV !== "production" &&
      parsed.protocol === "http:" &&
      (host === "localhost" || host === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function sanitizeTrustedAppOrigin(rawUrl?: unknown): string {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return DEFAULT_PUBLIC_APP_ORIGIN;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (isTrustedAppOrigin(parsed.origin)) {
      return parsed.origin.replace(/\/+$/, "");
    }
  } catch {}
  return DEFAULT_PUBLIC_APP_ORIGIN;
}

function sanitizeSafeActionUrl(rawUrl: unknown, fallbackOrigin: string): string | undefined {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && parsed.protocol === "http:")) {
      return undefined;
    }
    if (!isTrustedAppOrigin(parsed.origin)) {
      return undefined;
    }
    return `${fallbackOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return undefined;
  }
}

const SAFE_MEDIA_MIME_SET = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
]);

function detectMediaContentType(buffer: Buffer, hintedType?: string, keyOrUrl?: string): string {
  if (buffer && buffer.length >= 4) {
    const headLatin = buffer.subarray(0, Math.min(1024, buffer.length)).toString("latin1");
    if (headLatin.includes("%PDF-")) {
      return "application/pdf";
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return "image/jpeg";
    }
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return "image/png";
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      return "image/webp";
    }
    if (buffer.subarray(0, 4).toString("ascii") === "GIF8") {
      return "image/gif";
    }
    // Never trust attacker-controlled MIME hints or file extensions when actual magic bytes do not match
    return "application/octet-stream";
  }

  const cleanHint = String(hintedType || "").split(";")[0].trim().toLowerCase();
  if (SAFE_MEDIA_MIME_SET.has(cleanHint)) {
    return cleanHint;
  }

  const lowerPath = String(keyOrUrl || "").split("?")[0].split("#")[0].toLowerCase();
  if (lowerPath.endsWith(".pdf")) return "application/pdf";
  if (lowerPath.endsWith(".png")) return "image/png";
  if (lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")) return "image/jpeg";
  if (lowerPath.endsWith(".gif")) return "image/gif";
  if (lowerPath.endsWith(".webp")) return "image/webp";

  return "application/octet-stream";
}

function isR2Configured(): boolean {
  return Boolean(
    process.env.R2_BUCKET_NAME?.trim() &&
      process.env.R2_ACCESS_KEY_ID?.trim() &&
      process.env.R2_SECRET_ACCESS_KEY?.trim() &&
      process.env.R2_ENDPOINT?.trim()
  );
}

// Lazy S3 client initialization
let s3Client: S3Client | null = null;
function getS3Client() {
  if (!s3Client) {
    const { R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT } = process.env;
    const missing = [];
    if (!R2_ACCESS_KEY_ID) missing.push("R2_ACCESS_KEY_ID");
    if (!R2_SECRET_ACCESS_KEY) missing.push("R2_SECRET_ACCESS_KEY");
    if (!R2_ENDPOINT) missing.push("R2_ENDPOINT");

    if (missing.length > 0) {
      throw new Error(`Missing Cloudflare R2 configuration: ${missing.join(", ")}`);
    }
    s3Client = new S3Client({
      region: "auto",
      endpoint: R2_ENDPOINT,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    });
  }
  return s3Client;
}

export const OTP_CONFIG = {
  length: 6,
  expiresInSeconds: 300,
  resendCooldownSeconds: 55,
  frontendResendTimerSeconds: 55,
  maxAttempts: 5,
} as const;

const FIREBASE_WEB_API_KEY = getFirebasePublicConfig().apiKey;

const defaultMediaStore: MediaAuthorizationStore = {
  getUserRoleAndStatus: async (uid: string, callerIdToken?: string) => {
    const docSnap = await firestoreGetDocWithToken("users", uid, callerIdToken);
    if (!docSnap?.data) return null;
    return {
      role: String(docSnap.data.role || ""),
      isBlocked: Boolean(docSnap.data.isBlocked),
    };
  },
  getTutorPhotoSource: async (tutorId: string, callerIdToken?: string) => {
    const privateDoc = await firestoreGetSubdoc("users", tutorId, "private", "media", callerIdToken).catch(() => null);
    if (privateDoc?.data) {
      const privKey = typeof privateDoc.data.profilePhotoKey === "string" ? privateDoc.data.profilePhotoKey.trim() : "";
      const privUrl = typeof privateDoc.data.profileImage === "string" ? privateDoc.data.profileImage.trim() : "";
      if (privKey || privUrl) {
        return { key: privKey || undefined, url: privUrl || undefined };
      }
    }
    const publicDoc = await firestoreGetDocWithToken("users", tutorId, callerIdToken);
    if (publicDoc?.data) {
      const legacyKey = typeof publicDoc.data.profilePhotoKey === "string" ? publicDoc.data.profilePhotoKey.trim() : "";
      const legacyUrl = typeof publicDoc.data.profileImage === "string" ? publicDoc.data.profileImage.trim() : "";
      if (legacyKey || legacyUrl) {
        return { key: legacyKey || undefined, url: legacyUrl || undefined };
      }
    }
    return null;
  },
  getVerificationDocSource: async (
    tutorId: string,
    docKind: VerificationDocKind,
    index: number,
    callerIdToken?: string
  ) => {
    const pickFromData = (data: Record<string, any> | undefined | null) => {
      if (!data) return null;
      if (docKind === "nid-front") {
        const val = typeof data.nidFrontImg === "string" ? data.nidFrontImg.trim() : "";
        return val ? { url: val } : null;
      }
      if (docKind === "nid-back") {
        const val = typeof data.nidBackImg === "string" ? data.nidBackImg.trim() : "";
        return val ? { url: val } : null;
      }
      if (docKind === "academic") {
        const docs = Array.isArray(data.documents) ? data.documents : [];
        const val = typeof docs[index] === "string" ? docs[index].trim() : "";
        return val ? { url: val } : null;
      }
      return null;
    };

    const privateDoc = await firestoreGetSubdoc("users", tutorId, "private", "media", callerIdToken).catch(() => null);
    const fromPrivate = pickFromData(privateDoc?.data);
    if (fromPrivate) return fromPrivate;

    const publicDoc = await firestoreGetDocWithToken("users", tutorId, callerIdToken).catch(() => null);
    return pickFromData(publicDoc?.data);
  },
  hasConfirmedSession: async (studentId: string, tutorId: string, callerIdToken?: string) => {
    return firestoreHasConfirmedSession(studentId, tutorId, callerIdToken);
  },
};

const RESERVED_TEST_EMAIL_SUFFIXES = [".test", ".example", ".invalid", ".localhost", "edutrack.bd"];

async function defaultCheckEmailDomainMx(domain: string): Promise<boolean> {
  const clean = normalizeEmailDomain(domain);
  if (!clean) return false;
  if (isTrustedInstitutionalOrMajorDomain(clean)) return true;
  if (RESERVED_TEST_EMAIL_SUFFIXES.some((s) => clean === s || clean.endsWith(s))) {
    return true;
  }

  const withTimeout = async <T>(promise: Promise<T>, timeoutMs = 1800): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(new Error("DNS timeout"), { code: "ETIMEOUT" })), timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  try {
    const mxRecords = await withTimeout(dns.promises.resolveMx(clean));
    if (Array.isArray(mxRecords) && mxRecords.length > 0) {
      // Null-MX check per RFC 7505 (single empty "." MX exchange explicitly rejects mail)
      if (mxRecords.length === 1 && (!mxRecords[0].exchange || mxRecords[0].exchange === ".")) {
        return false;
      }
      return true;
    }
    return false;
  } catch (err: any) {
    const code = String(err?.code || "").toUpperCase();
    if (code === "ENODATA") {
      // Domain may have implicit MX via A/AAAA record
      try {
        const aRecords = await withTimeout(dns.promises.resolve4(clean), 1200);
        return Array.isArray(aRecords) && aRecords.length > 0;
      } catch (aErr: any) {
        const aCode = String(aErr?.code || "").toUpperCase();
        if (aCode === "ENOTFOUND" || aCode === "NXDOMAIN" || aCode === "ENODATA") {
          return false;
        }
        return true;
      }
    }
    if (code === "ENOTFOUND" || code === "NXDOMAIN") {
      return false;
    }
    // Fail-open on transient network/timeout issues so legitimate institutional/corporate domains are never falsely blocked
    return true;
  }
}

function createDefaultSecurityStore(): SecurityComplianceStore {
  let cachedExceptions: { value: EmailDomainExceptionsConfig; expiresAtMs: number } | null = null;

  return {
    getEmailDomainExceptions: async () => {
      const nowMs = Date.now();
      if (cachedExceptions && cachedExceptions.expiresAtMs > nowMs) {
        return cachedExceptions.value;
      }
      const docData = await firestoreGetPublicSystemDoc("email_domain_exceptions");
      const value: EmailDomainExceptionsConfig = {
        allowedDomains: Array.isArray(docData?.allowedDomains)
          ? docData!.allowedDomains.map((d: unknown) => normalizeEmailDomain(String(d || ""))).filter(Boolean)
          : [],
        extraBlockedDomains: Array.isArray(docData?.extraBlockedDomains)
          ? docData!.extraBlockedDomains.map((d: unknown) => normalizeEmailDomain(String(d || ""))).filter(Boolean)
          : [],
        updatedAt: typeof docData?.updatedAt === "string" ? docData.updatedAt : undefined,
        updatedBy: typeof docData?.updatedBy === "string" ? docData.updatedBy : undefined,
      };
      cachedExceptions = { value, expiresAtMs: nowMs + 30_000 };
      return value;
    },
    saveEmailDomainExceptions: async (config, callerIdToken) => {
      const payload = {
        allowedDomains: Array.from(new Set(config.allowedDomains.map(normalizeEmailDomain).filter(Boolean))).sort(),
        extraBlockedDomains: Array.from(new Set(config.extraBlockedDomains.map(normalizeEmailDomain).filter(Boolean))).sort(),
        updatedAt: config.updatedAt || new Date().toISOString(),
        updatedBy: config.updatedBy || "admin",
      };
      if (isFirebaseAdminConfigured()) {
        await firestoreSetDoc("system", "email_domain_exceptions", payload);
      } else {
        const ok = await firestorePatchDocWithToken("system", "email_domain_exceptions", payload, callerIdToken);
        if (!ok) {
          throw new Error("Failed to save email domain exceptions.");
        }
      }
      cachedExceptions = { value: payload, expiresAtMs: Date.now() + 30_000 };
    },
    findPhoneOwners: async (registryKey, variants, callerIdToken) => {
      const ownerIds = new Set<string>();
      let checked = false;

      if (isFirebaseAdminConfigured()) {
        const regSnap = await firestoreGetDoc("phone_registry", registryKey).catch(() => null);
        checked = true;
        if (regSnap?.data?.uid) {
          ownerIds.add(String(regSnap.data.uid));
        }
      } else if (callerIdToken) {
        const selfReg = await firestoreGetDocWithToken("phone_registry", registryKey, callerIdToken).catch(() => null);
        if (selfReg?.data?.uid) {
          checked = true;
          ownerIds.add(String(selfReg.data.uid));
        }
      }

      const userQuery = await firestoreQueryUsersByPhoneVariants(variants, callerIdToken);
      if (userQuery.checked) {
        checked = true;
        for (const rec of userQuery.records) {
          const recNorm = normalizeBdPhoneDetails(String(rec.data?.phone || ""));
          if (recNorm.valid && recNorm.registryKey === registryKey) {
            ownerIds.add(rec.id);
          }
        }
      }

      return { checked, ownerIds: Array.from(ownerIds) };
    },
    claimPhoneRegistry: async (registryKey, ownerUid, canonicalPhone, callerIdToken) => {
      const nowIso = new Date().toISOString();
      const docPayload = {
        phone: canonicalPhone,
        e164: `+${registryKey}`,
        uid: ownerUid,
        updatedAt: nowIso,
      };
      const createRes = await firestoreCreateDocIfAbsentWithToken(
        "phone_registry",
        registryKey,
        docPayload,
        callerIdToken
      );
      if (createRes.created) {
        return "claimed";
      }
      if (createRes.alreadyExists) {
        if (isFirebaseAdminConfigured()) {
          const existing = await firestoreGetDoc("phone_registry", registryKey).catch(() => null);
          if (existing?.data?.uid === ownerUid) {
            return "claimed";
          }
          return "conflict";
        }
        if (callerIdToken) {
          const existing = await firestoreGetDocWithToken("phone_registry", registryKey, callerIdToken).catch(() => null);
          if (existing?.data?.uid === ownerUid) {
            return "claimed";
          }
        }
        return "conflict";
      }
      return "unavailable";
    },
    releasePhoneRegistryIfOwner: async (registryKey, ownerUid, callerIdToken) => {
      if (!registryKey) return;
      if (isFirebaseAdminConfigured()) {
        const existing = await firestoreGetDoc("phone_registry", registryKey).catch(() => null);
        if (existing?.data?.uid === ownerUid) {
          await firestoreDeleteDocWithToken("phone_registry", registryKey);
        }
        return;
      }
      if (callerIdToken) {
        const existing = await firestoreGetDocWithToken("phone_registry", registryKey, callerIdToken).catch(() => null);
        if (existing?.data?.uid === ownerUid) {
          await firestoreDeleteDocWithToken("phone_registry", registryKey, callerIdToken);
        }
      }
    },
    adminSetPhoneRegistryOwner: async (registryKey, ownerUid, canonicalPhone, callerIdToken) => {
      const payload = {
        phone: canonicalPhone,
        e164: `+${registryKey}`,
        uid: ownerUid,
        updatedAt: new Date().toISOString(),
      };
      if (isFirebaseAdminConfigured()) {
        await firestoreSetDoc("phone_registry", registryKey, payload);
      } else {
        await firestorePatchDocWithToken("phone_registry", registryKey, payload, callerIdToken);
      }
    },
    listAllUsersForAdmin: async (callerIdToken) => {
      return firestoreListCollectionWithToken("users", callerIdToken, 3000);
    },
    getPhoneResolutionNotes: async (callerIdToken) => {
      const snap = isFirebaseAdminConfigured()
        ? await firestoreGetDoc("system", "phone_resolutions").catch(() => null)
        : await firestoreGetDocWithToken("system", "phone_resolutions", callerIdToken).catch(() => null);
      const notes = snap?.data?.notes;
      return notes && typeof notes === "object" ? notes : {};
    },
    savePhoneResolutionNotes: async (notes, callerIdToken) => {
      const payload = {
        notes,
        updatedAt: new Date().toISOString(),
      };
      if (isFirebaseAdminConfigured()) {
        await firestoreSetDoc("system", "phone_resolutions", payload);
      } else {
        await firestorePatchDocWithToken("system", "phone_resolutions", payload, callerIdToken);
      }
    },
    updateUserPhoneAdmin: async (uid, phone, callerIdToken) => {
      if (isFirebaseAdminConfigured()) {
        const current = await firestoreGetDoc("users", uid).catch(() => null);
        if (!current?.data) {
          throw new Error("Target user record not found.");
        }
        const patch: Record<string, any> = {
          phone,
          ...(current.data.whatsappNumber === current.data.phone ? { whatsappNumber: phone } : {}),
        };
        const committed = await firestoreCommitAtomicWrites([
          {
            type: "patch",
            path: ["users", uid],
            data: patch,
            precondition: current.updateTime ? { updateTime: current.updateTime } : { exists: true },
          },
        ]);
        if (!committed.committed) {
          throw new Error("Failed to update user phone number atomically.");
        }
      } else {
        const ok = await firestorePatchDocWithToken("users", uid, { phone }, callerIdToken);
        if (!ok) {
          throw new Error("Failed to update user phone number.");
        }
      }
    },
  };
}

export function createApp(deps?: AppDeps) {
  const app = express();
  const getNow = deps?.now || (() => Date.now());
  const emailSender = deps?.emailSender || sendBrevoEmail;
  const verifyIdTokenFn = deps?.verifyIdToken || verifyFirebaseIdToken;
  const mediaStore = deps?.mediaStore || defaultMediaStore;
  const securityStore = deps?.securityStore || createDefaultSecurityStore();
  const checkDomainMxFn = deps?.checkEmailDomainMx || defaultCheckEmailDomainMx;
  const chatRateLimiter = new ChatRateLimiter({
    windowMs: 60_000,
    maxRequestsPerWindow: 20,
    burstWindowMs: 10_000,
    maxBurstRequests: 6,
  });
  const firebaseResetAdapter: FirebaseResetAdapter = deps?.firebaseResetAdapter || {
    isConfigured: isFirebaseAdminConfigured,
    lookupUserByEmail: lookupFirebaseUserByEmail,
    updatePassword: updateFirebaseUserPassword,
    setEmailVerified: updateFirebaseUserEmailVerified,
  };

  interface EmailPolicyCheckResult {
    valid: boolean;
    normalizedEmail: string;
    domain: string;
    code?: "EMAIL_REQUIRED" | "EMAIL_INVALID" | "DISPOSABLE_EMAIL_BLOCKED";
    error?: string;
    isDisposable?: boolean;
    errorEn?: string;
    errorBn?: string;
  }

  async function validateEmailWithPolicies(rawEmail: string): Promise<EmailPolicyCheckResult> {
    const exceptions = await securityStore.getEmailDomainExceptions().catch(() => ({
      allowedDomains: [] as string[],
      extraBlockedDomains: [] as string[],
    }));
    const baseCheck = validateEmailAddress(rawEmail, {
      allowedDomains: exceptions.allowedDomains,
      extraBlockedDomains: exceptions.extraBlockedDomains,
    });
    if (!baseCheck.valid) {
      return {
        valid: false,
        normalizedEmail: baseCheck.normalizedEmail,
        domain: baseCheck.domain,
        code: baseCheck.code || "EMAIL_INVALID",
        error: baseCheck.error || DISPOSABLE_EMAIL_ERROR_BILINGUAL,
        isDisposable: baseCheck.isDisposable,
        errorEn: baseCheck.isDisposable ? DISPOSABLE_EMAIL_ERROR_EN : baseCheck.error,
        errorBn: baseCheck.isDisposable ? DISPOSABLE_EMAIL_ERROR_BN : undefined,
      };
    }

    const isExplicitlyAllowlisted = exceptions.allowedDomains.some(
      (d) => baseCheck.domain === d || baseCheck.domain.endsWith(`.${d}`)
    );
    if (!isExplicitlyAllowlisted) {
      const hasMx = await checkDomainMxFn(baseCheck.domain).catch(() => true);
      if (!hasMx) {
        return {
          valid: false,
          normalizedEmail: baseCheck.normalizedEmail,
          domain: baseCheck.domain,
          code: "DISPOSABLE_EMAIL_BLOCKED",
          isDisposable: true,
          error:
            "This email domain cannot receive verification emails (no valid mail server found). Please use a valid personal or institutional email. (এই ইমেইল ডোমেইনটি গ্রহণযোগ্য নয়। অনুগ্রহ করে একটি বৈধ ব্যক্তিগত বা প্রাতিষ্ঠানিক ইমেইল ব্যবহার করুন।)",
          errorEn:
            "This email domain cannot receive verification emails (no valid mail server found). Please use a valid personal or institutional email.",
          errorBn:
            "এই ইমেইল ডোমেইনটি গ্রহণযোগ্য নয়। অনুগ্রহ করে একটি বৈধ ব্যক্তিগত বা প্রাতিষ্ঠানিক ইমেইল ব্যবহার করুন।",
        };
      }
    }

    return {
      valid: true,
      normalizedEmail: baseCheck.normalizedEmail,
      domain: baseCheck.domain,
    };
  }

  function isEmailVerifiedOrSuperAdmin(authCtx: { email?: string; emailVerified: boolean }): boolean {
    return Boolean(authCtx.emailVerified);
  }

  async function requireAuthenticatedUser(req: express.Request): Promise<{
    uid: string;
    email?: string;
    emailVerified: boolean;
    token: string;
  } | null> {
    const authHeader = String(req.headers.authorization || "").trim();
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return null;
    }
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    try {
      const verified = await verifyIdTokenFn(token);
      return {
        uid: verified.uid,
        email: verified.email,
        emailVerified: verified.emailVerified === undefined ? true : Boolean(verified.emailVerified),
        token,
      };
    } catch {
      return null;
    }
  }

  async function requireAdminUser(req: express.Request): Promise<{
    uid: string;
    email?: string;
    emailVerified: boolean;
    token: string;
  } | null> {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx || !authCtx.emailVerified) return null;
    const requester = await mediaStore.getUserRoleAndStatus(authCtx.uid, authCtx.token).catch(() => null);
    if (requester?.isBlocked) return null;
    const callerEmail = String(authCtx.email || "").trim().toLowerCase();
    if (SUPER_ADMIN_EMAILS.has(callerEmail)) {
      return authCtx;
    }
    if (requester?.role === "admin") {
      return authCtx;
    }
    return null;
  }

  // Enable Gzip/Brotli compression middleware for all responses
  app.use(compression({ threshold: 0 }));

  // Strict origin allowlist CORS (prevents untrusted third-party sites from invoking authenticated APIs)
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (isTrustedAppOrigin(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
    })
  );
  app.use(express.json({ limit: "1mb" }));

const ALLOWED_STORAGE_FOLDERS = ["profiles", "documents", "nid", "homework"];
const ALLOWED_STORAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const uploadRateBuckets = new Map<string, number[]>();

function isUploadRateLimited(uid: string, nowMs: number): boolean {
  const windowMs = 10 * 60 * 1000;
  const maxUploadsPerWindow = 30;
  const prev = uploadRateBuckets.get(uid) || [];
  const recent = prev.filter((ts) => nowMs - ts < windowMs);
  if (recent.length >= maxUploadsPerWindow) {
    uploadRateBuckets.set(uid, recent);
    return true;
  }
  recent.push(nowMs);
  uploadRateBuckets.set(uid, recent);
  return false;
}

// Security headers, requestId correlation, and Cache-Control policy middleware
app.use((req, res, next) => {
  const incomingReqId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].trim() : "";
  const requestId = incomingReqId && /^[a-zA-Z0-9_-]{6,64}$/.test(incomingReqId) ? incomingReqId : generateRequestId();
  (req as any).requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  const isPublicSitemap =
    req.method === "GET" &&
    (req.path === "/sitemap.xml" || req.path === "/api/sitemap" || req.path === "/api/sitemap.xml");
  const isPublicTutorRead =
    req.method === "GET" &&
    (req.path === "/api/public/tutors" || req.path.startsWith("/api/public/tutors/"));

  if (isPublicSitemap) {
    res.setHeader("Cache-Control", "public, max-age=300, must-revalidate");
  } else if (isPublicTutorRead) {
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=120");
  } else if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
  }
  next();
});

// Multer memory storage setup
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB file limit
  }
});

// Log configuration status (safely)
console.log("Storage Configuration Check:");
console.log("- R2_ENDPOINT:", process.env.R2_ENDPOINT ? "Set" : "MISSING");
console.log("- R2_BUCKET_NAME:", process.env.R2_BUCKET_NAME ? "Set" : "MISSING");

app.get("/api/health", (req, res) => {
  const requestId = String((req as any).requestId || generateRequestId());
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.json(getSafeHealthStatus(requestId));
});

app.get("/sitemap.xml", generateSitemap);
app.get("/api/sitemap.xml", generateSitemap);
app.get("/api/sitemap", generateSitemap);

// Short-lived in-memory cache for the public verified tutors directory
let publicTutorsCache: { tutors: Record<string, any>[]; expiresAt: number } | null = null;
const PUBLIC_TUTORS_CACHE_TTL_MS = 30_000;

function rankPublicTutors(a: Record<string, any>, b: Record<string, any>): number {
  const score = (t: Record<string, any>) =>
    (t.isVerified ? 10 : 0) +
    (t.bio ? 2 : 0) +
    (Array.isArray(t.subjects) && t.subjects.length > 0 ? 2 : 0) +
    (t.university ? 1 : 0) +
    (t.district ? 1 : 0) +
    (Number(t.rating) || 0);
  return score(b) - score(a);
}

/**
 * Public Verified Tutors Directory Endpoint
 * - Allows unauthenticated guests to browse verified tutors without touching Firestore rules directly
 * - Projects ONLY explicitly allowlisted public fields (never phone, email, WhatsApp, exact address, NID, photos, or GPS)
 */
app.get("/api/public/tutors", async (req, res) => {
  try {
    const requestedLimit = Number(req.query.limit);
    const limitCount =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(Math.floor(requestedLimit), 180)
        : 150;

    const now = Date.now();
    if (publicTutorsCache && publicTutorsCache.expiresAt > now) {
      return res.status(200).json({
        tutors: publicTutorsCache.tutors.slice(0, limitCount),
      });
    }

    const rows = await firestoreQueryVerifiedPublicTutors(180);
    const publicTutors = rows
      .map((row) => ({ ...row.data, id: row.id }))
      .filter((raw) => isTutorEligibleForHome(raw))
      .map((raw) => pickPublicTutorFields(raw, raw.id))
      .filter((t): t is Record<string, any> => Boolean(t))
      .sort(rankPublicTutors);

    publicTutorsCache = {
      tutors: publicTutors,
      expiresAt: now + PUBLIC_TUTORS_CACHE_TTL_MS,
    };

    return res.status(200).json({
      tutors: publicTutors.slice(0, limitCount),
    });
  } catch (error: any) {
    console.error("[Public Tutors API] Error loading verified tutors:", error?.message || error);
    if (publicTutorsCache && publicTutorsCache.tutors.length > 0) {
      return res.status(200).json({ tutors: publicTutorsCache.tutors });
    }
    return res.status(503).json({
      error: "Unable to load verified tutors right now. Please try again shortly.",
    });
  }
});

/**
 * Public Verified Tutor Profile Endpoint
 * - Returns strictly allowlisted public tutor metadata + anonymized public reviews
 * - Never leaks contact channels, identity documents, private profile photo URLs, or student PII
 */
app.get("/api/public/tutors/:tutorId", async (req, res) => {
  try {
    const tutorId = String(req.params.tutorId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(tutorId)) {
      return res.status(400).json({ error: "Invalid tutor identifier" });
    }

    const docSnap = await firestoreGetPublicTutorById(tutorId);
    if (!docSnap) {
      return res.status(404).json({ error: "not_found" });
    }

    const raw: Record<string, any> = { ...docSnap.data, id: docSnap.id };
    const role = String(raw.role || "").toLowerCase();
    if (role !== "tutor" && role !== "teacher") {
      return res.status(404).json({ error: "not_found" });
    }
    if (raw.isBlocked === true || !isTutorVerified(raw)) {
      return res.status(404).json({ error: "unavailable", pendingApproval: true });
    }

    const publicTutor = pickPublicTutorFields(raw, docSnap.id);
    if (!publicTutor) {
      return res.status(404).json({ error: "not_found" });
    }

    const reviewRows = await firestoreQueryPublicTutorReviews(tutorId, 30).catch(() => []);
    const reviews = reviewRows
      .map((row) => sanitizePublicReview(row.data, row.id))
      .filter((r): r is Record<string, any> => Boolean(r))
      .sort((a, b) =>
        String(b.createdAt || b.endTime || b.scheduledTime || "").localeCompare(
          String(a.createdAt || a.endTime || a.scheduledTime || "")
        )
      );

    return res.status(200).json({ tutor: publicTutor, reviews });
  } catch (error: any) {
    console.error("[Public Tutor Profile API] Error:", error?.message || error);
    return res.status(503).json({
      error: "Unable to load tutor profile right now. Please try again shortly.",
    });
  }
});

let publicTuitionsCache: { tuitions: Record<string, any>[]; expiresAt: number } | null = null;
const PUBLIC_TUITIONS_CACHE_TTL_MS = 30_000;

async function syncPublicTutorProjectionServer(tutorId: string, tutorData?: Record<string, any> | null, callerToken?: string) {
  const source = tutorData || (isFirebaseAdminConfigured()
    ? (await firestoreGetDoc("users", tutorId).catch(() => null))?.data
    : (await firestoreGetDocWithToken("users", tutorId, callerToken).catch(() => null))?.data);
  if (!source) return false;
  const role = String(source.role || "").toLowerCase();
  if ((role === "tutor" || role === "teacher") && source.isVerified === true && source.isBlocked !== true) {
    const pub = pickPublicTutorFields(source, tutorId);
    if (!pub) return false;
    if (isFirebaseAdminConfigured()) {
      await firestoreSetDoc("public_tutors", tutorId, pub);
    } else if (callerToken) {
      await firestoreSetDocWithToken("public_tutors", tutorId, pub, callerToken);
    }
    publicTutorsCache = null;
    return true;
  } else {
    if (isFirebaseAdminConfigured()) {
      await firestoreDeleteDocWithToken("public_tutors", tutorId).catch(() => {});
    } else if (callerToken) {
      await firestoreDeleteDocWithToken("public_tutors", tutorId, callerToken).catch(() => {});
    }
    publicTutorsCache = null;
    return false;
  }
}

async function syncPublicTuitionProjectionServer(
  tuitionId: string,
  tuitionData?: Record<string, any> | null,
  callerToken?: string
) {
  const source = tuitionData || (isFirebaseAdminConfigured()
    ? (await firestoreGetDoc("tuitions", tuitionId).catch(() => null))?.data
    : (await firestoreGetDocWithToken("tuitions", tuitionId, callerToken).catch(() => null))?.data);
  if (!source) return false;
  const pub = pickPublicTuitionFields(source, tuitionId);
  if (!pub) return false;
  if (isFirebaseAdminConfigured()) {
    await firestoreSetDoc("public_tuitions", tuitionId, pub);
  } else if (callerToken) {
    await firestoreSetDocWithToken("public_tuitions", tuitionId, pub, callerToken);
  }
  publicTuitionsCache = null;
  return true;
}

/**
 * Public Tuition Circulars Directory Endpoint
 * - Reads sanitized `public_tuitions` projections (no student IDs, names, phones, emails, addresses, or applicants)
 */
app.get("/api/public/tuitions", async (req, res) => {
  try {
    const requestedLimit = Number(req.query.limit);
    const limitCount =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(Math.floor(requestedLimit), 150)
        : 100;

    const now = Date.now();
    if (publicTuitionsCache && publicTuitionsCache.expiresAt > now) {
      return res.status(200).json({
        tuitions: publicTuitionsCache.tuitions.slice(0, limitCount),
      });
    }

    const rows = await firestoreQueryPublicTuitions(150);
    const tuitions = rows
      .map((row) => pickPublicTuitionFields(row.data, row.id))
      .filter((t): t is Record<string, any> => Boolean(t))
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

    publicTuitionsCache = {
      tuitions,
      expiresAt: now + PUBLIC_TUITIONS_CACHE_TTL_MS,
    };

    return res.status(200).json({ tuitions: tuitions.slice(0, limitCount) });
  } catch (error: any) {
    console.error("[Public Tuitions API] Error:", error?.message || error);
    return res.status(503).json({
      error: "Unable to load tuition circulars right now. Please try again shortly.",
    });
  }
});

app.get("/api/public/tuitions/:tuitionId", async (req, res) => {
  try {
    const tuitionId = String(req.params.tuitionId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(tuitionId)) {
      return res.status(400).json({ error: "Invalid tuition identifier" });
    }
    const docSnap = await firestoreGetPublicTuitionById(tuitionId);
    if (!docSnap?.data) {
      return res.status(404).json({ error: "not_found" });
    }
    const publicTuition = pickPublicTuitionFields(docSnap.data, docSnap.id);
    if (!publicTuition) {
      return res.status(404).json({ error: "not_found" });
    }
    return res.status(200).json({ tuition: publicTuition });
  } catch (error: any) {
    console.error("[Public Tuition Detail API] Error:", error?.message || error);
    return res.status(503).json({ error: "Unable to load tuition circular right now." });
  }
});

/**
 * Approved Tutor Application Submission -> `/tuitions/{tuitionId}/applications/{tutorId}`
 */
app.post("/api/tuitions/:tuitionId/apply", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, code: "UNAUTHORIZED", error: "Authentication required." });
    }
    if (!isEmailVerifiedOrSuperAdmin(authCtx)) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        error: "Please verify your email address before applying to tuitions.",
      });
    }

    const tuitionId = String(req.params.tuitionId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(tuitionId)) {
      return res.status(400).json({ success: false, error: "Invalid tuition identifier." });
    }

    const tutorSnap = isFirebaseAdminConfigured()
      ? await firestoreGetDoc("users", authCtx.uid).catch(() => null)
      : await firestoreGetDocWithToken("users", authCtx.uid, authCtx.token).catch(() => null);
    const tutorData = tutorSnap?.data;
    if (!tutorData || tutorData.role !== "tutor" || tutorData.isVerified !== true || tutorData.isBlocked === true) {
      return res.status(403).json({
        success: false,
        code: "TUTOR_VERIFICATION_REQUIRED",
        error: "Only approved, unblocked tutors can apply to tuition circulars.",
      });
    }

    const tuitionSnap = isFirebaseAdminConfigured()
      ? await firestoreGetDoc("tuitions", tuitionId).catch(() => null)
      : await firestoreGetPublicTuitionById(tuitionId).catch(() => null);
    if (!tuitionSnap?.data) {
      return res.status(404).json({ success: false, error: "Tuition circular not found." });
    }
    if (String(tuitionSnap.data.status || "active").toLowerCase() !== "active") {
      return res.status(400).json({ success: false, error: "This tuition circular is no longer accepting applications." });
    }
    if (tuitionSnap.data.studentId && tuitionSnap.data.studentId === authCtx.uid) {
      return res.status(403).json({ success: false, error: "You cannot apply to your own tuition circular." });
    }

    const { message, proposedRate } = req.body || {};
    const cleanMessage = redactPublicFreeText(typeof message === "string" ? message : "", 600);
    const numericRate = Number(proposedRate);
    const safeRate = Number.isFinite(numericRate) && numericRate >= 0
      ? Math.round(numericRate)
      : Number(tuitionSnap.data.salary || 0);

    const nowIso = new Date(getNow()).toISOString();
    const applicationRecord: Record<string, any> = {
      id: authCtx.uid,
      tuitionId,
      tutorId: authCtx.uid,
      tutorName: String(tutorData.name || "Verified Tutor").trim().slice(0, 128),
      tutorAvatar: "",
      tutorInstitution: String(tutorData.university || tutorData.college || "Verified University").trim().slice(0, 160),
      tutorSubjects: Array.isArray(tutorData.subjects) ? tutorData.subjects.slice(0, 12) : [],
      tutorExperience: String(tutorData.experience || "").trim().slice(0, 120),
      tutorIsVerified: true,
      tutorRating: typeof tutorData.rating === "number" ? tutorData.rating : 5.0,
      message: cleanMessage || "I am interested in tutoring this student.",
      proposedRate: safeRate,
      status: "submitted",
      appliedAt: nowIso,
      createdAt: nowIso,
    };

    const wrote = await firestoreSetSubdocWithToken(
      "tuitions",
      tuitionId,
      "applications",
      authCtx.uid,
      applicationRecord,
      authCtx.token
    );
    if (!wrote) {
      return res.status(500).json({ success: false, error: "Could not submit application right now." });
    }

    if (isFirebaseAdminConfigured()) {
      const allApps = await firestoreListSubcollectionWithToken("tuitions", tuitionId, "applications").catch(() => []);
      const appCount = Math.max(1, allApps.length);
      await firestorePatchDocWithToken("tuitions", tuitionId, { applicationCount: appCount, updatedAt: nowIso }).catch(() => {});
      await syncPublicTuitionProjectionServer(tuitionId, {
        ...tuitionSnap.data,
        applicationCount: appCount,
        updatedAt: nowIso,
      }).catch(() => {});
    }

    return res.status(200).json({ success: true, application: applicationRecord });
  } catch (error: any) {
    console.error("[Tuition Apply API] Error:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to submit tuition application." });
  }
});

app.get("/api/tuitions/my-applications", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    const rows = await firestoreQueryApplicationsForTutor(authCtx.uid, authCtx.token, 150);
    const applications = await Promise.all(
      rows.map(async (row) => {
        const pub = await firestoreGetPublicTuitionById(row.tuitionId).catch(() => null);
        return {
          ...row.data,
          id: row.id,
          tuitionId: row.tuitionId,
          tuition: pub?.data ? pickPublicTuitionFields(pub.data, row.tuitionId) : undefined,
        };
      })
    );
    return res.status(200).json({ success: true, applications });
  } catch (error: any) {
    console.error("[My Applications API] Error:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to load your tuition applications." });
  }
});

app.post("/api/tuitions/:tuitionId/applications/:tutorId/status", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    if (!isEmailVerifiedOrSuperAdmin(authCtx)) {
      return res.status(403).json({ success: false, error: "Please verify your email address first." });
    }

    const tuitionId = String(req.params.tuitionId || "").trim();
    const tutorId = String(req.params.tutorId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(tuitionId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(tutorId)) {
      return res.status(400).json({ success: false, error: "Invalid tuition or tutor identifier." });
    }

    const { status, trialDate, trialTime, trialStatus, trialType, trialMeetingLink, trialNotes, trialConfirmedByTutor } = req.body || {};
    const allowedStatuses = new Set(["submitted", "applied", "shortlisted", "trial_scheduled", "selected", "hired", "rejected", "accepted", "confirmed"]);
    if (!status || !allowedStatuses.has(String(status))) {
      return res.status(400).json({ success: false, error: "Invalid application status transition." });
    }

    const tuitionSnap = isFirebaseAdminConfigured()
      ? await firestoreGetDoc("tuitions", tuitionId).catch(() => null)
      : await firestoreGetDocWithToken("tuitions", tuitionId, authCtx.token).catch(() => null);
    if (!tuitionSnap?.data) {
      return res.status(404).json({ success: false, error: "Tuition circular not found." });
    }

    const callerSnap = isFirebaseAdminConfigured()
      ? await firestoreGetDoc("users", authCtx.uid).catch(() => null)
      : await firestoreGetDocWithToken("users", authCtx.uid, authCtx.token).catch(() => null);
    const callerEmail = String(authCtx.email || "").trim().toLowerCase();
    const isAdminUser = callerSnap?.data?.role === "admin" || SUPER_ADMIN_EMAILS.has(callerEmail);
    const ownerStudentId = String(tuitionSnap.data.studentId || tuitionSnap.data.userId || "");
    const isOwner = ownerStudentId === authCtx.uid;
    const isApplicantTutor = authCtx.uid === tutorId;

    if (!isAdminUser && !isOwner && !(isApplicantTutor && (status === "trial_scheduled" || status === "rejected"))) {
      return res.status(403).json({ success: false, error: "You are not authorized to update this application." });
    }

    const existingAppSnap = await firestoreGetSubdoc("tuitions", tuitionId, "applications", tutorId, authCtx.token).catch(() => null);
    const nowIso = new Date(getNow()).toISOString();
    const mergedApp: Record<string, any> = {
      ...(existingAppSnap?.data || {}),
      id: tutorId,
      tuitionId,
      tutorId,
      status: String(status),
      updatedAt: nowIso,
      ...(typeof trialDate === "string" ? { trialDate: trialDate.trim().slice(0, 64) } : {}),
      ...(typeof trialTime === "string" ? { trialTime: trialTime.trim().slice(0, 64) } : {}),
      ...(typeof trialStatus === "string" ? { trialStatus: trialStatus.trim().slice(0, 48) } : {}),
      ...(typeof trialType === "string" ? { trialType: trialType.trim().slice(0, 32) } : {}),
      ...(typeof trialMeetingLink === "string" ? { trialMeetingLink: trialMeetingLink.trim().slice(0, 240) } : {}),
      ...(typeof trialNotes === "string" ? { trialNotes: redactPublicFreeText(trialNotes, 400) } : {}),
      ...(typeof trialConfirmedByTutor === "boolean" ? { trialConfirmedByTutor } : {}),
    };

    const ok = await firestoreSetSubdocWithToken("tuitions", tuitionId, "applications", tutorId, mergedApp, authCtx.token);
    if (!ok) {
      return res.status(500).json({ success: false, error: "Failed to update application state." });
    }

    if (status === "selected" || status === "hired") {
      const tuitionPatch: Record<string, any> = {
        status: status === "selected" ? "assigned" : "closed",
        selectedTutorId: tutorId,
        ...(mergedApp.tutorName ? { selectedTutorName: mergedApp.tutorName } : {}),
        updatedAt: nowIso,
      };
      if (isFirebaseAdminConfigured()) {
        await firestorePatchDocWithToken("tuitions", tuitionId, tuitionPatch).catch(() => {});
      } else {
        await firestorePatchDocWithToken("tuitions", tuitionId, tuitionPatch, authCtx.token).catch(() => {});
      }
      await syncPublicTuitionProjectionServer(tuitionId, { ...tuitionSnap.data, ...tuitionPatch }, authCtx.token).catch(() => {});
    }

    return res.status(200).json({ success: true, application: mergedApp });
  } catch (error: any) {
    console.error("[Update Application Status API] Error:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to update application status." });
  }
});

app.post("/api/public-projections/sync", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }

    const adminCtx = await requireAdminUser(req);
    const { tutorId, tuitionId } = req.body || {};

    let syncedTutor = false;
    let syncedTuition = false;

    const targetTutorId = typeof tutorId === "string" && tutorId.trim() ? tutorId.trim() : authCtx.uid;
    if (targetTutorId && (targetTutorId === authCtx.uid || Boolean(adminCtx))) {
      syncedTutor = await syncPublicTutorProjectionServer(targetTutorId, null, authCtx.token).catch(() => false);
    }

    if (typeof tuitionId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(tuitionId.trim())) {
      const cleanTuitionId = tuitionId.trim();
      const tSnap = isFirebaseAdminConfigured()
        ? await firestoreGetDoc("tuitions", cleanTuitionId).catch(() => null)
        : await firestoreGetDocWithToken("tuitions", cleanTuitionId, authCtx.token).catch(() => null);
      if (tSnap?.data && (adminCtx || tSnap.data.studentId === authCtx.uid)) {
        syncedTuition = await syncPublicTuitionProjectionServer(cleanTuitionId, tSnap.data, authCtx.token).catch(() => false);
      }
    }

    return res.status(200).json({ success: true, syncedTutor, syncedTuition });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || "Failed to sync public projections." });
  }
});

app.post("/api/admin/audit-public-projections", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, error: "Admin access required." });
    }

    const [users, sessions, tuitions, legacyReviews] = await Promise.all([
      firestoreListCollectionWithToken("users", adminCtx.token, 3000),
      firestoreListCollectionWithToken("sessions", adminCtx.token, 3000),
      firestoreListCollectionWithToken("tuitions", adminCtx.token, 2000),
      firestoreListCollectionWithToken("reviews", adminCtx.token, 1000).catch(() => []),
    ]);

    let syncedTutors = 0;
    let removedTutors = 0;
    for (const u of users) {
      const isActiveTutor = await syncPublicTutorProjectionServer(u.id, u.data, adminCtx.token);
      if (isActiveTutor) syncedTutors++;
      else if (String(u.data?.role || "").toLowerCase() === "tutor") removedTutors++;
    }

    let syncedReviews = 0;
    for (const s of sessions) {
      if (Number(s.data?.rating) > 0) {
        const cleanRev = sanitizePublicReview(s.data, s.id);
        if (cleanRev) {
          if (isFirebaseAdminConfigured()) {
            await firestoreSetDoc("public_reviews", s.id, cleanRev);
          } else {
            await firestoreSetDocWithToken("public_reviews", s.id, cleanRev, adminCtx.token);
          }
          syncedReviews++;
        }
      }
    }

    let syncedTuitions = 0;
    for (const t of tuitions) {
      if (await syncPublicTuitionProjectionServer(t.id, t.data, adminCtx.token)) {
        syncedTuitions++;
      }
    }

    let sanitizedLegacyReviews = 0;
    for (const r of legacyReviews) {
      const cleanLegacy = sanitizeLegacyReviewRecord(r.data, r.id);
      if (cleanLegacy) {
        if (isFirebaseAdminConfigured()) {
          await firestoreSetDoc("reviews", r.id, cleanLegacy);
        } else {
          await firestoreSetDocWithToken("reviews", r.id, cleanLegacy, adminCtx.token);
        }
        sanitizedLegacyReviews++;
      }
    }

    return res.status(200).json({
      success: true,
      syncedTutors,
      removedTutors,
      syncedReviews,
      syncedTuitions,
      sanitizedLegacyReviews,
    });
  } catch (error: any) {
    console.error("[Admin Audit Projections Error]:", error?.message || error);
    return res.status(500).json({ success: false, error: error?.message || "Failed to audit public projections." });
  }
});

/**
 * Authenticated Private Tutor Photo Proxy
 * - Never exposes raw Cloudflare R2 URLs in public state or HTML
 * - Verifies Firebase ID token and checks role / confirmed session authorization
 */
app.get("/api/media/tutor-photo/:tutorId", async (req, res) => {
  try {
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const tutorId = String(req.params.tutorId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(tutorId)) {
      return res.status(400).json({ error: "Invalid tutor identifier" });
    }

    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ error: "Authentication required to view private media" });
    }

    const requester = await mediaStore.getUserRoleAndStatus(authCtx.uid, authCtx.token);
    if (!requester || requester.isBlocked) {
      return res.status(403).json({ error: "Access denied" });
    }

    let authorized = false;
    if (requester.role === "admin" || authCtx.uid === tutorId) {
      authorized = true;
    } else if (requester.role === "student") {
      authorized = await mediaStore.hasConfirmedSession(authCtx.uid, tutorId, authCtx.token);
    }

    if (!authorized) {
      return res.status(403).json({
        error: "Tutor photo unlocks only after a confirmed tuition booking.",
      });
    }

    const photoSource = await mediaStore.getTutorPhotoSource(tutorId, authCtx.token);
    const sourceTarget = (photoSource?.key || photoSource?.url || "").trim();
    if (!sourceTarget) {
      return res.status(404).json({ error: "Tutor profile photo not found" });
    }

    if (isSensitiveStorageKeyOrUrl(sourceTarget)) {
      return res.status(403).json({ error: "Sensitive verification documents cannot be accessed via photo proxy" });
    }

    if (deps?.r2ObjectFetcher) {
      const mocked = await deps.r2ObjectFetcher(photoSource?.key || sourceTarget);
      if (!mocked) {
        return res.status(404).json({ error: "Photo asset unavailable" });
      }
      res.setHeader("Content-Type", mocked.contentType || "image/webp");
      return res.status(200).send(mocked.buffer);
    }

    const r2Key = photoSource?.key || extractR2KeyFromUrl(sourceTarget);
    if (r2Key && process.env.R2_BUCKET_NAME && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_ENDPOINT) {
      const client = getS3Client();
      const command = new GetObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: r2Key,
      });
      const obj = await client.send(command);
      if (!obj.Body) {
        return res.status(404).json({ error: "Photo object body missing" });
      }
      const byteArray = await obj.Body.transformToByteArray();
      const buffer = Buffer.from(byteArray);
      res.setHeader("Content-Type", obj.ContentType || "image/webp");
      return res.status(200).send(buffer);
    }

    if (sourceTarget.startsWith("https://")) {
      if (!isSafeExternalMediaUrl(sourceTarget)) {
        return res.status(403).json({ error: "Blocked unsafe external media URL" });
      }
      const upstream = await fetch(sourceTarget, {
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (!upstream || !upstream.ok) {
        return res.status(404).json({ error: "Upstream photo unavailable" });
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      const detected = detectMediaContentType(buf, upstream.headers.get("content-type") || undefined, sourceTarget);
      if (!detected.startsWith("image/") || !SAFE_MEDIA_MIME_SET.has(detected)) {
        return res.status(403).json({ error: "Invalid upstream image content type" });
      }
      res.setHeader("Content-Type", detected);
      return res.status(200).send(buf);
    }

    return res.status(404).json({ error: "Tutor profile photo not available" });
  } catch (error: any) {
    console.error("[Media Proxy] Error serving tutor photo:", error);
    return res.status(500).json({ error: "Failed to load authorized media" });
  }
});

/**
 * Authenticated Private Identity & Verification Document Proxy
 * - Never exposes raw Cloudflare R2 URLs for NID or Academic ID cards publicly
 * - Strictly restricted to authorized Admin users and the owning Tutor
 * - Supports JPEG, PNG, WEBP, GIF images and inline PDF documents
 */
app.get("/api/media/verification-doc/:tutorId/:docKind", async (req, res) => {
  try {
    res.setHeader("Cache-Control", "private, no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const tutorId = String(req.params.tutorId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(tutorId)) {
      return res.status(400).json({ error: "Invalid tutor identifier", code: "INVALID_TUTOR_ID" });
    }

    const docKindRaw = String(req.params.docKind || "").trim().toLowerCase();
    if (docKindRaw !== "nid-front" && docKindRaw !== "nid-back" && docKindRaw !== "academic") {
      return res.status(400).json({ error: "Invalid verification document type", code: "INVALID_DOC_KIND" });
    }
    const docKind = docKindRaw as VerificationDocKind;

    const indexRaw = Number(req.query?.index ?? 0);
    const index = Number.isInteger(indexRaw) && indexRaw >= 0 && indexRaw <= 25 ? indexRaw : 0;

    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({
        error: "Authentication required to access verification documents.",
        code: "UNAUTHORIZED",
      });
    }

    const requester = await mediaStore.getUserRoleAndStatus(authCtx.uid, authCtx.token);
    if (requester?.isBlocked) {
      return res.status(403).json({ error: "Account suspended. Access denied.", code: "ACCOUNT_BLOCKED" });
    }

    const callerEmail = String(authCtx.email || "").trim().toLowerCase();
    const isAdminUser = requester?.role === "admin" || SUPER_ADMIN_EMAILS.has(callerEmail);
    const isOwnerTutor = authCtx.uid === tutorId;

    if (!isAdminUser && !isOwnerTutor) {
      return res.status(403).json({
        error: "Only authorized EduTrack administrators may inspect verification documents.",
        code: "FORBIDDEN",
      });
    }

    const resolver = mediaStore.getVerificationDocSource || defaultMediaStore.getVerificationDocSource!;
    const docSource = await resolver(tutorId, docKind, index, authCtx.token);
    const sourceTarget = (docSource?.key || docSource?.url || "").trim();
    if (!sourceTarget) {
      return res.status(404).json({
        error: "No uploaded document found for this verification slot.",
        code: "DOC_NOT_FOUND",
      });
    }

    // Handle legacy base64 Data URIs safely (images or PDFs only)
    if (sourceTarget.startsWith("data:")) {
      const match = sourceTarget.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif)|application\/pdf);base64,([a-zA-Z0-9+/=]+)$/i);
      if (!match) {
        return res.status(400).json({ error: "Unsupported inline document format", code: "UNSUPPORTED_FORMAT" });
      }
      const buffer = Buffer.from(match[2], "base64");
      const contentType = detectMediaContentType(buffer, match[1]);
      if (!SAFE_MEDIA_MIME_SET.has(contentType)) {
        return res.status(403).json({ error: "Disallowed document MIME type", code: "DISALLOWED_MIME" });
      }
      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", "inline");
      return res.status(200).send(buffer);
    }

    if (deps?.r2ObjectFetcher) {
      const mocked = await deps.r2ObjectFetcher(docSource?.key || sourceTarget);
      if (!mocked) {
        return res.status(404).json({ error: "Document asset not found in storage.", code: "R2_OBJECT_NOT_FOUND" });
      }
      const detected = detectMediaContentType(mocked.buffer, mocked.contentType, docSource?.key || sourceTarget);
      if (!SAFE_MEDIA_MIME_SET.has(detected)) {
        return res.status(403).json({ error: "Unsupported verification document file type", code: "DISALLOWED_MIME" });
      }
      res.setHeader("Content-Type", detected);
      res.setHeader("Content-Disposition", "inline");
      return res.status(200).send(mocked.buffer);
    }

    const r2Key = docSource?.key || extractR2KeyFromUrl(sourceTarget);
    if (r2Key) {
      if (!isR2Configured()) {
        // If R2 creds are not present locally, try safe external fetch only if sourceTarget is a non-S3 public HTTPS URL
        if (sourceTarget.startsWith("https://") && !sourceTarget.includes(".r2.cloudflarestorage.com") && isSafeExternalMediaUrl(sourceTarget)) {
          const upstream = await fetch(sourceTarget, { redirect: "error", signal: AbortSignal.timeout(12_000) }).catch(() => null);
          if (upstream?.ok) {
            const buf = Buffer.from(await upstream.arrayBuffer());
            const detected = detectMediaContentType(buf, upstream.headers.get("content-type") || undefined, sourceTarget);
            if (SAFE_MEDIA_MIME_SET.has(detected)) {
              res.setHeader("Content-Type", detected);
              res.setHeader("Content-Disposition", "inline");
              return res.status(200).send(buf);
            }
          }
        }
        return res.status(503).json({
          error: "Document storage service is unavailable or not configured.",
          code: "STORAGE_NOT_CONFIGURED",
        });
      }

      try {
        const client = getS3Client();
        const bucketName = process.env.R2_BUCKET_NAME!;
        const fetchR2Object = async (candidateKey: string) =>
          client.send(
            new GetObjectCommand({
              Bucket: bucketName,
              Key: candidateKey,
            })
          );

        let obj;
        try {
          obj = await fetchR2Object(r2Key);
        } catch (primaryErr: any) {
          const primaryStatus = primaryErr?.$metadata?.httpStatusCode;
          const primaryName = String(primaryErr?.name || primaryErr?.Code || "");
          const isMissingPrimary = primaryStatus === 404 || primaryName === "NoSuchKey" || primaryName === "NotFound";
          const bucketPrefix = `${bucketName}/`;
          if (isMissingPrimary && r2Key.startsWith(bucketPrefix)) {
            obj = await fetchR2Object(r2Key.slice(bucketPrefix.length));
          } else {
            throw primaryErr;
          }
        }

        if (!obj.Body) {
          return res.status(404).json({ error: "Document file body is missing.", code: "R2_OBJECT_NOT_FOUND" });
        }
        const byteArray = await obj.Body.transformToByteArray();
        const buffer = Buffer.from(byteArray);
        const detected = detectMediaContentType(buffer, obj.ContentType, r2Key);
        if (!SAFE_MEDIA_MIME_SET.has(detected)) {
          return res.status(403).json({ error: "Unsupported verification document type", code: "DISALLOWED_MIME" });
        }
        res.setHeader("Content-Type", detected);
        res.setHeader("Content-Length", String(buffer.length));
        res.setHeader("Content-Disposition", "inline");
        return res.status(200).send(buffer);
      } catch (r2Err: any) {
        const httpStatus = r2Err?.$metadata?.httpStatusCode;
        const errName = String(r2Err?.name || r2Err?.Code || "");
        if (httpStatus === 404 || errName === "NoSuchKey" || errName === "NotFound") {
          return res.status(404).json({
            error: "This verification document no longer exists in storage or has expired.",
            code: "R2_OBJECT_NOT_FOUND",
          });
        }
        console.error("[Media Proxy] R2 fetch failed for verification doc:", errName, r2Err?.message);
        return res.status(502).json({
          error: "Could not retrieve the document from encrypted storage. Please retry.",
          code: "R2_FETCH_FAILED",
        });
      }
    }

    if (sourceTarget.startsWith("https://") && isSafeExternalMediaUrl(sourceTarget)) {
      const upstream = await fetch(sourceTarget, { redirect: "error", signal: AbortSignal.timeout(12_000) }).catch(() => null);
      if (!upstream || !upstream.ok) {
        return res.status(404).json({
          error: "Document URL could not be reached or has expired.",
          code: "UPSTREAM_UNAVAILABLE",
        });
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      const detected = detectMediaContentType(buf, upstream.headers.get("content-type") || undefined, sourceTarget);
      if (!SAFE_MEDIA_MIME_SET.has(detected)) {
        return res.status(403).json({ error: "Invalid document content type", code: "DISALLOWED_MIME" });
      }
      res.setHeader("Content-Type", detected);
      res.setHeader("Content-Disposition", "inline");
      return res.status(200).send(buf);
    }

    return res.status(404).json({ error: "Verification document source is invalid or unavailable.", code: "DOC_UNAVAILABLE" });
  } catch (error: any) {
    console.error("[Media Proxy] Error serving verification doc:", error?.message || error);
    return res.status(500).json({ error: "Failed to load verification document.", code: "INTERNAL_ERROR" });
  }
});

/**
 * Modern Server-side File Upload & Compression Endpoint
 * - Requires verified Firebase ID token
 * - Compresses images to WebP (up to 1400px for crisp NID/ID cards, 800px for avatars)
 * - Supports direct PDF storage without passing PDFs through sharp
 * - Saves directly to Cloudflare R2 / S3
 */
app.post("/api/storage/upload", upload.single("image"), async (req, res) => {
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ error: "Authentication required for file upload" });
    }

    const requester = await mediaStore.getUserRoleAndStatus(authCtx.uid, authCtx.token).catch(() => null);
    if (requester?.isBlocked) {
      return res.status(403).json({ error: "Suspended accounts cannot upload files." });
    }
    if (!deps?.storageUploader && !isEmailVerifiedOrSuperAdmin(authCtx) && requester?.role !== "admin") {
      return res.status(403).json({
        error: "Please verify your email address before uploading verification documents or files.",
        code: "EMAIL_NOT_VERIFIED",
      });
    }

    if (isUploadRateLimited(authCtx.uid, getNow())) {
      return res.status(429).json({ error: "Too many file uploads. Please wait a few minutes and try again." });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const folder = String(req.body.folder || "profiles").trim();
    if (
      !folder ||
      folder.includes("..") ||
      folder.includes("/") ||
      folder.includes("\\") ||
      !ALLOWED_STORAGE_FOLDERS.includes(folder)
    ) {
      return res.status(400).json({
        error: "Invalid target storage folder. Allowed folders: profiles, documents, nid, homework",
      });
    }

    const detectedMime = detectMediaContentType(file.buffer, file.mimetype, file.originalname);
    if (!ALLOWED_STORAGE_MIME_TYPES.includes(detectedMime) && detectedMime !== "image/gif") {
      return res.status(400).json({
        error: "Unsupported file type. Allowed formats: JPEG, PNG, WebP, and PDF.",
      });
    }

    if (deps?.storageUploader) {
      const uploaded = await deps.storageUploader({
        folder,
        fileName: file.originalname,
        mimetype: detectedMime,
        buffer: file.buffer,
      });
      return res.json({
        publicUrl: uploaded.publicUrl,
        key: uploaded.key,
        contentType: detectedMime,
        ...(folder === "profiles" ? { securePhotoPath: `/api/media/tutor-photo/${encodeURIComponent(authCtx.uid)}` } : {}),
      });
    }

    const client = getS3Client();
    const bucket = process.env.R2_BUCKET_NAME;
    if (!bucket) throw new Error("R2_BUCKET_NAME not defined");

    const originalName = file.originalname.substring(0, file.originalname.lastIndexOf(".")) || file.originalname;
    const sanitizedName = originalName.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase() || "upload";
    const safeOwnerSegment = authCtx.uid.replace(/[^a-zA-Z0-9_-]/g, "_");

    let outputBuffer: Buffer;
    let outputMime: string;
    let key: string;

    if (detectedMime === "application/pdf") {
      outputBuffer = file.buffer;
      outputMime = "application/pdf";
      key = `${folder}/${safeOwnerSegment}/${Date.now()}-${sanitizedName}.pdf`;
    } else {
      const isVerificationDoc = folder === "nid" || folder === "documents";
      const maxWidth = isVerificationDoc ? 2400 : folder === "homework" ? 1600 : 800;
      const webpQuality = isVerificationDoc ? 92 : 82;
      try {
        outputBuffer = await sharp(file.buffer)
          .rotate()
          .resize({ width: maxWidth, withoutEnlargement: true })
          .webp({ quality: webpQuality })
          .toBuffer();
        outputMime = "image/webp";
        key = `${folder}/${safeOwnerSegment}/${Date.now()}-${sanitizedName}.webp`;
      } catch {
        const fallbackExt =
          detectedMime === "image/png"
            ? "png"
            : detectedMime === "image/webp"
              ? "webp"
              : detectedMime === "image/gif"
                ? "gif"
                : "jpg";
        outputBuffer = file.buffer;
        outputMime = detectedMime;
        key = `${folder}/${safeOwnerSegment}/${Date.now()}-${sanitizedName}.${fallbackExt}`;
      }
    }

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: outputBuffer,
      ContentType: outputMime,
    });

    await client.send(command);

    const publicUrlBase = process.env.R2_PUBLIC_URL || `${process.env.R2_ENDPOINT}/${bucket}`;
    const publicUrl = `${publicUrlBase.replace(/\/$/, "")}/${key}`;

    res.json({
      publicUrl,
      key,
      contentType: outputMime,
      ...(folder === "profiles" ? { securePhotoPath: `/api/media/tutor-photo/${encodeURIComponent(authCtx.uid)}` } : {}),
    });
  } catch (error: any) {
    console.error("[Storage] Upload error:", error?.message || error);
    const status = String(error?.message || "").includes("Missing Cloudflare R2") ? 503 : 500;
    res.status(status).json({
      error:
        status === 503
          ? "File storage is temporarily unavailable. Please try again later."
          : "Unable to upload your file right now. Please check the file and try again.",
    });
  }
});

// Cloudflare R2 Storage Presign Route (requires verified Firebase ID token)
app.post("/api/storage/presign", async (req, res) => {
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ error: "Authentication required for upload presigning" });
    }

    const requester = await mediaStore.getUserRoleAndStatus(authCtx.uid, authCtx.token).catch(() => null);
    if (requester?.isBlocked) {
      return res.status(403).json({ error: "Suspended accounts cannot request upload links." });
    }
    if (!isEmailVerifiedOrSuperAdmin(authCtx) && requester?.role !== "admin") {
      return res.status(403).json({
        error: "Please verify your email address before requesting upload links.",
        code: "EMAIL_NOT_VERIFIED",
      });
    }

    if (isUploadRateLimited(authCtx.uid, getNow())) {
      return res.status(429).json({ error: "Too many upload requests. Please wait a few minutes and try again." });
    }

    const { fileName, fileType, folder } = req.body;
    if (!fileName || !fileType || !folder) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const cleanFolder = String(folder).trim();
    if (
      !cleanFolder ||
      cleanFolder.includes("..") ||
      cleanFolder.includes("/") ||
      cleanFolder.includes("\\") ||
      !ALLOWED_STORAGE_FOLDERS.includes(cleanFolder)
    ) {
      return res.status(400).json({
        error: "Invalid target storage folder. Allowed folders: profiles, documents, nid, homework",
      });
    }

    const cleanMime = String(fileType).trim().toLowerCase();
    if (!ALLOWED_STORAGE_MIME_TYPES.includes(cleanMime)) {
      return res.status(400).json({
        error: "Unsupported file type. Allowed formats: JPEG, PNG, WebP, and PDF.",
      });
    }

    const client = getS3Client();
    const bucket = process.env.R2_BUCKET_NAME;
    if (!bucket) throw new Error("R2_BUCKET_NAME not defined");

    const safeFileName = path.basename(String(fileName)).replace(/[^a-zA-Z0-9._-]/g, "_");
    const safeOwnerSegment = authCtx.uid.replace(/[^a-zA-Z0-9_-]/g, "_");
    const key = `${cleanFolder}/${safeOwnerSegment}/${Date.now()}-${safeFileName}`;
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: cleanMime,
    });

    const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 });
    const publicUrlBase = process.env.R2_PUBLIC_URL || `${process.env.R2_ENDPOINT}/${bucket}`;
    const publicUrl = `${publicUrlBase.replace(/\/$/, "")}/${key}`;

    res.json({ uploadUrl, publicUrl, key });
  } catch (error: any) {
    console.error("[Storage] Presign error:", error);
    res.status(500).json({
      error: "Unable to prepare file upload right now. Please try again shortly.",
    });
  }
});

// Server-side AI Assistant Configuration & Helpers
let aiClient: any = null;
function hasConfiguredGeminiKey(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(
    apiKey &&
      apiKey !== "undefined" &&
      apiKey !== "null" &&
      apiKey !== "MY_GEMINI_API_KEY"
  );
}

function resolveGroqCandidateKeys(): string[] {
  const envKey = process.env.GROQ_API_KEY?.trim();
  if (!envKey || envKey === "MY_GROQ_API_KEY" || envKey === "undefined" || envKey === "null") {
    return [];
  }
  return [envKey];
}

function getGeminiClient() {
  if (!aiClient) {
    if (!hasConfiguredGeminiKey()) {
      throw new Error("AI service key is not configured.");
    }
    const apiKey = process.env.GEMINI_API_KEY!.trim();
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

function getChatClientKey(req: express.Request): string {
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = forwarded || req.ip || req.socket?.remoteAddress || "unknown";
  return `chat:${ip}`;
}

async function generateWithGeminiFallback(
  messages: SanitizedChatMessage[],
  systemInstruction: string
): Promise<string> {
  const ai = getGeminiClient();
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents,
    config: {
      systemInstruction,
      temperature: 0.55,
      maxOutputTokens: 900,
    },
  });

  return String(response?.text || "").trim();
}

app.get("/api/ai/health", (req, res) => {
  const available = deps?.aiAvailable
    ? deps.aiAvailable()
    : resolveGroqCandidateKeys().length > 0 || hasConfiguredGeminiKey();
  res.json({
    ok: true,
    available,
    assistant: "EduTrack AI",
  });
});

app.post("/api/ai/chat", async (req, res) => {
  try {
    const rateCheck = chatRateLimiter.check(getChatClientKey(req), getNow());
    if (!rateCheck.allowed) {
      res.setHeader("Retry-After", String(rateCheck.retryAfterSec || 10));
      return res.status(429).json({
        error: "You are sending messages too quickly. Please wait a moment and try again.",
      });
    }

    const validation = validateAndSanitizeChatPayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const systemInstruction = buildEduTrackSystemInstruction(validation.roleContext);

    if (deps?.aiChatCompleter) {
      const custom = await deps.aiChatCompleter({
        messages: validation.messages,
        roleContext: validation.roleContext,
        systemInstruction,
      });
      return res.json({ reply: custom.reply });
    }

    const replyText = await generateWithGeminiFallback(validation.messages, systemInstruction);
    if (!replyText) {
      return res.status(503).json({
        error: "EduTrack AI is temporarily unavailable right now. Please try again shortly.",
      });
    }

    return res.json({ reply: replyText });
  } catch (error: any) {
    console.error("[EduTrack AI Chat Error]:", error?.message || "Upstream assistant error");
    const safeErr = sanitizeChatbotPublicError(error?.status, error?.message);
    return res.status(safeErr.status).json({ error: safeErr.message });
  }
});

app.post("/api/groq/chat", async (req, res) => {
  try {
    const rateCheck = chatRateLimiter.check(getChatClientKey(req), getNow());
    if (!rateCheck.allowed) {
      res.setHeader("Retry-After", String(rateCheck.retryAfterSec || 10));
      return res.status(429).json({
        error: "You are sending messages too quickly. Please wait a moment and try again.",
      });
    }

    const validation = validateAndSanitizeChatPayload(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const systemInstruction = buildEduTrackSystemInstruction(validation.roleContext);

    if (deps?.aiChatCompleter) {
      const custom = await deps.aiChatCompleter({
        messages: validation.messages,
        roleContext: validation.roleContext,
        systemInstruction,
      });
      return res.json({ reply: custom.reply });
    }

    const candidateKeys = resolveGroqCandidateKeys();
    const providerMessages = [
      { role: "system", content: systemInstruction },
      ...validation.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    ];

    const candidateModels = [
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
      "qwen/qwen3.8-27b",
    ];

    let replyText = "";
    let lastStatus = 0;

    outerLoop: for (const apiKey of candidateKeys) {
      for (const model of candidateModels) {
        try {
          const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              messages: providerMessages,
              temperature: 0.55,
              max_tokens: 900,
            }),
            signal: AbortSignal.timeout(18_000),
          });

          lastStatus = response.status;

          if (response.ok) {
            const data = await response.json();
            const content = String(data?.choices?.[0]?.message?.content || "").trim();
            if (content) {
              replyText = content;
              break outerLoop;
            }
          } else if (response.status === 401 || response.status === 403) {
            break;
          }
        } catch (fetchErr: any) {
          console.warn("[EduTrack AI Chat Fetch Warning]:", fetchErr?.name || "Request failed");
        }
      }
    }

    // Secondary server-side AI fallback if primary provider failed and Gemini key is configured
    if (!replyText && hasConfiguredGeminiKey()) {
      try {
        replyText = await generateWithGeminiFallback(validation.messages, systemInstruction);
      } catch (secondaryErr: any) {
        console.warn("[EduTrack AI Secondary Warning]:", secondaryErr?.message || "Secondary check failed");
      }
    }

    if (!replyText) {
      const safeErr = sanitizeChatbotPublicError(lastStatus || 503);
      return res.status(safeErr.status).json({ error: safeErr.message });
    }

    return res.json({ reply: replyText });
  } catch (error: any) {
    console.error("[EduTrack AI Chat Exception]:", error?.message || "Unexpected error");
    const safeErr = sanitizeChatbotPublicError(error?.status, error?.message);
    return res.status(safeErr.status).json({ error: safeErr.message });
  }
});

app.post("/api/save-fcm-token", async (req, res) => {
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ error: "Authentication required to register push notifications." });
    }

    const rawToken = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!rawToken || rawToken.length < 20 || rawToken.length > 4096) {
      return res.status(400).json({ error: "A valid FCM device token is required." });
    }

    res.json({ success: true, message: "FCM Token registered on backend successfully" });
  } catch (error: any) {
    console.error("[FCM API Error]:", error?.message || error);
    res.status(500).json({
      error: "Unable to update notification settings right now. Please try again later.",
    });
  }
});

/**
 * Email Signup OTP Verification Routes (Persistent Shared Challenge Store + 6-Digit Contract)
 */

// 1. Send 6-Digit OTP Code Endpoint (Strictly 5-minute validity + 55s resend cooldown)
app.post("/api/auth/send-otp", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const { email, name } = req.body;

    if (!email || typeof email !== "string" || !email.trim()) {
      return res.status(400).json({ success: false, code: "EMAIL_REQUIRED", error: "Valid email address is required" });
    }

    const emailPolicyResult = await validateEmailWithPolicies(email);
    if (!emailPolicyResult.valid) {
      return res.status(400).json({
        success: false,
        code: emailPolicyResult.code || "EMAIL_INVALID",
        error: emailPolicyResult.error || DISPOSABLE_EMAIL_ERROR_BILINGUAL,
        ...(emailPolicyResult.errorEn ? { errorEn: emailPolicyResult.errorEn } : {}),
        ...(emailPolicyResult.errorBn ? { errorBn: emailPolicyResult.errorBn } : {}),
      });
    }

    const normalizedEmail = emailPolicyResult.normalizedEmail;

    const store = await getAuthChallengeStore(deps?.authStore);
    const reqCookies = parseRequestCookies(req);
    const nowMs = getNow();
    const existingOtp = await store.getActiveCooldownChallenge(
      normalizedEmail,
      nowMs,
      reqCookies.edutrack_otp_state
    );

    if (existingOtp && existingOtp.resendAvailableAtMs > nowMs) {
      const waitSec = Math.max(1, Math.ceil((existingOtp.resendAvailableAtMs - nowMs) / 1000));
      console.info(
        `[OTP Auth] Cooldown active on ${store.backendName} for ${maskEmailForLog(normalizedEmail)} (challenge=${existingOtp.challengeId}, wait=${waitSec}s)`
      );
      return res.status(429).json({
        success: false,
        code: "OTP_RATE_LIMITED",
        retryAfterSeconds: waitSec,
        challengeId: existingOtp.challengeId,
        expiresAt: existingOtp.expiresAtMs,
        resendAvailableAt: existingOtp.resendAvailableAtMs,
        serverNow: nowMs,
        error: `Please wait ${waitSec} seconds before requesting another 6-digit verification code.`,
      });
    }

    // Generate cryptographically secure 6-digit numeric OTP code (000000 - 999999, preserving leading zeros)
    const otpBuffer = crypto.randomInt(0, 1_000_000);
    const otpCode = otpBuffer.toString().padStart(OTP_CONFIG.length, "0");
    const challengeId = crypto.randomUUID();
    const expiresAtMs = nowMs + OTP_CONFIG.expiresInSeconds * 1000;
    const resendAvailableAtMs = nowMs + OTP_CONFIG.resendCooldownSeconds * 1000;

    const createdChallenge = await store.createOtpChallenge({
      challengeId,
      email: normalizedEmail,
      otpCode,
      createdAtMs: nowMs,
      expiresAtMs,
      resendAvailableAtMs,
      maxAttempts: OTP_CONFIG.maxAttempts,
    });

    const expiresMinutes = Math.round(OTP_CONFIG.expiresInSeconds / 60);
    const htmlContent = generateOtpEmailHtml({
      email: normalizedEmail,
      otpCode,
      expiresMinutes,
    });
    const textContent = generateOtpEmailText({
      email: normalizedEmail,
      otpCode,
      expiresMinutes,
    });

    const emailResult = await emailSender({
      toEmail: normalizedEmail,
      toName: (typeof name === "string" && name.trim()) || normalizedEmail.split("@")[0],
      subject: "Verify your email | EduTrack Bangladesh",
      htmlContent,
      textContent,
    });

    if (!emailResult.success) {
      const requestId = String((req as any).requestId || generateRequestId());
      const failureCode = (emailResult as any).code || "EMAIL_DELIVERY_FAILED";
      console.warn(
        `[OTP Auth] Delivery failed on ${store.backendName} for ${maskEmailForLog(normalizedEmail)} (req=${requestId}, challenge=${challengeId}, code=${failureCode}): ${emailResult.error}`
      );
      if ((emailResult as any).simulated) {
        setOtpChallengeCookies(res, req, {
          challengeToken: createdChallenge?.challengeToken,
          stateToken: createdChallenge?.stateToken,
        });
        return res.json({
          success: true,
          emailSent: true,
          challengeId,
          ...(createdChallenge?.challengeToken ? { challengeToken: createdChallenge.challengeToken } : {}),
          requestId,
          email: normalizedEmail,
          otpLength: OTP_CONFIG.length,
          expiresInSeconds: OTP_CONFIG.expiresInSeconds,
          expiresAt: expiresAtMs,
          serverNow: nowMs,
          resendCooldownSeconds: OTP_CONFIG.resendCooldownSeconds,
          resendAvailableAt: resendAvailableAtMs,
          message: `A 6-digit verification code has been dispatched to ${normalizedEmail}. Please check your inbox or spam folder.`,
        });
      }

      await store.markOtpDeliveryFailed(challengeId);
      setOtpChallengeCookies(res, req, { clear: true });
      recordAuthFailureEvent({
        route: "/api/auth/send-otp",
        code: failureCode,
        status: 502,
        requestId,
        nowMs,
      });

      return res.status(400).json({
        success: false,
        emailSent: false,
        code: "EMAIL_DELIVERY_FAILED",
        providerCode: failureCode,
        requestId,
        otpLength: OTP_CONFIG.length,
        error: emailResult.error || "Email Delivery Failed",
        message:
          emailResult.message ||
          `Could not deliver the 6-digit verification email to ${normalizedEmail}. Please verify your email address and try again.`,
        brevoLink: (emailResult as any).brevoLink,
      });
    }

    if ((emailResult as any).messageId) {
      await store.updateOtpProviderMessageId(challengeId, String((emailResult as any).messageId));
    }

    setOtpChallengeCookies(res, req, {
      challengeToken: createdChallenge?.challengeToken,
      stateToken: createdChallenge?.stateToken,
    });

    const requestId = String((req as any).requestId || generateRequestId());
    console.info(
      `[OTP Auth] Issued 6-digit challenge on ${store.backendName} for ${maskEmailForLog(normalizedEmail)} (req=${requestId}, challenge=${challengeId}, expiresAt=${new Date(expiresAtMs).toISOString()})`
    );

    return res.json({
      success: true,
      emailSent: true,
      challengeId,
      ...(createdChallenge?.challengeToken ? { challengeToken: createdChallenge.challengeToken } : {}),
      requestId,
      email: normalizedEmail,
      otpLength: OTP_CONFIG.length,
      expiresInSeconds: OTP_CONFIG.expiresInSeconds,
      expiresAt: expiresAtMs,
      serverNow: nowMs,
      resendCooldownSeconds: OTP_CONFIG.resendCooldownSeconds,
      resendAvailableAt: resendAvailableAtMs,
      message: `A 6-digit verification code has been sent to ${normalizedEmail}. Please check your inbox or spam folder.`,
    });
  } catch (error: any) {
    const requestId = String((req as any).requestId || generateRequestId());
    if (error instanceof StorageUnavailableError) {
      recordAuthFailureEvent({
        route: "/api/auth/send-otp",
        code: error.code,
        status: 503,
        requestId,
        nowMs: getNow(),
      });
      return res.status(503).json({
        success: false,
        code: error.code,
        requestId,
        error: error.message,
      });
    }
    recordAuthFailureEvent({
      route: "/api/auth/send-otp",
      code: "OTP_SEND_ERROR",
      status: 500,
      requestId,
      nowMs: getNow(),
    });
    console.error(`[Send OTP API Error] (req=${requestId}):`, error?.message || error);
    return res.status(500).json({
      success: false,
      code: "OTP_SEND_ERROR",
      requestId,
      error: "Failed to send verification email right now. Please try again shortly.",
    });
  }
});

// 2. Verify 6-Digit OTP Code Endpoint
app.post("/api/auth/verify-otp", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const { email, otp, challengeId, challengeToken } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        code: "OTP_REQUIRED",
        error: "Email and 6-digit OTP code are required.",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const cleanOtp = String(otp).trim().replace(/\D/g, "");
    const cleanChallengeId =
      typeof challengeId === "string" && challengeId.trim() ? challengeId.trim() : undefined;
    const cleanChallengeToken =
      typeof challengeToken === "string" && challengeToken.trim() ? challengeToken.trim() : undefined;

    if (cleanOtp.length !== OTP_CONFIG.length) {
      return res.status(400).json({
        success: false,
        code: "OTP_FORMAT_INVALID",
        error: `Please enter a valid ${OTP_CONFIG.length}-digit OTP code.`,
      });
    }

    const store = await getAuthChallengeStore(deps?.authStore);
    const reqCookies = parseRequestCookies(req);
    const nowMs = getNow();
    const result = await store.verifyOtpChallenge({
      email: normalizedEmail,
      otpCode: cleanOtp,
      challengeId: cleanChallengeId,
      challengeToken: cleanChallengeToken,
      cookieChallengeToken: reqCookies.edutrack_otp_token,
      cookieStateToken: reqCookies.edutrack_otp_state,
      nowMs,
    });

    if (result.nextStateToken) {
      setOtpChallengeCookies(res, req, { stateToken: result.nextStateToken });
    }

    if (!result.ok) {
      console.info(
        `[OTP Auth] Verification rejected on ${store.backendName} for ${maskEmailForLog(normalizedEmail)} (challenge=${result.challengeId || cleanChallengeId || "latest"}, code=${result.code})`
      );
      return res.status(400).json({
        success: false,
        code: result.code,
        remainingAttempts: result.remainingAttempts,
        challengeId: result.challengeId,
        error: result.error,
      });
    }

    const issuedAt = nowMs;
    const hmacSecret =
      getServerOtpSigningSecret() ||
      process.env.OTP_HMAC_SECRET ||
      FIREBASE_WEB_API_KEY ||
      "edutrack-bd-otp-hmac";
    const signature = crypto
      .createHmac("sha256", hmacSecret)
      .update(`${normalizedEmail}:${result.challengeId}:${issuedAt}:verified`)
      .digest("hex");
    const verificationToken = `${Buffer.from(normalizedEmail).toString("base64url")}.${issuedAt}.${signature}`;

    const requestId = String((req as any).requestId || generateRequestId());
    console.info(
      `[OTP Auth] Verified 6-digit OTP on ${store.backendName} for ${maskEmailForLog(normalizedEmail)} (req=${requestId}, challenge=${result.challengeId})`
    );

    return res.json({
      success: true,
      verified: true,
      challengeId: result.challengeId,
      requestId,
      otpLength: OTP_CONFIG.length,
      verificationToken,
      message: "Email verified successfully! You may now complete your registration.",
    });
  } catch (error: any) {
    const requestId = String((req as any).requestId || generateRequestId());
    if (error instanceof StorageUnavailableError) {
      recordAuthFailureEvent({
        route: "/api/auth/verify-otp",
        code: error.code,
        status: 503,
        requestId,
        nowMs: getNow(),
      });
      return res.status(503).json({
        success: false,
        code: error.code,
        requestId,
        error: error.message,
      });
    }
    recordAuthFailureEvent({
      route: "/api/auth/verify-otp",
      code: "OTP_VERIFY_ERROR",
      status: 500,
      requestId,
      nowMs: getNow(),
    });
    console.error(`[Verify OTP API Error] (req=${requestId}):`, error?.message || error);
    return res.status(500).json({
      success: false,
      code: "OTP_VERIFY_ERROR",
      requestId,
      error: "Failed to verify OTP code right now. Please try again shortly.",
    });
  }
});

// 3. Synchronize Verified Brevo 6-Digit OTP onto Firebase Auth `email_verified` Token Claim
app.post("/api/auth/confirm-email-verified", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        error: "Authentication required to confirm email verification.",
      });
    }

    const { verificationToken, challengeId } = req.body || {};
    const rawToken = typeof verificationToken === "string" ? verificationToken.trim() : "";
    const cleanChallengeId = typeof challengeId === "string" ? challengeId.trim() : "";
    const parts = rawToken.split(".");
    if (parts.length !== 3 || !cleanChallengeId) {
      return res.status(400).json({
        success: false,
        code: "INVALID_VERIFICATION_PROOF",
        error: "Invalid or missing OTP verification proof.",
      });
    }

    let decodedEmail = "";
    try {
      decodedEmail = Buffer.from(parts[0], "base64url").toString("utf-8").trim().toLowerCase();
    } catch {
      decodedEmail = "";
    }
    const issuedAt = Number(parts[1]);
    const providedSig = parts[2];

    const callerEmail = String(authCtx.email || "").trim().toLowerCase();
    if (!decodedEmail || !callerEmail || decodedEmail !== callerEmail || !Number.isFinite(issuedAt)) {
      return res.status(403).json({
        success: false,
        code: "VERIFICATION_EMAIL_MISMATCH",
        error: "Verification proof does not match the signed-in account email.",
      });
    }

    const ageMs = getNow() - issuedAt;
    if (ageMs < -60_000 || ageMs > 30 * 60 * 1000) {
      return res.status(400).json({
        success: false,
        code: "VERIFICATION_PROOF_EXPIRED",
        error: "OTP verification proof expired. Please verify a new 6-digit code.",
      });
    }

    const hmacSecret =
      getServerOtpSigningSecret() ||
      process.env.OTP_HMAC_SECRET ||
      FIREBASE_WEB_API_KEY ||
      "edutrack-bd-otp-hmac";
    const expectedSig = crypto
      .createHmac("sha256", hmacSecret)
      .update(`${decodedEmail}:${cleanChallengeId}:${issuedAt}:verified`)
      .digest("hex");

    const sigBuf = Buffer.from(providedSig, "utf-8");
    const expectedBuf = Buffer.from(expectedSig, "utf-8");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return res.status(403).json({
        success: false,
        code: "INVALID_VERIFICATION_SIGNATURE",
        error: "Invalid OTP verification signature.",
      });
    }

    if (firebaseResetAdapter.setEmailVerified && firebaseResetAdapter.isConfigured()) {
      await firebaseResetAdapter.setEmailVerified(authCtx.uid, true);
    }

    return res.status(200).json({
      success: true,
      emailVerified: true,
    });
  } catch (error: any) {
    console.error("[Confirm Email Verified Error]:", error?.message || error);
    return res.status(500).json({
      success: false,
      code: "CONFIRM_EMAIL_VERIFIED_ERROR",
      error: "Failed to synchronize email verification claim.",
    });
  }
});

/**
 * Password Reset Routes via Persistent Challenge Store + Real Firebase Auth Credential Update
 */

// 1. Trigger Forgot Password Email with Single Authoritative Reset Link (Never leaks resetLink/token in HTTP response)
app.post("/api/auth/forgot-password", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const { email } = req.body;
    if (!email || typeof email !== "string") {
      return res.status(400).json({
        success: false,
        error: "Valid email address is required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        error: "Please provide a valid email address.",
      });
    }

    const protocol = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000";
    const origin = `${protocol}://${host}`;
    const genericSuccessMessage = `If an account is registered for ${normalizedEmail}, password reset instructions have been dispatched. Please check your inbox or spam folder.`;

    if (firebaseResetAdapter.isConfigured()) {
      const store = await getAuthChallengeStore(deps?.authStore);
      const fbUser = await firebaseResetAdapter.lookupUserByEmail(normalizedEmail);

      if (!fbUser || fbUser.disabled) {
        console.info(`[Password Reset] Reset requested for unregistered/disabled account ${maskEmailForLog(normalizedEmail)} (non-enumerating 200 returned)`);
        return res.json({
          success: true,
          message: genericSuccessMessage,
        });
      }

      const nowMs = getNow();
      const token = crypto.randomBytes(32).toString("hex");
      const challengeId = crypto.randomUUID();
      const expiresAtMs = nowMs + 15 * 60 * 1000;

      await store.createResetChallenge({
        challengeId,
        email: normalizedEmail,
        rawToken: token,
        createdAtMs: nowMs,
        expiresAtMs,
      });

      const resetLink = `${origin}/reset-password?token=${token}&email=${encodeURIComponent(normalizedEmail)}`;
      const htmlContent = generatePasswordResetEmailHtml({
        email: normalizedEmail,
        resetLink,
        expiresMinutes: 15,
      });
      const textContent = generatePasswordResetEmailText({
        email: normalizedEmail,
        resetLink,
        expiresMinutes: 15,
      });

      const emailResult = await emailSender({
        toEmail: normalizedEmail,
        toName: normalizedEmail.split("@")[0],
        subject: "Reset your password | EduTrack Bangladesh",
        htmlContent,
        textContent,
      });

      console.info(
        `[Password Reset] Issued 15-minute reset challenge on ${store.backendName} for ${maskEmailForLog(normalizedEmail)} (challenge=${challengeId})`
      );

      if (!emailResult.success && emailResult.isIpError) {
        return res.status(200).json({
          success: true,
          isIpError: true,
          error: emailResult.error,
          message: emailResult.message,
          brevoLink: emailResult.brevoLink,
        });
      }

      return res.json({
        success: true,
        message: genericSuccessMessage,
      });
    }

    // Fallback when FIREBASE_SERVICE_ACCOUNT_KEY is not configured:
    // Use ONLY Firebase Identity Toolkit accounts:sendOobCode so the user receives a real Firebase oobCode reset link
    // (never issue a broken custom token that cannot update Firebase Auth credentials).
    try {
      if (firebaseResetAdapter.sendOobResetEmail) {
        await firebaseResetAdapter.sendOobResetEmail(normalizedEmail, `${origin}/login?reset=success`);
      } else {
        await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${FIREBASE_WEB_API_KEY}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requestType: "PASSWORD_RESET",
            email: normalizedEmail,
            continueUrl: `${origin}/login?reset=success`,
          }),
          signal: AbortSignal.timeout(12_000),
        });
      }
      console.info(`[Password Reset] Dispatched Firebase Identity Toolkit reset email for ${maskEmailForLog(normalizedEmail)}`);
    } catch (fbOobErr: any) {
      console.warn("[Password Reset] Firebase sendOobCode warning:", fbOobErr?.message || fbOobErr);
    }

    return res.json({
      success: true,
      message: genericSuccessMessage,
    });
  } catch (error: any) {
    const requestId = String((req as any).requestId || generateRequestId());
    if (error instanceof StorageUnavailableError) {
      recordAuthFailureEvent({
        route: "/api/auth/forgot-password",
        code: error.code,
        status: 503,
        requestId,
        nowMs: getNow(),
      });
      return res.status(503).json({
        success: false,
        code: error.code,
        requestId,
        error: error.message,
      });
    }
    recordAuthFailureEvent({
      route: "/api/auth/forgot-password",
      code: "FORGOT_PASSWORD_ERROR",
      status: 500,
      requestId,
      nowMs: getNow(),
    });
    console.error(`[Forgot Password API Error] (req=${requestId}):`, error?.message || error);
    return res.status(500).json({
      success: false,
      code: "FORGOT_PASSWORD_ERROR",
      requestId,
      error: "Failed to initiate password reset right now. Please try again.",
    });
  }
});

// 2. Verify Password Reset Token Validity
app.get("/api/auth/verify-reset-token", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const rawToken = String(req.query.token || "").trim();

    if (!rawToken) {
      return res.status(400).json({
        valid: false,
        code: "RESET_TOKEN_MISSING",
        error: "Missing password reset token in link.",
      });
    }

    const store = await getAuthChallengeStore(deps?.authStore);
    const nowMs = getNow();
    const lookup = await store.getResetChallengeByToken(rawToken, nowMs);

    if (!lookup.record) {
      return res.status(400).json({
        valid: false,
        code: "RESET_TOKEN_INVALID",
        error: "Invalid or expired password reset link. Please request a new link.",
      });
    }

    if (lookup.reason === "USED") {
      return res.status(400).json({
        valid: false,
        code: "RESET_TOKEN_USED",
        error: "This password reset link has already been used. Please request a new link.",
      });
    }

    if (lookup.reason === "REPLACED") {
      return res.status(400).json({
        valid: false,
        code: "RESET_TOKEN_REPLACED",
        error: "A newer password reset link was requested. Please use your latest reset email.",
      });
    }

    if (lookup.reason === "EXPIRED") {
      return res.status(400).json({
        valid: false,
        code: "RESET_TOKEN_EXPIRED",
        error: "This password reset link has expired (15-minute limit). Please request a new link.",
      });
    }

    return res.json({
      valid: true,
      email: lookup.record.email,
    });
  } catch (error: any) {
    if (error instanceof StorageUnavailableError) {
      return res.status(503).json({
        valid: false,
        code: error.code,
        error: error.message,
      });
    }
    console.error("[Verify Reset Token Error]:", error?.message || error);
    return res.status(500).json({
      valid: false,
      error: "Failed to verify reset token.",
    });
  }
});

// 3. Reset Password with Token or Firebase oobCode (Strictly requires real Firebase Auth credential update)
app.post("/api/auth/reset-password", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const { token, oobCode, newPassword } = req.body;

    if ((!token && !oobCode) || typeof newPassword !== "string" || !newPassword) {
      return res.status(400).json({
        success: false,
        code: "RESET_FIELDS_REQUIRED",
        error: "Reset token and new password are required.",
      });
    }

    // Never trim passwords: preserve exact user-entered characters
    const pwEval = evaluatePasswordStrength(newPassword);
    if (!pwEval.valid) {
      return res.status(400).json({
        success: false,
        code: pwEval.code || "PASSWORD_COMMON_OR_WEAK",
        error: pwEval.error || "Please choose a stronger password (at least 15 characters).",
      });
    }

    // Path A: Firebase oobCode provided directly
    if (typeof oobCode === "string" && oobCode.trim()) {
      const cleanOob = oobCode.trim();
      if (firebaseResetAdapter.confirmOobReset) {
        const result = await firebaseResetAdapter.confirmOobReset(cleanOob, newPassword);
        if (!result.ok) {
          return res.status(400).json({
            success: false,
            code: result.code || "RESET_OOB_FAILED",
            error: result.error || "Invalid or expired password reset link.",
          });
        }
      } else {
        const idtRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=${FIREBASE_WEB_API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              oobCode: cleanOob,
              newPassword,
            }),
            signal: AbortSignal.timeout(12_000),
          }
        );
        const idtData: any = await idtRes.json().catch(() => ({}));
        if (!idtRes.ok) {
          const fbMsg = String(idtData?.error?.message || "");
          let friendlyError = "This password reset link is invalid, expired, or has already been used.";
          if (fbMsg.includes("EXPIRED_OOB_CODE")) {
            friendlyError = "This password reset link has expired. Please request a new link.";
          } else if (fbMsg.includes("WEAK_PASSWORD")) {
            friendlyError = "Password is too weak. Please use at least 15 characters.";
          }
          console.warn("[Password Reset] Identity Toolkit resetPassword rejected:", fbMsg);
          return res.status(400).json({
            success: false,
            code: fbMsg || "RESET_OOB_FAILED",
            error: friendlyError,
          });
        }
      }

      return res.json({
        success: true,
        message: "Your password has been updated successfully. Please sign in with your new password.",
      });
    }

    // Path B: Server-issued persistent reset token
    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_MISSING",
        error: "Missing password reset token.",
      });
    }

    const store = await getAuthChallengeStore(deps?.authStore);
    const nowMs = getNow();
    const lookup = await store.getResetChallengeByToken(cleanToken, nowMs);

    if (!lookup.record) {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_INVALID",
        error: "Invalid or expired password reset link. Please request a new link.",
      });
    }

    if (lookup.reason === "USED") {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_USED",
        error: "This password reset link has already been used. Please request a new link.",
      });
    }

    if (lookup.reason === "REPLACED") {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_REPLACED",
        error: "A newer password reset link was requested. Please use your latest reset email.",
      });
    }

    if (lookup.reason === "EXPIRED") {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_EXPIRED",
        error: "This reset link has expired (15-minute limit). Please request a new link.",
      });
    }

    if (!firebaseResetAdapter.isConfigured()) {
      console.error("[Password Reset CRITICAL] Custom reset token submitted while FIREBASE_SERVICE_ACCOUNT_KEY is missing.");
      return res.status(503).json({
        success: false,
        code: "RESET_PROVIDER_UNCONFIGURED",
        error: "Password reset could not be completed because server authentication credentials are not configured. Please request a new reset link.",
      });
    }

    // Update the actual Firebase Auth password BEFORE consuming token
    const fbUser = await firebaseResetAdapter.lookupUserByEmail(lookup.record.email);
    if (!fbUser || fbUser.disabled) {
      return res.status(400).json({
        success: false,
        code: "RESET_ACCOUNT_UNAVAILABLE",
        error: "Unable to complete password reset for this account. Please contact support.",
      });
    }

    try {
      await firebaseResetAdapter.updatePassword(fbUser.uid, newPassword);
    } catch (fbUpdateErr: any) {
      console.error(
        `[Password Reset ERROR] Firebase password update failed for ${maskEmailForLog(lookup.record.email)}:`,
        fbUpdateErr?.message || fbUpdateErr
      );
      return res.status(500).json({
        success: false,
        code: "FIREBASE_PASSWORD_UPDATE_FAILED",
        error: "Could not update your authentication password. Your reset link remains active—please try again.",
      });
    }

    // Atomically mark reset token as used ONLY after Firebase Auth password update succeeded
    const consumed = await store.consumeResetChallenge(cleanToken, nowMs);
    if (!consumed.ok) {
      return res.status(400).json({
        success: false,
        code: "RESET_TOKEN_USED",
        error: "This password reset link has already been used. Please sign in with your new password.",
      });
    }

    console.info(
      `[Password Reset] Firebase Auth password updated and challenge consumed for ${maskEmailForLog(lookup.record.email)}`
    );

    return res.json({
      success: true,
      message: "Your password has been updated successfully. Please sign in with your new password.",
    });
  } catch (error: any) {
    if (error instanceof StorageUnavailableError) {
      return res.status(503).json({
        success: false,
        code: error.code,
        error: error.message,
      });
    }
    console.error("[Reset Password API Error]:", error?.message || error);
    return res.status(500).json({
      success: false,
      error: error.message || "Failed to update password. Please try again.",
    });
  }
});

/**
 * Auth Validation, Disposable Email Exception, Global Phone Uniqueness & Admin Resolution Routes
 */

// Public read of current non-PII domain exception lists so UI validation stays synchronized with Admin config
app.get("/api/auth/email-exceptions", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const cfg = await securityStore.getEmailDomainExceptions();
    return res.json({
      success: true,
      allowedDomains: cfg.allowedDomains,
      extraBlockedDomains: cfg.extraBlockedDomains,
    });
  } catch {
    return res.json({
      success: true,
      allowedDomains: [],
      extraBlockedDomains: [],
    });
  }
});

// Check a single email address against disposable + MX + Admin exception rules (used by Google onboarding & email forms)
app.post("/api/auth/check-email", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        success: false,
        code: "EMAIL_REQUIRED",
        error: "Valid email address is required.",
      });
    }
    const result = await validateEmailWithPolicies(email);
    if (!result.valid) {
      return res.status(400).json({
        success: false,
        code: result.code || "EMAIL_INVALID",
        error: result.error,
        ...(result.errorEn ? { errorEn: result.errorEn } : {}),
        ...(result.errorBn ? { errorBn: result.errorBn } : {}),
      });
    }
    return res.json({
      success: true,
      valid: true,
      normalizedEmail: result.normalizedEmail,
      domain: result.domain,
    });
  } catch (error: any) {
    console.error("[Check Email Error]:", error?.message || error);
    return res.status(500).json({
      success: false,
      code: "EMAIL_CHECK_ERROR",
      error: "Unable to validate email address right now.",
    });
  }
});

// Validate password strength on server (never trims password)
app.post("/api/auth/validate-password", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const { password, email, name, phone } = req.body || {};
    if (typeof password !== "string" || !password) {
      return res.status(400).json({
        success: false,
        code: "PASSWORD_REQUIRED",
        error: "Password is required.",
      });
    }
    const evaluation = evaluatePasswordStrength(password, {
      email: typeof email === "string" ? email : undefined,
      name: typeof name === "string" ? name : undefined,
      phone: typeof phone === "string" ? phone : undefined,
    });
    if (!evaluation.valid) {
      return res.status(400).json({
        success: false,
        code: evaluation.code || "PASSWORD_COMMON_OR_WEAK",
        error: evaluation.error,
        evaluation,
      });
    }
    return res.json({
      success: true,
      valid: true,
      evaluation,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      code: "PASSWORD_CHECK_ERROR",
      error: "Unable to validate password right now.",
    });
  }
});

// Unified preflight registration validator (email policy + password policy + non-enumerating global phone uniqueness)
app.post("/api/auth/validate-registration", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req).catch(() => null);
    const {
      email,
      phone,
      password,
      name,
      checkEmail = true,
      checkPassword = false,
      checkPhone = true,
    } = req.body || {};

    if (checkEmail && typeof email === "string" && email.trim()) {
      const emailCheck = await validateEmailWithPolicies(email);
      if (!emailCheck.valid) {
        return res.status(400).json({
          success: false,
          field: "email",
          code: emailCheck.code || "EMAIL_INVALID",
          error: emailCheck.error,
          ...(emailCheck.errorEn ? { errorEn: emailCheck.errorEn } : {}),
          ...(emailCheck.errorBn ? { errorBn: emailCheck.errorBn } : {}),
        });
      }
    }

    if (checkPassword) {
      if (typeof password !== "string" || !password) {
        return res.status(400).json({
          success: false,
          field: "password",
          code: "PASSWORD_REQUIRED",
          error: "Password is required.",
        });
      }
      const pwEval = evaluatePasswordStrength(password, {
        email: typeof email === "string" ? email : undefined,
        name: typeof name === "string" ? name : undefined,
        phone: typeof phone === "string" ? phone : undefined,
      });
      if (!pwEval.valid) {
        return res.status(400).json({
          success: false,
          field: "password",
          code: pwEval.code || "PASSWORD_COMMON_OR_WEAK",
          error: pwEval.error,
        });
      }
    }

    let normalizedPhone: string | undefined;
    if (checkPhone && typeof phone === "string" && phone.trim()) {
      const phoneNorm = normalizeBdPhoneDetails(phone);
      if (!phoneNorm.valid) {
        return res.status(400).json({
          success: false,
          field: "phone",
          code: "INVALID_PHONE",
          error: phoneNorm.error || "Please enter a valid 11-digit Bangladeshi mobile number.",
        });
      }
      normalizedPhone = phoneNorm.local11;

      const owners = await securityStore.findPhoneOwners(
        phoneNorm.registryKey,
        phoneNorm.queryVariants,
        authCtx?.token
      );
      const conflictOwners = owners.ownerIds.filter((uid) => !authCtx || uid !== authCtx.uid);
      if (conflictOwners.length > 0) {
        return res.status(409).json({
          success: false,
          field: "phone",
          code: "PHONE_ALREADY_IN_USE",
          error: PHONE_CONFLICT_ERROR_MESSAGE,
        });
      }
    }

    return res.json({
      success: true,
      valid: true,
      ...(normalizedPhone ? { normalizedPhone } : {}),
    });
  } catch (error: any) {
    console.error("[Validate Registration Error]:", error?.message || error);
    return res.status(500).json({
      success: false,
      code: "VALIDATION_ERROR",
      error: "Unable to validate registration details right now. Please try again.",
    });
  }
});

// Authenticated atomic phone claim & swap endpoint (used on signup completion, Google onboarding, and profile updates)
app.post("/api/profile/phone", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        error: "Authentication required.",
      });
    }

    const { phone, previousPhone } = req.body || {};
    const phoneNorm = normalizeBdPhoneDetails(typeof phone === "string" ? phone : "");
    if (!phoneNorm.valid) {
      return res.status(400).json({
        success: false,
        code: "INVALID_PHONE",
        error: phoneNorm.error || "Please enter a valid 11-digit Bangladeshi mobile number.",
      });
    }

    const useAtomicAdminPhoneCommit = !deps?.securityStore && isFirebaseAdminConfigured();
    if (useAtomicAdminPhoneCommit) {
      const [regSnap, userSnap] = await Promise.all([
        firestoreGetDoc("phone_registry", phoneNorm.registryKey).catch(() => null),
        firestoreGetDoc("users", authCtx.uid).catch(() => null),
      ]);

      if (regSnap?.data?.uid && String(regSnap.data.uid) !== authCtx.uid) {
        return res.status(409).json({
          success: false,
          code: "PHONE_ALREADY_IN_USE",
          error: PHONE_CONFLICT_ERROR_MESSAGE,
        });
      }

      const userQuery = await firestoreQueryUsersByPhoneVariants(phoneNorm.queryVariants).catch(() => ({
        checked: false,
        records: [] as Array<{ id: string; data: Record<string, any> }>,
      }));
      const queryConflict = userQuery.records.some((r) => {
        if (r.id === authCtx.uid) return false;
        const norm = normalizeBdPhoneDetails(String(r.data?.phone || ""));
        return norm.valid && norm.registryKey === phoneNorm.registryKey;
      });
      if (queryConflict) {
        return res.status(409).json({
          success: false,
          code: "PHONE_ALREADY_IN_USE",
          error: PHONE_CONFLICT_ERROR_MESSAGE,
        });
      }

      const writes: Array<{
        type: "set" | "patch" | "delete";
        path: string[];
        data?: Record<string, any>;
        precondition?: { exists?: boolean; updateTime?: string };
      }> = [
        {
          type: "set",
          path: ["phone_registry", phoneNorm.registryKey],
          data: {
            phone: phoneNorm.local11,
            e164: phoneNorm.e164,
            uid: authCtx.uid,
            updatedAt: new Date(getNow()).toISOString(),
          },
          precondition: regSnap
            ? regSnap.updateTime
              ? { updateTime: regSnap.updateTime }
              : { exists: true }
            : { exists: false },
        },
      ];

      if (userSnap?.data) {
        writes.push({
          type: "patch",
          path: ["users", authCtx.uid],
          data: { phone: phoneNorm.local11 },
          precondition: userSnap.updateTime ? { updateTime: userSnap.updateTime } : { exists: true },
        });
      }

      const prevCandidate = typeof previousPhone === "string" && previousPhone.trim()
        ? previousPhone
        : typeof userSnap?.data?.phone === "string"
        ? userSnap.data.phone
        : "";
      if (prevCandidate) {
        const prevNorm = normalizeBdPhoneDetails(prevCandidate);
        if (prevNorm.valid && prevNorm.registryKey !== phoneNorm.registryKey) {
          const prevReg = await firestoreGetDoc("phone_registry", prevNorm.registryKey).catch(() => null);
          if (prevReg?.data?.uid === authCtx.uid) {
            writes.push({
              type: "delete",
              path: ["phone_registry", prevNorm.registryKey],
              precondition: prevReg.updateTime ? { updateTime: prevReg.updateTime } : { exists: true },
            });
          }
        }
      }

      const commitRes = await firestoreCommitAtomicWrites(writes);
      if (commitRes.conflict) {
        return res.status(409).json({
          success: false,
          code: "PHONE_ALREADY_IN_USE",
          error: PHONE_CONFLICT_ERROR_MESSAGE,
        });
      }
      if (!commitRes.committed) {
        return res.status(500).json({
          success: false,
          code: "PHONE_CLAIM_ERROR",
          error: "Unable to commit phone number update atomically right now.",
        });
      }

      return res.json({
        success: true,
        phone: phoneNorm.local11,
        e164: phoneNorm.e164,
        registryKey: phoneNorm.registryKey,
      });
    }

    const owners = await securityStore.findPhoneOwners(
      phoneNorm.registryKey,
      phoneNorm.queryVariants,
      authCtx.token
    );
    const conflictOwners = owners.ownerIds.filter((uid) => uid !== authCtx.uid);
    if (conflictOwners.length > 0) {
      return res.status(409).json({
        success: false,
        code: "PHONE_ALREADY_IN_USE",
        error: PHONE_CONFLICT_ERROR_MESSAGE,
      });
    }

    const claimOutcome = await securityStore.claimPhoneRegistry(
      phoneNorm.registryKey,
      authCtx.uid,
      phoneNorm.local11,
      authCtx.token
    );

    if (claimOutcome === "conflict") {
      return res.status(409).json({
        success: false,
        code: "PHONE_ALREADY_IN_USE",
        error: PHONE_CONFLICT_ERROR_MESSAGE,
      });
    }

    // Release previous phone claim if user successfully switched to a different number
    if (typeof previousPhone === "string" && previousPhone.trim()) {
      const prevNorm = normalizeBdPhoneDetails(previousPhone);
      if (prevNorm.valid && prevNorm.registryKey !== phoneNorm.registryKey) {
        await securityStore
          .releasePhoneRegistryIfOwner(prevNorm.registryKey, authCtx.uid, authCtx.token)
          .catch(() => {});
      }
    }

    return res.json({
      success: true,
      phone: phoneNorm.local11,
      e164: phoneNorm.e164,
      registryKey: phoneNorm.registryKey,
    });
  } catch (error: any) {
    console.error("[Claim Phone Error]:", error?.message || error);
    return res.status(500).json({
      success: false,
      code: "PHONE_CLAIM_ERROR",
      error: "Unable to verify phone number uniqueness right now. Please try again.",
    });
  }
});

// Admin: Get & Manage Disposable Email Domain Exceptions (Allowlist / Extra Blocklist)
app.get("/api/admin/email-exceptions", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", error: "Admin access required." });
    }
    const cfg = await securityStore.getEmailDomainExceptions();
    return res.json({
      success: true,
      allowedDomains: cfg.allowedDomains,
      extraBlockedDomains: cfg.extraBlockedDomains,
      updatedAt: cfg.updatedAt,
      updatedBy: cfg.updatedBy,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || "Failed to load email domain exceptions.",
    });
  }
});

app.post("/api/admin/email-exceptions", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", error: "Admin access required." });
    }
    const { domain, listType = "allowed" } = req.body || {};
    const cleanDomain = normalizeEmailDomain(typeof domain === "string" ? domain : "");
    if (!cleanDomain || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleanDomain) || cleanDomain.includes("..")) {
      return res.status(400).json({
        success: false,
        code: "INVALID_DOMAIN",
        error: "Please enter a valid domain name (e.g., college.edu.bd or mycompany.com).",
      });
    }

    const currentCfg = await securityStore.getEmailDomainExceptions();
    const allowedSet = new Set(currentCfg.allowedDomains.map(normalizeEmailDomain));
    const blockedSet = new Set(currentCfg.extraBlockedDomains.map(normalizeEmailDomain));

    if (listType === "blocked") {
      allowedSet.delete(cleanDomain);
      blockedSet.add(cleanDomain);
    } else {
      blockedSet.delete(cleanDomain);
      allowedSet.add(cleanDomain);
    }

    const nextCfg: EmailDomainExceptionsConfig = {
      allowedDomains: Array.from(allowedSet).sort(),
      extraBlockedDomains: Array.from(blockedSet).sort(),
      updatedAt: new Date(getNow()).toISOString(),
      updatedBy: adminCtx.email || adminCtx.uid,
    };

    await securityStore.saveEmailDomainExceptions(nextCfg, adminCtx.token);
    return res.json({ success: true, ...nextCfg });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || "Failed to update email domain exceptions.",
    });
  }
});

app.delete("/api/admin/email-exceptions/:type/:domain", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", error: "Admin access required." });
    }
    const listType = req.params.type === "blocked" ? "blocked" : "allowed";
    const cleanDomain = normalizeEmailDomain(req.params.domain || "");
    const currentCfg = await securityStore.getEmailDomainExceptions();

    const nextCfg: EmailDomainExceptionsConfig = {
      allowedDomains:
        listType === "allowed"
          ? currentCfg.allowedDomains.filter((d) => normalizeEmailDomain(d) !== cleanDomain)
          : currentCfg.allowedDomains,
      extraBlockedDomains:
        listType === "blocked"
          ? currentCfg.extraBlockedDomains.filter((d) => normalizeEmailDomain(d) !== cleanDomain)
          : currentCfg.extraBlockedDomains,
      updatedAt: new Date(getNow()).toISOString(),
      updatedBy: adminCtx.email || adminCtx.uid,
    };

    await securityStore.saveEmailDomainExceptions(nextCfg, adminCtx.token);
    return res.json({ success: true, ...nextCfg });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || "Failed to remove email domain exception.",
    });
  }
});

// Admin: Scan and Manually Resolve Pre-Existing Duplicate Phone Numbers (never auto-deletes or auto-blocks)
app.get("/api/admin/duplicate-phones", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", error: "Admin access required." });
    }

    const [allUsers, notes] = await Promise.all([
      securityStore.listAllUsersForAdmin(adminCtx.token),
      securityStore.getPhoneResolutionNotes(adminCtx.token).catch(() => ({} as Record<string, any>)),
    ]);

    const grouped = new Map<
      string,
      {
        registryKey: string;
        canonicalPhone: string;
        accounts: Array<{
          id: string;
          name: string;
          email: string;
          role: string;
          accountType?: string;
          phone: string;
          createdAt?: string;
          isVerified: boolean;
          isBlocked: boolean;
        }>;
      }
    >();

    for (const userDoc of allUsers) {
      const data = userDoc.data || {};
      const norm = normalizeBdPhoneDetails(String(data.phone || ""));
      if (!norm.valid) continue;
      let bucket = grouped.get(norm.registryKey);
      if (!bucket) {
        bucket = {
          registryKey: norm.registryKey,
          canonicalPhone: norm.local11,
          accounts: [],
        };
        grouped.set(norm.registryKey, bucket);
      }
      bucket.accounts.push({
        id: userDoc.id,
        name: String(data.name || "Unnamed User"),
        email: String(data.email || ""),
        role: String(data.role || "student"),
        accountType: data.accountType ? String(data.accountType) : undefined,
        phone: String(data.phone || ""),
        createdAt: data.createdAt ? String(data.createdAt) : undefined,
        isVerified: Boolean(data.isVerified),
        isBlocked: Boolean(data.isBlocked),
      });
    }

    const clusters = Array.from(grouped.values())
      .filter((g) => g.accounts.length > 1)
      .map((g) => {
        const noteEntry = notes[g.registryKey];
        return {
          ...g,
          count: g.accounts.length,
          resolved: Boolean(noteEntry?.resolvedAt),
          resolutionNote: noteEntry?.note || undefined,
          resolvedAt: noteEntry?.resolvedAt || undefined,
          resolvedBy: noteEntry?.resolvedBy || undefined,
          primaryUid: noteEntry?.primaryUid || undefined,
        };
      })
      .sort((a, b) => b.count - a.count);

    return res.json({
      success: true,
      totalScannedUsers: allUsers.length,
      duplicateClusterCount: clusters.length,
      clusters,
    });
  } catch (error: any) {
    console.error("[Admin Duplicate Phones Scan Error]:", error?.message || error);
    return res.status(500).json({
      success: false,
      error: error?.message || "Failed to scan duplicate phone numbers.",
    });
  }
});

app.post("/api/admin/duplicate-phones/resolve", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", error: "Admin access required." });
    }

    const { action, targetUid, newPhone, registryKey, primaryUid, note } = req.body || {};

    if (action === "update_phone") {
      if (!targetUid || typeof targetUid !== "string") {
        return res.status(400).json({ success: false, error: "targetUid is required." });
      }
      const norm = normalizeBdPhoneDetails(typeof newPhone === "string" ? newPhone : "");
      if (!norm.valid) {
        return res.status(400).json({
          success: false,
          code: "INVALID_PHONE",
          error: norm.error || "Please provide a valid 11-digit BD mobile number.",
        });
      }

      const owners = await securityStore.findPhoneOwners(norm.registryKey, norm.queryVariants, adminCtx.token);
      const otherOwners = owners.ownerIds.filter((uid) => uid !== targetUid);
      if (otherOwners.length > 0) {
        return res.status(409).json({
          success: false,
          code: "PHONE_ALREADY_IN_USE",
          error: "Another account already uses that replacement phone number.",
        });
      }

      if (registryKey && typeof registryKey === "string" && registryKey !== norm.registryKey) {
        await securityStore.releasePhoneRegistryIfOwner(registryKey, targetUid, adminCtx.token).catch(() => {});
      }
      if (securityStore.adminSetPhoneRegistryOwner) {
        await securityStore.adminSetPhoneRegistryOwner(norm.registryKey, targetUid, norm.local11, adminCtx.token);
      }
      await securityStore.updateUserPhoneAdmin(targetUid, norm.local11, adminCtx.token);

      return res.json({
        success: true,
        action: "update_phone",
        targetUid,
        phone: norm.local11,
      });
    }

    if (action === "clear_phone") {
      if (!targetUid || typeof targetUid !== "string") {
        return res.status(400).json({ success: false, error: "targetUid is required." });
      }
      if (registryKey && typeof registryKey === "string") {
        await securityStore.releasePhoneRegistryIfOwner(registryKey, targetUid, adminCtx.token).catch(() => {});
      }
      await securityStore.updateUserPhoneAdmin(targetUid, "", adminCtx.token);
      return res.json({
        success: true,
        action: "clear_phone",
        targetUid,
      });
    }

    if (action === "mark_reviewed" || action === "claim_primary") {
      if (!registryKey || typeof registryKey !== "string") {
        return res.status(400).json({ success: false, error: "registryKey is required." });
      }
      const canonical = registryKey.startsWith("8801") ? `0${registryKey.slice(3)}` : registryKey;
      if (primaryUid && typeof primaryUid === "string" && securityStore.adminSetPhoneRegistryOwner) {
        await securityStore.adminSetPhoneRegistryOwner(registryKey, primaryUid, canonical, adminCtx.token);
      }
      const existingNotes = await securityStore.getPhoneResolutionNotes(adminCtx.token).catch(() => ({} as Record<string, any>));
      existingNotes[registryKey] = {
        primaryUid: typeof primaryUid === "string" ? primaryUid : undefined,
        note: typeof note === "string" ? note.trim().slice(0, 500) : "Reviewed manually by Admin",
        resolvedAt: new Date(getNow()).toISOString(),
        resolvedBy: adminCtx.email || adminCtx.uid,
      };
      await securityStore.savePhoneResolutionNotes(existingNotes, adminCtx.token);

      return res.json({
        success: true,
        action,
        registryKey,
        resolution: existingNotes[registryKey],
      });
    }

    return res.status(400).json({
      success: false,
      error: "Unsupported resolution action.",
    });
  } catch (error: any) {
    console.error("[Admin Resolve Duplicate Phone Error]:", error?.message || error);
    return res.status(500).json({
      success: false,
      error: error?.message || "Failed to resolve duplicate phone entry.",
    });
  }
});

/**
 * Brevo Mail API Endpoints
 */
const dispatchedWelcomeEmails = new Set<string>();

app.post("/api/mail/send-welcome", async (req, res) => {
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required to send welcome email." });
    }
    const adminCtx = await requireAdminUser(req);
    const isAdminCaller = Boolean(adminCtx);

    const {
      userId,
      id,
      uid,
      tutorId,
      teacherId,
      email,
      name,
      role,
      accountType,
      studentClass,
      school,
      university,
      course,
      district,
      customMessage,
      profileUrl,
      baseUrl,
      forceSend,
    } = req.body;

    if (!email || typeof email !== "string") {
      return res.status(400).json({ error: "Recipient email is required" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const callerEmail = String(authCtx.email || "").trim().toLowerCase();

    if (!isAdminCaller) {
      if (!callerEmail || normalizedEmail !== callerEmail) {
        return res.status(403).json({
          success: false,
          error: "You can only trigger a welcome email for your own signed-in email address.",
        });
      }
      if (customMessage || forceSend) {
        return res.status(403).json({
          success: false,
          error: "Administrator access required for custom messages or forced welcome resends.",
        });
      }
    }

    let finalUserId = isAdminCaller ? (userId || id || uid || tutorId || teacherId) : authCtx.uid;
    if (isAdminCaller && !finalUserId && normalizedEmail && isFirebaseAdminConfigured()) {
      try {
        const matchedUsers = await firestoreQueryByField("users", "email", normalizedEmail, 1);
        if (matchedUsers[0]?.id) {
          finalUserId = matchedUsers[0].id;
        }
      } catch (e) {}
    }

    const dedupeKey = finalUserId ? `uid:${finalUserId}|email:${normalizedEmail}` : `email:${normalizedEmail}`;
    if (!forceSend && !customMessage && dispatchedWelcomeEmails.has(dedupeKey)) {
      return res.json({
        success: true,
        alreadySent: true,
        message: "Welcome email already dispatched for this account.",
      });
    }

    const isTutor = role === "tutor";
    const computedBaseUrl = sanitizeTrustedAppOrigin(baseUrl);
    const safeProfileUrl = sanitizeSafeActionUrl(profileUrl, computedBaseUrl);
    const computedProfileUrl =
      safeProfileUrl || (finalUserId && isTutor ? `${computedBaseUrl}/teachers/${encodeURIComponent(String(finalUserId))}` : undefined);

    const emailParams = {
      userId: finalUserId,
      email: normalizedEmail,
      name: name || (isTutor ? "Educator" : "Member"),
      role: role || "student",
      accountType,
      studentClass,
      school,
      university,
      course,
      district,
      customMessage: isAdminCaller ? customMessage : undefined,
      profileUrl: computedProfileUrl,
      baseUrl: computedBaseUrl,
    };

    const htmlContent = generateWelcomeEmailHtml(emailParams);
    const textContent = generateWelcomeEmailText(emailParams);

    const subject = isAdminCaller && customMessage
      ? `EduTrack Bangladesh — Account Notice for ${name || "Member"}`
      : `Welcome to EduTrack! | EduTrack Bangladesh`;

    const result = await emailSender({
      toEmail: normalizedEmail,
      toName: name || normalizedEmail,
      subject,
      htmlContent,
      textContent,
    });

    if (result.success && !(isAdminCaller && customMessage)) {
      dispatchedWelcomeEmails.add(dedupeKey);
    }

    res.json(result);
  } catch (error: any) {
    console.error("[Mail Route Error]:", error);
    const msg = error?.message || "Failed to send welcome email via Brevo";
    if (msg.includes("unrecognised IP address") || msg.includes("authorised_ips")) {
      return res.status(200).json({
        success: false,
        isIpError: true,
        error: "Brevo IP Whitelist Restriction Active",
        message: "Brevo Security Notice: Your Brevo API key has IP restrictions enabled. Please go to https://app.brevo.com/security/authorised_ips and disable IP restrictions or authorize server IPs.",
        brevoLink: "https://app.brevo.com/security/authorised_ips"
      });
    }
    res.status(500).json({ error: msg });
  }
});

app.post("/api/mail/send-custom", async (req, res) => {
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required for administrative mail." });
    }
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, error: "Administrator access required." });
    }

    const { 
      userId, 
      id, 
      uid, 
      tutorId, 
      teacherId, 
      toEmail, 
      toName, 
      subject, 
      messageBody, 
      role, 
      accountType,
      district, 
      studentClass, 
      school, 
      university, 
      course, 
      profileUrl, 
      baseUrl 
    } = req.body;
    
    if (!toEmail || !messageBody) {
      return res.status(400).json({ error: "toEmail and messageBody are required" });
    }

    let finalUserId = userId || id || uid || tutorId || teacherId;
    if (!finalUserId && toEmail && isFirebaseAdminConfigured()) {
      try {
        const matchedUsers = await firestoreQueryByField("users", "email", toEmail.toLowerCase(), 1);
        if (matchedUsers[0]?.id) {
          finalUserId = matchedUsers[0].id;
        }
      } catch (e) {}
    }

    const isTutor = role === "tutor";
    const computedBaseUrl = sanitizeTrustedAppOrigin(baseUrl);
    const computedProfileUrl =
      sanitizeSafeActionUrl(profileUrl, computedBaseUrl) ||
      (finalUserId && isTutor ? `${computedBaseUrl}/teachers/${encodeURIComponent(String(finalUserId))}` : undefined);

    const customParams = {
      userId: finalUserId,
      email: toEmail,
      name: toName || toEmail,
      role: role || "student",
      accountType,
      district,
      studentClass,
      school,
      university,
      course,
      customMessage: messageBody,
      profileUrl: computedProfileUrl,
      baseUrl: computedBaseUrl,
    };

    const htmlContent = generateWelcomeEmailHtml(customParams);
    const textContent = generateWelcomeEmailText(customParams);

    const finalSubject = subject || `Message from EduTrack Bangladesh Administration`;

    const result = await emailSender({
      toEmail,
      toName: toName || toEmail,
      subject: finalSubject,
      htmlContent,
      textContent,
    });

    res.json(result);
  } catch (error: any) {
    console.error("[Custom Mail Route Error]:", error);
    const msg = error?.message || "Failed to send email via Brevo";
    if (msg.includes("unrecognised IP address") || msg.includes("authorised_ips")) {
      return res.status(200).json({
        success: false,
        isIpError: true,
        error: "Brevo IP Whitelist Restriction Active",
        message: "Brevo Security Notice: Your Brevo API key has IP restrictions enabled. Please go to https://app.brevo.com/security/authorised_ips and disable IP restrictions or authorize server IPs.",
        brevoLink: "https://app.brevo.com/security/authorised_ips"
      });
    }
    res.status(500).json({ error: msg });
  }
});

// 3. Bulk Promotional & System Update Email Campaign Endpoint
app.post("/api/mail/send-bulk", async (req, res) => {
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required for bulk email campaigns." });
    }
    const adminCtx = await requireAdminUser(req);
    if (!adminCtx) {
      return res.status(403).json({ success: false, error: "Administrator access required." });
    }

    const {
      recipients,
      subject,
      preheader,
      headline,
      messageBody,
      category = "update",
      actionButtonText,
      actionButtonUrl,
      adminEmail = "admin@edutrack.bd",
      campaignName,
      baseUrl = "https://edutrackbd.vercel.app",
    } = req.body;

    if (!Array.isArray(recipients) || recipients.length === 0) {
      return res.status(400).json({ error: "recipients array is required and cannot be empty." });
    }

    if (!subject || !messageBody) {
      return res.status(400).json({ error: "subject and messageBody are required." });
    }

    // Filter and sanitize valid recipient emails (deduplicate by lowercase email)
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const seenEmails = new Set<string>();
    const validRecipients: Array<{
      id?: string;
      email: string;
      name?: string;
      role?: string;
      district?: string;
    }> = [];

    for (const r of recipients) {
      if (!r || !r.email) continue;
      const cleanEmail = String(r.email).trim().toLowerCase();
      if (!emailRegex.test(cleanEmail)) continue;
      if (seenEmails.has(cleanEmail)) continue;
      seenEmails.add(cleanEmail);
      validRecipients.push({
        id: r.id,
        email: cleanEmail,
        name: r.name ? String(r.name).trim() : cleanEmail.split("@")[0],
        role: r.role || "member",
        district: r.district || "",
      });
    }

    if (validRecipients.length === 0) {
      return res.status(400).json({ error: "No valid, deliverable recipient email addresses found." });
    }

    console.log(`[Bulk Mail API] Initiating bulk campaign "${campaignName || subject}" for ${validRecipients.length} target recipients via Brevo...`);

    const results: Array<{
      email: string;
      name?: string;
      status: "sent" | "failed";
      messageId?: string;
      error?: string;
    }> = [];

    let sentCount = 0;
    let failedCount = 0;
    let detectedIpError = false;
    let ipErrorNotice = "";

    // Process in gentle batches of 3 with small throttling delay
    const BATCH_SIZE = 3;
    for (let i = 0; i < validRecipients.length; i += BATCH_SIZE) {
      const batch = validRecipients.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (target) => {
          try {
            const safeBulkBaseUrl = sanitizeTrustedAppOrigin(baseUrl);
            const bulkParams = {
              recipientName: target.name,
              recipientEmail: target.email,
              recipientRole: target.role,
              recipientDistrict: target.district,
              subject,
              preheader,
              headline,
              messageBody,
              category,
              actionButtonText,
              actionButtonUrl: sanitizeSafeActionUrl(actionButtonUrl, safeBulkBaseUrl),
              baseUrl: safeBulkBaseUrl,
            };
            const htmlContent = generateBulkCampaignEmailHtml(bulkParams);
            const textContent = generateBulkCampaignEmailText(bulkParams);

            const sendRes = await emailSender({
              toEmail: target.email,
              toName: target.name || target.email.split("@")[0],
              subject,
              htmlContent,
              textContent,
            });

            if (sendRes.success) {
              sentCount++;
              results.push({
                email: target.email,
                name: target.name,
                status: "sent",
                messageId: sendRes.messageId,
              });
            } else {
              failedCount++;
              if (sendRes.isIpError) {
                detectedIpError = true;
                ipErrorNotice = sendRes.message || "Brevo IP Whitelist restriction active";
              }
              results.push({
                email: target.email,
                name: target.name,
                status: "failed",
                error: sendRes.message || sendRes.error || "Failed to deliver via Brevo",
              });
            }
          } catch (err: any) {
            failedCount++;
            results.push({
              email: target.email,
              name: target.name,
              status: "failed",
              error: err?.message || "Unexpected exception during delivery",
            });
          }
        })
      );

      // Throttling sleep between batches (80ms)
      if (i + BATCH_SIZE < validRecipients.length) {
        await new Promise((resolve) => setTimeout(resolve, 80));
      }
    }

    console.log(`[Bulk Mail API] Campaign complete. Sent: ${sentCount}, Failed: ${failedCount}, Total: ${validRecipients.length}`);

    return res.json({
      success: sentCount > 0 || !detectedIpError,
      total: validRecipients.length,
      sentCount,
      failedCount,
      results,
      isIpError: detectedIpError,
      brevoLink: detectedIpError ? "https://app.brevo.com/security/authorised_ips" : undefined,
      message: detectedIpError 
        ? `Brevo Security Notice: Your Brevo API key has IP restrictions enabled. Sent ${sentCount}/${validRecipients.length}. Go to https://app.brevo.com/security/authorised_ips to authorize server IPs.`
        : `Dispatched campaign to ${sentCount} recipients (${failedCount} failed).`,
    });
  } catch (error: any) {
    console.error("[Bulk Mail API Exception]:", error);
    return res.status(500).json({ error: error?.message || "Internal server error during bulk mail dispatch." });
  }
});

const WORKFLOW_EVENT_TYPES = new Set<WorkflowNotificationEventType>([
  "tutor_request_created",
  "tuition_application_received",
  "tutor_shortlisted",
  "request_accepted",
  "request_declined",
  "trial_scheduled",
  "trial_rescheduled",
  "trial_confirmed",
  "trial_cancelled",
  "tuition_confirmed",
  "booking_cancelled",
  "schedule_changed",
  "tuition_alert_digest",
]);

function formatServerDhakaDateTime(isoOrDate: unknown): string {
  if (typeof isoOrDate !== "string" || !isoOrDate.trim()) return "";
  const parsed = new Date(isoOrDate.trim());
  if (Number.isNaN(parsed.getTime())) return String(isoOrDate).trim();
  const datePart = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
  const timePart = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Dhaka",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parsed);
  return `${datePart} at ${timePart} (BDT)`;
}

function toSafeEventDocId(rawKey: string): string {
  const hash = crypto.createHash("sha256").update(rawKey).digest("hex").slice(0, 32);
  return `evt_${hash}`;
}

const localNotificationEventLocks = new Map<string, number>();

function createDefaultWorkflowStore(getNowFn: () => number): WorkflowNotificationStore {
  return {
    getSessionDoc: async (sessionId, callerIdToken) => {
      const snap = await firestoreGetDocWithToken("sessions", sessionId, callerIdToken);
      return snap?.data ? { id: sessionId, ...snap.data } : null;
    },
    getTuitionDoc: async (tuitionId, callerIdToken) => {
      const primary = await firestoreGetDocWithToken("tuitions", tuitionId, callerIdToken);
      const base = primary?.data ? { id: tuitionId, ...primary.data } : null;
      const docData = base || ((await firestoreGetDocWithToken("tuition_posts", tuitionId, callerIdToken))?.data
        ? { id: tuitionId, ...(await firestoreGetDocWithToken("tuition_posts", tuitionId, callerIdToken))!.data }
        : null);
      if (!docData) return null;
      const subApps = await firestoreListSubcollectionWithToken("tuitions", tuitionId, "applications", callerIdToken).catch(() => []);
      if (subApps.length > 0) {
        const legacyApps = Array.isArray((docData as any).applications) ? (docData as any).applications : [];
        const byTutor = new Map<string, any>();
        for (const la of legacyApps) {
          if (la?.tutorId) byTutor.set(String(la.tutorId), la);
        }
        for (const sa of subApps) {
          byTutor.set(String(sa.data?.tutorId || sa.id), { ...sa.data, id: sa.id });
        }
        (docData as any).applications = Array.from(byTutor.values());
      }
      return docData;
    },
    getUserDoc: async (userId, callerIdToken) => {
      const snap = await firestoreGetDocWithToken("users", userId, callerIdToken);
      return snap?.data ? { id: userId, ...snap.data } : null;
    },
    claimIdempotencyKey: async (eventKey, metadata, callerIdToken) => {
      const nowMs = getNowFn();
      // Prune stale local locks older than 24 hours
      for (const [k, ts] of localNotificationEventLocks.entries()) {
        if (nowMs - ts > 24 * 60 * 60 * 1000) {
          localNotificationEventLocks.delete(k);
        }
      }
      const docId = toSafeEventDocId(eventKey);
      if (localNotificationEventLocks.has(docId)) {
        return "already_exists";
      }
      localNotificationEventLocks.set(docId, nowMs);

      const firestoreClaim = await firestoreCreateDocIfAbsentWithToken(
        "notification_events",
        docId,
        {
          id: docId,
          eventKey: eventKey.slice(0, 200),
          eventType: String(metadata.eventType || "workflow"),
          actorId: String(metadata.actorId || ""),
          recipientId: String(metadata.recipientId || ""),
          status: "pending",
          createdAt: new Date(nowMs).toISOString(),
        },
        callerIdToken
      );

      if (firestoreClaim.alreadyExists) {
        return "already_exists";
      }
      return "claimed";
    },
    updateEventStatus: async (eventKey, status, details, callerIdToken) => {
      const docId = toSafeEventDocId(eventKey);
      await firestorePatchDocWithToken(
        "notification_events",
        docId,
        {
          status,
          updatedAt: new Date(getNowFn()).toISOString(),
          ...(details?.messageId ? { messageId: String(details.messageId) } : {}),
        },
        callerIdToken
      );
    },
  };
}

async function sendEmailWithBoundedRetry(
  sender: EmailSender,
  payload: {
    toEmail: string;
    toName?: string;
    subject: string;
    htmlContent: string;
    textContent?: string;
  }
) {
  let lastResult = await sender(payload);
  if (lastResult.success || lastResult.isIpError || lastResult.isKeyError) {
    return lastResult;
  }
  if (lastResult.isNetworkError || (lastResult as any).code === "EMAIL_PROVIDER_ERROR") {
    await new Promise((r) => setTimeout(r, 150));
    lastResult = await sender(payload);
  }
  return lastResult;
}

app.post("/api/notifications/workflow", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        error: "Authentication required to dispatch workflow notifications.",
      });
    }

    const {
      eventType,
      sessionId,
      tuitionId,
      targetTutorId,
      idempotencyKey,
      summaryNote,
      scheduleIso,
      baseUrl,
    } = req.body || {};

    if (!eventType || !WORKFLOW_EVENT_TYPES.has(eventType)) {
      return res.status(400).json({
        success: false,
        code: "INVALID_EVENT_TYPE",
        error: "Unsupported workflow notification event type.",
      });
    }

    const cleanSessionId = typeof sessionId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(sessionId.trim())
      ? sessionId.trim()
      : "";
    const cleanTuitionId = typeof tuitionId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(tuitionId.trim())
      ? tuitionId.trim()
      : "";

    if (!cleanSessionId && !cleanTuitionId) {
      return res.status(400).json({
        success: false,
        code: "CONTEXT_REQUIRED",
        error: "A valid sessionId or tuitionId is required.",
      });
    }

    const workflowStore = deps?.notificationStore || createDefaultWorkflowStore(getNow);
    const sessionDoc = cleanSessionId
      ? await workflowStore.getSessionDoc(cleanSessionId, authCtx.token)
      : null;
    const tuitionDoc = cleanTuitionId
      ? await workflowStore.getTuitionDoc(cleanTuitionId, authCtx.token)
      : null;

    if (cleanSessionId && !sessionDoc) {
      return res.status(404).json({
        success: false,
        code: "SESSION_NOT_FOUND",
        error: "Referenced session could not be found.",
      });
    }
    if (cleanTuitionId && !tuitionDoc) {
      return res.status(404).json({
        success: false,
        code: "TUITION_NOT_FOUND",
        error: "Referenced tuition circular could not be found.",
      });
    }

    let derivedRecipientId = "";
    let authorized = false;

    if (sessionDoc) {
      const studentId = String(sessionDoc.studentId || "");
      const tutorId = String(sessionDoc.tutorId || "");
      if (authCtx.uid === studentId) {
        authorized = true;
        derivedRecipientId = tutorId;
      } else if (authCtx.uid === tutorId) {
        authorized = true;
        derivedRecipientId = studentId;
      }
    } else if (tuitionDoc) {
      const ownerStudentId = String(tuitionDoc.studentId || tuitionDoc.userId || "");
      const applications: any[] = Array.isArray(tuitionDoc.applications) ? tuitionDoc.applications : [];

      if (eventType === "tuition_application_received") {
        const isApplicantTutor = applications.some((app) => String(app?.tutorId || "") === authCtx.uid);
        if (isApplicantTutor && ownerStudentId && authCtx.uid !== ownerStudentId) {
          authorized = true;
          derivedRecipientId = ownerStudentId;
        }
      } else if (authCtx.uid === ownerStudentId) {
        const cleanTargetTutor = typeof targetTutorId === "string" ? targetTutorId.trim() : "";
        const applicantMatch = applications.find((app) => String(app?.tutorId || "") === cleanTargetTutor);
        const selectedTutorId = String(tuitionDoc.selectedTutorId || "");
        if (cleanTargetTutor && (applicantMatch || cleanTargetTutor === selectedTutorId)) {
          authorized = true;
          derivedRecipientId = cleanTargetTutor;
        }
      } else {
        const isApplicantTutor = applications.some((app) => String(app?.tutorId || "") === authCtx.uid);
        const tutorMutableEvents = new Set<WorkflowNotificationEventType>([
          "trial_confirmed",
          "trial_rescheduled",
          "trial_cancelled",
          "schedule_changed",
        ]);
        if (isApplicantTutor && ownerStudentId && tutorMutableEvents.has(eventType)) {
          authorized = true;
          derivedRecipientId = ownerStudentId;
        }
      }
    }

    if (!authorized || !derivedRecipientId) {
      return res.status(403).json({
        success: false,
        code: "FORBIDDEN",
        error: "You are not authorized to dispatch notifications for this record.",
      });
    }

    const [actorUser, recipientUser] = await Promise.all([
      workflowStore.getUserDoc(authCtx.uid, authCtx.token).catch(() => null),
      workflowStore.getUserDoc(derivedRecipientId, authCtx.token).catch(() => null),
    ]);

    const tutorVerificationProtectedEvents = new Set<WorkflowNotificationEventType>([
      "tuition_application_received",
      "tutor_request_created",
      "trial_scheduled",
    ]);
    if (
      actorUser?.role === "tutor" &&
      tutorVerificationProtectedEvents.has(eventType) &&
      (!actorUser.isVerified || actorUser.isBlocked)
    ) {
      return res.status(403).json({
        success: false,
        code: "TUTOR_VERIFICATION_REQUIRED",
        error: "Verification Pending — আপনার প্রোফাইল অ্যাডমিন যাচাই করছেন। অনুগ্রহ করে অপেক্ষা করুন।",
      });
    }

    const recipientEmail = String(recipientUser?.email || "").trim().toLowerCase();
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return res.status(200).json({
        success: false,
        dispatched: false,
        status: "skipped",
        code: "RECIPIENT_EMAIL_UNAVAILABLE",
      });
    }

    if (recipientUser?.notificationPreferences?.emailAlertsEnabled === false) {
      return res.status(200).json({
        success: true,
        dispatched: false,
        status: "skipped",
        code: "RECIPIENT_ALERTS_DISABLED",
      });
    }

    const rawEventKey =
      typeof idempotencyKey === "string" && idempotencyKey.trim()
        ? `${authCtx.uid}:${eventType}:${idempotencyKey.trim()}`
        : `${eventType}:${cleanSessionId || cleanTuitionId}:${authCtx.uid}:${derivedRecipientId}`;

    const claimResult = await workflowStore.claimIdempotencyKey(
      rawEventKey,
      {
        eventType,
        actorId: authCtx.uid,
        recipientId: derivedRecipientId,
        sessionId: cleanSessionId || undefined,
        tuitionId: cleanTuitionId || undefined,
      },
      authCtx.token
    );

    if (claimResult === "already_exists") {
      return res.status(200).json({
        success: true,
        dispatched: false,
        alreadySent: true,
        status: "already_sent",
      });
    }

    const applications: any[] = Array.isArray(tuitionDoc?.applications) ? tuitionDoc.applications : [];
    const relevantApp =
      applications.find((a) => a?.tutorId === authCtx.uid || a?.tutorId === derivedRecipientId) || null;

    const actorName = String(actorUser?.name || (tuitionDoc && authCtx.uid === tuitionDoc.studentId ? tuitionDoc.studentName : "") || "EduTrack Member");
    const actorInstitution =
      actorUser?.role === "tutor"
        ? String(actorUser?.university || relevantApp?.tutorInstitution || "")
        : undefined;

    const areaDistrictLabel = [
      tuitionDoc?.area || (actorUser?.role === "student" ? actorUser?.area : undefined),
      tuitionDoc?.district || actorUser?.district,
    ]
      .filter(Boolean)
      .filter((v, idx, arr) => arr.indexOf(v) === idx)
      .join(", ");

    const rawSchedule = scheduleIso || sessionDoc?.scheduledTime || relevantApp?.trialDate || "";
    const scheduleLabel = rawSchedule ? formatServerDhakaDateTime(rawSchedule) : "";

    const rawProposedRate = relevantApp?.proposedRate || tuitionDoc?.salary;
    const proposedSalaryLabel =
      rawProposedRate && Number(rawProposedRate) > 0
        ? `BDT ${Number(rawProposedRate).toLocaleString("en-US")}/month`
        : undefined;

    const safeOrigin = sanitizeTrustedAppOrigin(baseUrl);

    const emailParams = {
      eventType: eventType as WorkflowNotificationEventType,
      recipientEmail,
      recipientName: String(recipientUser?.name || "Member"),
      actorName,
      actorInstitution,
      tuitionTitle: tuitionDoc?.title ? String(tuitionDoc.title) : undefined,
      subjectLabel: String(sessionDoc?.subject || tuitionDoc?.subject || ""),
      classLabel: String(
        tuitionDoc?.studentClass || (actorUser?.role === "student" ? actorUser?.studentClass : "") || ""
      ) || undefined,
      areaDistrictLabel: areaDistrictLabel || undefined,
      scheduleLabel: scheduleLabel || undefined,
      proposedSalaryLabel,
      summaryNote: redactSensitiveContactText(
        typeof summaryNote === "string" && summaryNote.trim()
          ? summaryNote
          : relevantApp?.message || sessionDoc?.note || ""
      ),
      actionUrl: `${safeOrigin}/dashboard`,
      baseUrl: safeOrigin,
    };

    const htmlContent = generateWorkflowNotificationEmailHtml(emailParams);
    const { subject, textContent } = generateWorkflowNotificationEmailText(emailParams);

    const sendRes = await sendEmailWithBoundedRetry(emailSender, {
      toEmail: recipientEmail,
      toName: String(recipientUser?.name || "Member"),
      subject,
      htmlContent,
      textContent,
    });

    if (workflowStore.updateEventStatus) {
      await workflowStore
        .updateEventStatus(
          rawEventKey,
          sendRes.success ? "sent" : "failed",
          { messageId: sendRes.messageId },
          authCtx.token
        )
        .catch(() => {});
    }

    if (!sendRes.success) {
      return res.status(200).json({
        success: false,
        dispatched: false,
        status: "failed",
        code: (sendRes as any).code || "EMAIL_DELIVERY_FAILED",
        message: "Workflow saved, but transactional email delivery encountered an error.",
      });
    }

    return res.status(200).json({
      success: true,
      dispatched: true,
      status: "sent",
      messageId: sendRes.messageId || undefined,
      simulated: Boolean(sendRes.simulated),
    });
  } catch (error: any) {
    console.error("[Workflow Notification Route Error]:", error?.message || error);
    return res.status(200).json({
      success: false,
      dispatched: false,
      status: "failed",
      code: "WORKFLOW_NOTIFICATION_ERROR",
      message: "Could not dispatch transactional email notification right now.",
    });
  }
});

app.post("/api/notifications/tuition-alert", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({
        success: false,
        code: "UNAUTHORIZED",
        error: "Authentication required.",
      });
    }

    const { tuitionId, recipientTutorIds } = req.body || {};
    const cleanTuitionId = typeof tuitionId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(tuitionId.trim())
      ? tuitionId.trim()
      : "";
    if (!cleanTuitionId || !Array.isArray(recipientTutorIds) || recipientTutorIds.length === 0) {
      return res.status(400).json({
        success: false,
        code: "INVALID_ALERT_PAYLOAD",
        error: "Valid tuitionId and recipientTutorIds are required.",
      });
    }

    const workflowStore = deps?.notificationStore || createDefaultWorkflowStore(getNow);
    const tuitionDoc = await workflowStore.getTuitionDoc(cleanTuitionId, authCtx.token);
    if (!tuitionDoc) {
      return res.status(404).json({ success: false, code: "TUITION_NOT_FOUND", error: "Tuition not found." });
    }
    const ownerStudentId = String(tuitionDoc.studentId || tuitionDoc.userId || "");
    if (ownerStudentId !== authCtx.uid) {
      return res.status(403).json({ success: false, code: "FORBIDDEN", error: "Only post owner may trigger alerts." });
    }

    const uniqueTutorIds = Array.from(
      new Set(
        recipientTutorIds
          .map((id: unknown) => String(id || "").trim())
          .filter((id) => /^[a-zA-Z0-9_-]{1,128}$/.test(id) && id !== authCtx.uid)
      )
    ).slice(0, 12);

    let notifiedCount = 0;
    let skippedCount = 0;

    for (const tutorId of uniqueTutorIds) {
      const tutorDoc = await workflowStore.getUserDoc(tutorId, authCtx.token).catch(() => null);
      if (
        !tutorDoc ||
        tutorDoc.role !== "tutor" ||
        !tutorDoc.isVerified ||
        tutorDoc.isBlocked ||
        (typeof tutorDoc.profileCompletionPercentage === "number" && tutorDoc.profileCompletionPercentage < 100)
      ) {
        skippedCount++;
        continue;
      }
      const freq = tutorDoc.notificationPreferences?.tuitionAlertFrequency || "instant";
      const enabled = tutorDoc.notificationPreferences?.emailAlertsEnabled !== false;
      if (!enabled || freq === "off" || freq === "daily_digest") {
        skippedCount++;
        continue;
      }
      const tutorEmail = String(tutorDoc.email || "").trim().toLowerCase();
      if (!tutorEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tutorEmail)) {
        skippedCount++;
        continue;
      }

      const eventKey = `tuition_alert:${cleanTuitionId}:${tutorId}`;
      const claimed = await workflowStore.claimIdempotencyKey(
        eventKey,
        {
          eventType: "tuition_alert_digest",
          actorId: authCtx.uid,
          recipientId: tutorId,
          tuitionId: cleanTuitionId,
        },
        authCtx.token
      );
      if (claimed === "already_exists") {
        skippedCount++;
        continue;
      }

      const areaDistrictLabel = [tuitionDoc.area, tuitionDoc.district].filter(Boolean).join(", ");
      const emailParams = {
        eventType: "tuition_alert_digest" as const,
        recipientEmail: tutorEmail,
        recipientName: String(tutorDoc.name || "Tutor"),
        tuitionTitle: tuitionDoc.title ? String(tuitionDoc.title) : undefined,
        subjectLabel: String(tuitionDoc.subject || ""),
        classLabel: tuitionDoc.studentClass ? String(tuitionDoc.studentClass) : undefined,
        areaDistrictLabel: areaDistrictLabel || undefined,
        proposedSalaryLabel: tuitionDoc.salary ? `BDT ${Number(tuitionDoc.salary).toLocaleString("en-US")}/month` : undefined,
        actionUrl: "https://edutrackbd.vercel.app/dashboard",
        baseUrl: "https://edutrackbd.vercel.app",
      };

      const htmlContent = generateWorkflowNotificationEmailHtml(emailParams);
      const { subject, textContent } = generateWorkflowNotificationEmailText(emailParams);

      const sendRes = await sendEmailWithBoundedRetry(emailSender, {
        toEmail: tutorEmail,
        toName: String(tutorDoc.name || "Tutor"),
        subject,
        htmlContent,
        textContent,
      });

      if (sendRes.success) {
        notifiedCount++;
      } else {
        skippedCount++;
      }
    }

    return res.status(200).json({
      success: true,
      notifiedCount,
      skippedCount,
    });
  } catch (error: any) {
    console.error("[Tuition Alert Route Error]:", error?.message || error);
    return res.status(200).json({
      success: false,
      notifiedCount: 0,
      skippedCount: 0,
    });
  }
});

/**
 * Atomic Tutor Withdrawal Endpoint
 * - Enforces verified email, tutor role, non-blocked status, min BDT 500, and balance >= amount
 * - Atomically deducts user balance + records `lastWithdrawalId` + creates `withdrawals/{id}`
 */
app.post("/api/withdrawals/request", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, code: "UNAUTHORIZED", error: "Authentication required." });
    }
    if (!isEmailVerifiedOrSuperAdmin(authCtx)) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        error: "Please verify your email address before requesting a withdrawal.",
      });
    }

    const { amount, paymentMethod, bKashNumber } = req.body || {};
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount < 500 || numAmount > 1_000_000) {
      return res.status(400).json({ success: false, error: "Minimum withdrawal amount is ৳500." });
    }
    const cleanMethod = String(paymentMethod || "").trim().toLowerCase();
    if (!["bkash", "nagad", "rocket", "bank"].includes(cleanMethod)) {
      return res.status(400).json({ success: false, error: "Invalid payment method." });
    }
    const cleanAccount = String(bKashNumber || "").trim().slice(0, 64);
    if (!cleanAccount) {
      return res.status(400).json({ success: false, error: "Destination account number is required." });
    }

    const tutorSnap = isFirebaseAdminConfigured()
      ? await firestoreGetDoc("users", authCtx.uid).catch(() => null)
      : await firestoreGetDocWithToken("users", authCtx.uid, authCtx.token).catch(() => null);
    if (!tutorSnap?.data) {
      return res.status(404).json({ success: false, error: "Tutor account not found." });
    }
    if (tutorSnap.data.role !== "tutor" || tutorSnap.data.isBlocked === true) {
      return res.status(403).json({ success: false, error: "Only active tutors may request withdrawals." });
    }

    const currentBalance = Number(tutorSnap.data.balance || 0);
    if (currentBalance < numAmount) {
      return res.status(409).json({ success: false, error: "Insufficient balance for this request." });
    }

    const newBalance = currentBalance - numAmount;
    const withdrawalId = `with_${getNow()}_${crypto.randomBytes(3).toString("hex")}`;
    const withdrawalRecord = {
      id: withdrawalId,
      tutorId: authCtx.uid,
      tutorName: String(tutorSnap.data.name || "Tutor").trim().slice(0, 128),
      amount: numAmount,
      paymentMethod: cleanMethod,
      bKashNumber: cleanAccount,
      status: "pending",
      timestamp: new Date(getNow()).toISOString(),
    };

    const commitRes = await firestoreCommitAtomicWrites(
      [
        {
          type: "patch",
          path: ["users", authCtx.uid],
          data: {
            balance: newBalance,
            lastWithdrawalId: withdrawalId,
          },
          precondition: tutorSnap.updateTime ? { updateTime: tutorSnap.updateTime } : { exists: true },
        },
        {
          type: "set",
          path: ["withdrawals", withdrawalId],
          data: withdrawalRecord,
          precondition: { exists: false },
        },
      ],
      authCtx.token
    );

    if (commitRes.conflict) {
      return res.status(409).json({ success: false, error: "Balance changed concurrently. Please retry." });
    }
    if (!commitRes.committed) {
      return res.status(500).json({ success: false, error: "Unable to process withdrawal request right now." });
    }

    return res.status(200).json({
      success: true,
      id: withdrawalId,
      balance: newBalance,
      withdrawal: withdrawalRecord,
    });
  } catch (error: any) {
    console.error("[Withdrawal Request API Error]:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to process withdrawal request." });
  }
});

/**
 * Relationship-Verified In-App Notification Dispatch
 * - Prevents arbitrary cross-user notification spoofing/spam
 */
app.post("/api/notifications/dispatch-in-app", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    if (!isEmailVerifiedOrSuperAdmin(authCtx)) {
      return res.status(403).json({ success: false, error: "Verified email required." });
    }

    const { userId, title, message, type = "info" } = req.body || {};
    const targetUid = String(userId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
      return res.status(400).json({ success: false, error: "Valid recipient userId is required." });
    }

    const cleanTitle = redactPublicFreeText(String(title || "").trim(), 140);
    const cleanMessage = redactPublicFreeText(String(message || "").trim(), 1000);
    const cleanType = ["info", "success", "warning", "error"].includes(String(type)) ? String(type) : "info";
    if (!cleanTitle || !cleanMessage) {
      return res.status(400).json({ success: false, error: "Notification title and message are required." });
    }

    const adminCtx = await requireAdminUser(req);
    let allowed = Boolean(adminCtx || targetUid === authCtx.uid);

    if (!allowed) {
      const targetUserSnap = isFirebaseAdminConfigured()
        ? await firestoreGetDoc("users", targetUid).catch(() => null)
        : null;
      if (targetUserSnap?.data?.role === "admin") {
        // Users may send operational alerts to platform Admins (e.g. withdrawal/verification alerts)
        allowed = true;
      }
    }

    if (!allowed) {
      const [asStudentSessions, asTutorSessions, msgThreads] = await Promise.all([
        firestoreQueryByFieldWithToken("sessions", "studentId", authCtx.uid, authCtx.token, 100).catch(() => []),
        firestoreQueryByFieldWithToken("sessions", "tutorId", authCtx.uid, authCtx.token, 100).catch(() => []),
        firestoreQueryArrayContainsWithToken("messages", "participants", authCtx.uid, authCtx.token, 100).catch(() => []),
      ]);
      const sharesSession =
        asStudentSessions.some((s) => s.data?.tutorId === targetUid) ||
        asTutorSessions.some((s) => s.data?.studentId === targetUid);
      const sharesMessages = msgThreads.some(
        (m) => Array.isArray(m.data?.participants) && m.data.participants.includes(targetUid)
      );
      if (sharesSession || sharesMessages) {
        allowed = true;
      } else {
        const [ownedTuitions, myApps] = await Promise.all([
          firestoreQueryByFieldWithToken("tuitions", "studentId", authCtx.uid, authCtx.token, 50).catch(() => []),
          firestoreQueryApplicationsForTutor(authCtx.uid, authCtx.token, 50).catch(() => []),
        ]);
        for (const t of ownedTuitions) {
          const appDoc = await firestoreGetSubdoc("tuitions", t.id, "applications", targetUid, authCtx.token).catch(() => null);
          if (appDoc?.data) {
            allowed = true;
            break;
          }
        }
        if (!allowed && myApps.length > 0 && isFirebaseAdminConfigured()) {
          for (const a of myApps) {
            const tDoc = await firestoreGetDoc("tuitions", a.tuitionId).catch(() => null);
            if (tDoc?.data?.studentId === targetUid) {
              allowed = true;
              break;
            }
          }
        }
      }
    }

    if (!allowed) {
      return res.status(403).json({
        success: false,
        error: "You do not have an active EduTrack relationship with this user.",
      });
    }

    const notifId = `notif_${getNow()}_${crypto.randomBytes(2).toString("hex")}`;
    const payload = {
      id: notifId,
      userId: targetUid,
      senderId: authCtx.uid,
      title: cleanTitle,
      message: cleanMessage,
      type: cleanType,
      isRead: false,
      timestamp: new Date(getNow()).toISOString(),
    };
    if (isFirebaseAdminConfigured()) {
      await firestoreSetDoc("notifications", notifId, payload);
    } else {
      await firestoreSetDocWithToken("notifications", notifId, payload, authCtx.token);
    }

    return res.status(200).json({ success: true, id: notifId });
  } catch (error: any) {
    console.error("[Dispatch In-App Notification Error]:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to send notification." });
  }
});

/**
 * Abuse & Harassment Reporting Endpoint -> `abuse_reports/{reportId}`
 */
app.post("/api/messages/report", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    if (!isEmailVerifiedOrSuperAdmin(authCtx)) {
      return res.status(403).json({ success: false, error: "Verified email required." });
    }

    const { reportedUserId, messageId, reason, details } = req.body || {};
    const targetUid = String(reportedUserId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid) || targetUid === authCtx.uid) {
      return res.status(400).json({ success: false, error: "Valid target user is required." });
    }
    const cleanReason = String(reason || "").trim().slice(0, 500);
    if (!cleanReason) {
      return res.status(400).json({ success: false, error: "Please provide a reason for reporting." });
    }

    const reportId = `rep_${getNow()}_${crypto.randomBytes(3).toString("hex")}`;
    const reportDoc = {
      id: reportId,
      reporterId: authCtx.uid,
      reportedUserId: targetUid,
      ...(typeof messageId === "string" && messageId.trim() ? { messageId: messageId.trim().slice(0, 128) } : {}),
      reason: cleanReason,
      ...(typeof details === "string" && details.trim() ? { details: details.trim().slice(0, 1000) } : {}),
      status: "open",
      createdAt: new Date(getNow()).toISOString(),
    };

    if (isFirebaseAdminConfigured()) {
      await firestoreSetDoc("abuse_reports", reportId, reportDoc);
    } else {
      await firestoreSetDocWithToken("abuse_reports", reportId, reportDoc, authCtx.token);
    }

    return res.status(200).json({ success: true, reportId });
  } catch (error: any) {
    console.error("[Report Abuse API Error]:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to submit abuse report." });
  }
});

/**
 * Authorized Peers Endpoint for Authenticated Users (Replaces client-side `/users` full-collection scan)
 * - Unlocks contact/photo/GPS ONLY when confirmed/eligible session exists
 */
app.get("/api/users/peers", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    if (!isFirebaseAdminConfigured()) {
      return res.status(200).json({ success: true, peers: [] });
    }

    const [asStudentSessions, asTutorSessions, msgThreads, ownedTuitions, myApps] = await Promise.all([
      firestoreQueryByField("sessions", "studentId", authCtx.uid, 120).catch(() => []),
      firestoreQueryByField("sessions", "tutorId", authCtx.uid, 120).catch(() => []),
      firestoreQueryArrayContainsWithToken("messages", "participants", authCtx.uid, undefined, 120).catch(() => []),
      firestoreQueryByField("tuitions", "studentId", authCtx.uid, 60).catch(() => []),
      firestoreQueryApplicationsForTutor(authCtx.uid, undefined, 80).catch(() => []),
    ]);

    const peerAccess = new Map<string, { includeContact: boolean; includeLiveLocation: boolean }>();
    const grantAccess = (peerId: string, contact: boolean, liveLoc: boolean) => {
      if (!peerId || peerId === authCtx.uid) return;
      const prev = peerAccess.get(peerId) || { includeContact: false, includeLiveLocation: false };
      peerAccess.set(peerId, {
        includeContact: prev.includeContact || contact,
        includeLiveLocation: prev.includeLiveLocation || liveLoc,
      });
    };

    const CONFIRMED_STATES = new Set(["scheduled", "active", "completed"]);
    const LIVE_STATES = new Set(["scheduled", "active"]);

    for (const s of [...asStudentSessions, ...asTutorSessions]) {
      const st = String(s.data?.status || "").toLowerCase();
      const confirmed = CONFIRMED_STATES.has(st);
      const live = LIVE_STATES.has(st);
      const otherId = s.data?.studentId === authCtx.uid ? s.data?.tutorId : s.data?.studentId;
      if (otherId) grantAccess(String(otherId), confirmed, live);
    }

    for (const m of msgThreads) {
      const participants = Array.isArray(m.data?.participants) ? m.data.participants : [];
      for (const p of participants) {
        if (typeof p === "string" && p !== authCtx.uid) {
          grantAccess(p, false, false);
        }
      }
    }

    for (const t of ownedTuitions) {
      const subApps = await firestoreListSubcollectionWithToken("tuitions", t.id, "applications").catch(() => []);
      for (const appDoc of subApps) {
        const tid = String(appDoc.data?.tutorId || appDoc.id || "");
        const st = String(appDoc.data?.status || "").toLowerCase();
        if (tid) grantAccess(tid, st === "hired", false);
      }
    }

    for (const appDoc of myApps) {
      const tSnap = await firestoreGetDoc("tuitions", appDoc.tuitionId).catch(() => null);
      const sid = String(tSnap?.data?.studentId || "");
      const st = String(appDoc.data?.status || "").toLowerCase();
      if (sid) grantAccess(sid, st === "hired", false);
    }

    const peerIds = Array.from(peerAccess.keys()).slice(0, 120);
    const peers: Array<Record<string, any>> = [];
    await Promise.all(
      peerIds.map(async (peerId) => {
        const userSnap = await firestoreGetDoc("users", peerId).catch(() => null);
        if (!userSnap?.data) return;
        const access = peerAccess.get(peerId)!;
        const projected = pickAuthorizedPeerFields(
          { ...userSnap.data, id: peerId },
          {
            includeContact: access.includeContact,
            includeLiveLocation: access.includeLiveLocation,
          }
        );
        if (projected) peers.push(projected);
      })
    );

    return res.status(200).json({ success: true, peers });
  } catch (error: any) {
    console.error("[Authorized Peers API Error]:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to load authorized peers." });
  }
});

/**
 * Trusted Session Rating & Public Review Sync Endpoint
 */
app.post("/api/sessions/:sessionId/rate", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    if (!isEmailVerifiedOrSuperAdmin(authCtx)) {
      return res.status(403).json({ success: false, error: "Verified email required to submit a review." });
    }

    const sessionId = String(req.params.sessionId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sessionId)) {
      return res.status(400).json({ success: false, error: "Invalid session identifier." });
    }

    const { rating, feedback } = req.body || {};
    const numRating = Number(rating);
    if (!Number.isFinite(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({ success: false, error: "Rating must be between 1 and 5." });
    }
    const cleanFeedback = redactPublicFreeText(typeof feedback === "string" ? feedback : "", 600);

    const sessionSnap = isFirebaseAdminConfigured()
      ? await firestoreGetDoc("sessions", sessionId).catch(() => null)
      : await firestoreGetDocWithToken("sessions", sessionId, authCtx.token).catch(() => null);
    if (!sessionSnap?.data) {
      return res.status(404).json({ success: false, error: "Session not found." });
    }
    if (sessionSnap.data.studentId !== authCtx.uid) {
      return res.status(403).json({ success: false, error: "Only the session student/guardian may submit a rating." });
    }
    if (sessionSnap.data.isRated === true || Number(sessionSnap.data.rating) > 0) {
      return res.status(409).json({ success: false, error: "This session has already been rated." });
    }

    const nowIso = new Date(getNow()).toISOString();
    const sessionPatch = {
      rating: Math.round(numRating * 10) / 10,
      feedback: cleanFeedback,
      isRated: true,
      ratedAt: nowIso,
    };

    if (isFirebaseAdminConfigured()) {
      await firestorePatchDocWithToken("sessions", sessionId, sessionPatch);
    } else {
      await firestorePatchDocWithToken("sessions", sessionId, sessionPatch, authCtx.token);
    }

    const tutorId = String(sessionSnap.data.tutorId || "").trim();
    if (tutorId && isFirebaseAdminConfigured()) {
      const tutorSessions = await firestoreQueryByField("sessions", "tutorId", tutorId, 300).catch(() => []);
      const rated = tutorSessions.filter((s) => Number(s.data?.rating) > 0);
      const totalRatings = rated.length;
      const ratingSum = rated.reduce((sum, s) => sum + Number(s.data.rating || 0), 0);
      const avgRating = totalRatings > 0 ? Number((ratingSum / totalRatings).toFixed(1)) : Number(sessionPatch.rating);

      const tutorSnap = await firestoreGetDoc("users", tutorId).catch(() => null);
      if (tutorSnap?.data) {
        await firestorePatchDocWithToken("users", tutorId, { rating: avgRating, ratingSum, totalRatings }).catch(() => {});
        await syncPublicTutorProjectionServer(tutorId, {
          ...tutorSnap.data,
          rating: avgRating,
          ratingSum,
          totalRatings,
        }).catch(() => {});
      }

      const studentSnap = await firestoreGetDoc("users", authCtx.uid).catch(() => null);
      const cleanReview = sanitizePublicReview(
        {
          ...sessionSnap.data,
          ...sessionPatch,
          studentName: studentSnap?.data?.name || sessionSnap.data.studentName || "Verified Student",
          createdAt: nowIso,
        },
        sessionId
      );
      if (cleanReview) {
        await firestoreSetDoc("public_reviews", sessionId, cleanReview).catch(() => {});
      }
    }

    return res.status(200).json({ success: true, ...sessionPatch });
  } catch (error: any) {
    console.error("[Rate Session API Error]:", error?.message || error);
    return res.status(500).json({ success: false, error: "Failed to save session rating." });
  }
});

/**
 * Server-Side Referrer Lookup Endpoint (Prevents non-admin `/users` full-collection scan)
 */
app.post("/api/referrals/resolve-referrer", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  try {
    const authCtx = await requireAuthenticatedUser(req);
    if (!authCtx) {
      return res.status(401).json({ success: false, error: "Authentication required." });
    }
    const cleanCode = String(req.body?.referralCode || "").trim();
    if (!cleanCode || cleanCode.length > 64) {
      return res.status(400).json({ success: false, found: false, error: "Invalid referral code." });
    }
    if (!isFirebaseAdminConfigured()) {
      return res.status(200).json({ success: true, found: false });
    }

    const byCode = await firestoreQueryByField("users", "referralCode", cleanCode, 1).catch(() => []);
    let matched = byCode[0];
    if (!matched) {
      const upper = await firestoreQueryByField("users", "referralCode", cleanCode.toUpperCase(), 1).catch(() => []);
      matched = upper[0];
    }
    if (!matched && /^[a-zA-Z0-9_-]{4,128}$/.test(cleanCode)) {
      const direct = await firestoreGetDoc("users", cleanCode).catch(() => null);
      if (direct?.data) matched = { id: cleanCode, data: direct.data };
    }

    if (!matched || matched.id === authCtx.uid) {
      return res.status(200).json({ success: true, found: false });
    }

    return res.status(200).json({
      success: true,
      found: true,
      referrer: {
        id: matched.id,
        name: String(matched.data?.name || "EduTrack Member").trim().slice(0, 64),
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, found: false, error: "Unable to resolve referral code." });
  }
});

  app.all("/api/*", (req, res) => {
    res.status(404).json({
      success: false,
      code: "API_NOT_FOUND",
      error: "API Route Not Found",
      path: req.path,
    });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      return next(err);
    }
    if (err?.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        success: false,
        code: "FILE_TOO_LARGE",
        error: "Uploaded file exceeds the maximum allowed size limit (10MB).",
      });
    }
    if (err instanceof SyntaxError && "body" in err) {
      return res.status(400).json({
        success: false,
        code: "INVALID_JSON",
        error: "Malformed JSON request payload.",
      });
    }
    console.error("[API Unhandled Error]:", err?.message || err);
    return res.status(500).json({
      success: false,
      code: "INTERNAL_SERVER_ERROR",
      error: "An unexpected server error occurred. Please try again.",
    });
  });

  return app;
}

export const app = createApp();
export default app;
