/**
 * Idempotent Public Projections & Legacy Data Sanitization Backfill Script
 *
 * Usage:
 *   npx tsx scripts/backfill-public-projections.ts --dry-run
 *   npx tsx scripts/backfill-public-projections.ts --limit=200
 *
 * Requires FIREBASE_SERVICE_ACCOUNT_KEY (or Google ADC) when running live writes.
 */
import "dotenv/config";
import {
  isFirebaseAdminConfigured,
  firestoreListCollectionWithToken,
  firestoreSetDoc,
  firestoreDeleteDocWithToken,
  firestoreSetSubdocWithToken,
  firestoreListSubcollectionWithToken,
} from "../api/firebaseAdmin";
import {
  pickPublicTutorFields,
  pickPublicTuitionFields,
  sanitizePublicReview,
  sanitizeLegacyReviewRecord,
  redactPublicFreeText,
} from "../shared/tutorPrivacy";

interface BackfillStats {
  dryRun: boolean;
  tutorsSynced: number;
  tutorsRemoved: number;
  reviewsSynced: number;
  legacyReviewsSanitized: number;
  tuitionsSynced: number;
  applicationsMigrated: number;
}

function parseCliArgs(argv: string[]) {
  const dryRun = argv.includes("--dry-run");
  const limitArg = argv.find((a) => a.startsWith("--limit="));
  const rawLimit = limitArg ? Number(limitArg.split("=")[1]) : 1000;
  const maxDocs = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(5000, Math.floor(rawLimit)) : 1000;
  return { dryRun, maxDocs };
}

async function runBackfill(): Promise<BackfillStats> {
  const { dryRun, maxDocs } = parseCliArgs(process.argv.slice(2));
  const stats: BackfillStats = {
    dryRun,
    tutorsSynced: 0,
    tutorsRemoved: 0,
    reviewsSynced: 0,
    legacyReviewsSanitized: 0,
    tuitionsSynced: 0,
    applicationsMigrated: 0,
  };

  if (!isFirebaseAdminConfigured()) {
    console.error(
      "[Backfill] FIREBASE_SERVICE_ACCOUNT_KEY is not configured in environment. Aborting safely without touching production."
    );
    process.exitCode = 1;
    return stats;
  }

  console.log(`[Backfill] Starting idempotent projection backfill (dryRun=${dryRun}, limit=${maxDocs})`);

  // 1. Backfill `public_tutors` from `users`
  const [usersDocs, existingPublicTutors] = await Promise.all([
    firestoreListCollectionWithToken("users", undefined, maxDocs),
    firestoreListCollectionWithToken("public_tutors", undefined, maxDocs).catch(() => []),
  ]);

  const activeTutorIds = new Set<string>();
  for (const userDoc of usersDocs) {
    const u = userDoc.data || {};
    const shouldPublish = u.role === "tutor" && u.isVerified === true && u.isBlocked !== true;
    if (!shouldPublish) continue;
    activeTutorIds.add(userDoc.id);
    const projection = pickPublicTutorFields({ ...u, id: userDoc.id }, userDoc.id);
    if (projection) {
      if (!dryRun) {
        await firestoreSetDoc("public_tutors", userDoc.id, projection);
      }
      stats.tutorsSynced++;
    }
  }

  for (const pubTutor of existingPublicTutors) {
    if (!activeTutorIds.has(pubTutor.id)) {
      if (!dryRun) {
        await firestoreDeleteDocWithToken("public_tutors", pubTutor.id);
      }
      stats.tutorsRemoved++;
    }
  }

  // 2. Backfill `public_reviews` from rated `sessions`
  const sessionDocs = await firestoreListCollectionWithToken("sessions", undefined, maxDocs).catch(() => []);
  for (const sess of sessionDocs) {
    const s = sess.data || {};
    if (typeof s.rating !== "number" || s.rating <= 0) continue;
    const sanitized = sanitizePublicReview({ ...s, id: sess.id }, sess.id);
    if (sanitized) {
      if (!dryRun) {
        await firestoreSetDoc("public_reviews", sess.id, sanitized);
      }
      stats.reviewsSynced++;
    }
  }

  // 3. Sanitize legacy `reviews` docs (strip avatars/PII, redact free text, anonymize author names)
  const legacyReviews = await firestoreListCollectionWithToken("reviews", undefined, maxDocs).catch(() => []);
  for (const rev of legacyReviews) {
    const sanitized = sanitizeLegacyReviewRecord({ ...rev.data, id: rev.id }, rev.id);
    if (sanitized) {
      if (!dryRun) {
        await firestoreSetDoc("reviews", rev.id, sanitized);
      }
      stats.legacyReviewsSanitized++;
    }
  }

  // 4. Backfill `public_tuitions` & migrate legacy inline `applications` array into subcollection
  const tuitionDocs = await firestoreListCollectionWithToken("tuitions", undefined, maxDocs).catch(() => []);
  for (const tDoc of tuitionDocs) {
    const t = tDoc.data || {};
    const existingSubApps = await firestoreListSubcollectionWithToken("tuitions", tDoc.id, "applications").catch(() => []);
    const existingAppIds = new Set(existingSubApps.map((a) => a.id));

    const legacyApps = Array.isArray(t.applications) ? t.applications : [];
    for (const appItem of legacyApps) {
      const tutorId = String(appItem?.tutorId || "").trim();
      if (!tutorId || existingAppIds.has(tutorId)) continue;
      const nowIso = new Date().toISOString();
      const subDoc: Record<string, any> = {
        id: tutorId,
        tuitionId: tDoc.id,
        tutorId,
        tutorName: String(appItem.tutorName || "Verified Tutor").trim().slice(0, 128),
        tutorAvatar: "",
        tutorInstitution: String(appItem.tutorInstitution || "").trim().slice(0, 160),
        tutorSubjects: Array.isArray(appItem.tutorSubjects) ? appItem.tutorSubjects.slice(0, 12) : [],
        tutorExperience: String(appItem.tutorExperience || "").trim().slice(0, 120),
        tutorIsVerified: Boolean(appItem.tutorIsVerified),
        message: redactPublicFreeText(appItem.message || "", 600),
        proposedRate: Number(appItem.proposedRate || t.salary || 0),
        status: String(appItem.status || "submitted"),
        appliedAt: String(appItem.appliedAt || appItem.createdAt || nowIso),
        createdAt: String(appItem.createdAt || appItem.appliedAt || nowIso),
      };
      if (!dryRun) {
        await firestoreSetSubdocWithToken("tuitions", tDoc.id, "applications", tutorId, subDoc);
      }
      existingAppIds.add(tutorId);
      stats.applicationsMigrated++;
    }

    const projection = pickPublicTuitionFields(
      {
        ...t,
        id: tDoc.id,
        applicationCount: Math.max(
          Number(t.applicationCount || 0),
          existingAppIds.size
        ),
      },
      tDoc.id
    );
    if (projection) {
      if (!dryRun) {
        await firestoreSetDoc("public_tuitions", tDoc.id, projection);
      }
      stats.tuitionsSynced++;
    }
  }

  console.log("[Backfill] Completed summary:", JSON.stringify(stats));
  return stats;
}

runBackfill().catch((err) => {
  console.error("[Backfill] Failed:", err?.message || err);
  process.exitCode = 1;
});
