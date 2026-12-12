# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 10

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Direct User Profile Access | `firestore.rules` | 167 | Private user fields and PII were at risk of unauthorized listing or reading without owner/admin isolation. | High | Fixed | Restricted `/users/{userId}` `get` strictly to `isOwner(userId) || isAdmin()`, `list` strictly to `isAdmin()`, and enforced strict field allowlists blocking sensitive mutations. |
| Public Tutor Directory Projection | `shared/tutorPrivacy.ts` | 409 | Public directory entries required strict field sanitization to guarantee contact details, NID numbers, financial balances, and private URLs never leak. | High | Fixed | Enforced `pickPublicTutorFields` and strict `isValidPublicTutor` allowlist rules on `/public_tutors/{tutorId}`, verified via `firestore.rules` deployment. |
| Tuition Circular & Application Isolation | `firestore.rules` | 918 | `/tuitions` and `/tuition_posts` previously exposed applicant lists and student/guardian identifiers in publicly readable documents. | High | Fixed | Locked `/tuitions` and `/tuition_posts` reads to owners/admins, isolated applications into `/tuitions/{tuitionId}/applications/{tutorId}`, and moved public listings to sanitized `/public_tuitions`. |
| Session & Schedule Privacy | `firestore.rules` | 486 | Rated `/sessions` documents could expose student/tutor identifiers and schedule times publicly. | High | Fixed | Removed public read access from `/sessions` and created sanitized `/public_reviews/{reviewId}` stripping `studentId`, `studentAvatar`, and schedule timestamps. |
| Unverified Email Bypass | `firestore.rules`, `storage.rules`, `api/app.ts` | 30, 9, 951 | Super-admin checks and authenticated writes could trust accounts or token emails without verified email status. | High | Fixed | Required `email_verified == true` in `isVerifiedEmail()`, `isSuperAdmin()`, Storage rules, and backend `requireAdminUser` / `isEmailVerifiedOrSuperAdmin` guards. |
| Cross-User & Balance Tampering | `firestore.rules` | 194, 583 | Unchecked owner updates could alter tutor balances, verification flags, roles, or disconnected ratings. | High | Fixed | Locked privileged fields (`role`, `isVerified`, `isBlocked`, `rating`, `totalRatings`) on `/users` and tied balance decreases atomically to validated `/withdrawals` documents. |
| Cross-User Notification Spoofing | `firestore.rules` | 730 | Any signed-in user could potentially forge notifications addressed to arbitrary users. | Medium | Fixed | Restricted `/notifications` client creation to own notifications (`userId == request.auth.uid`) or Admin, moving cross-user alerts to trusted server routes. |
| Global Phone Number Uniqueness | `firestore.rules`, `api/app.ts` | 347, 176 | Same normalized Bangladeshi phone number could be claimed across multiple roles/accounts. | Medium | Fixed | Enforced normalized `phone_registry/{8801...}` ownership locks (`exists` / `existsAfter`) paired with backend signup checks. |
| Password Policy Enforcement | `shared/passwordPolicy.ts`, `api/app.ts` | 1 | Weak/short passwords (e.g., `abcd1234`) were previously accepted across signup and password resets. | Medium | Fixed | Standardized 15–128 character policy with passphrase support and common/personal password rejection across client UI and backend endpoints. |
| Legacy Projection Backfill & Hosting Deploy | `scripts/backfill-public-projections.ts`, `api/app.ts` | — | Live `public_tuitions` / `public_reviews` projections remain empty until server backfill runs with admin credentials, and production Vercel API still serves pre-redeploy code (`HTTP 503` on `/api/public/tutors`), plus 23 advisories in `npm audit --omit=dev`. | Medium | Needs Follow-Up | Created idempotent backfill script (`--dry-run` / `--limit`) ready for execution with `FIREBASE_SERVICE_ACCOUNT_KEY`; redeploy updated codebase to Vercel and schedule dependency upgrades. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| CORS & Security Headers | `api/app.ts`, `vercel.json` | Restricts cross-origin requests to trusted EduTrack origins and sets HSTS, `nosniff`, `Referrer-Policy`, and `Permissions-Policy`. |
| SSRF Protection & Signed Media | `api/app.ts` | Rejects private/metadata IPs (`169.254.169.254`, localhost, RFC1918) and requires verified user/session authorization before serving verification documents or tutor photos. |
| Cloud Storage Access | `storage.rules` | Enforces default deny, requires `email_verified == true` and non-blocked status for uploads, and confines NID/academic/homework paths by owner UID. |
| Automated Security Regression Suite | `tests/edutrack.test.ts` | 123 automated unit and integration tests (`npx tsx tests/edutrack.test.ts`) verify rules constraints, sanitizers, password rules, phone registry, and API auth guards. |

---

## PoC Verification

### Unauthenticated Direct Firestore Access to Private User Records
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Owner Authorization on `/users` |
| Impact | High |
| Affected File | `firestore.rules:167` |
| Test Scenario | `GET /v1/projects/edutrackbd-233/databases/ai-studio-e4374c71-7f99-4902-8bb2-6b72aca112de/documents/users/PU65zgyQjTghrnf4RoGNU72RLDX2` and `POST :runQuery` on `users` without auth |

#### How It Was Fixed
Removed all public read branches from `/users/{userId}` so `get` is strictly limited to `isOwner(userId) || isAdmin()` and `list` is restricted to `isAdmin()`. Public tutor browsing now queries `/public_tutors/{tutorId}`, which strictly forbids PII keys.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated REST `GET` or `runQuery` targets `/users/PU65zgyQjTghrnf4RoGNU72RLDX2` or `/users` | Enters `/users/{userId}` rule matcher |
| 2 | `firestore.rules:167-168` checks `isOwner(userId) \|\| isAdmin()` / `isAdmin()` | Evaluates `false` (`request.auth == null`) |
| 3 | Live production REST probe verified after `DeployRules` | **Handled Safely (`HTTP 403`)** |

#### Conclusion
**Fix Verified** - Direct Firestore REST reads and queries against `/users` and individual user IDs are denied (`HTTP 403`) while filtered `public_tutors` (`isVerified == true`) returns only non-sensitive directory attributes.

---

### Tuition Circular, Application & Session PII Exposure
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unrestricted Public Collection Reads |
| Impact | High |
| Affected File | `firestore.rules:486`, `firestore.rules:918`, `firestore.rules:960` |
| Test Scenario | Unauthenticated `POST :runQuery` on `tuitions`, `tuition_posts`, and `sessions` (`rating > 0`) |

#### How It Was Fixed
Locked `/tuitions`, `/tuition_posts`, and `/sessions` to owners, participating students/tutors, and admins. Public tuition discovery now uses `/public_tuitions` (`studentId`, `studentName`, `applications`, and `selectedTutorId` forbidden) while applications live in `/tuitions/{tuitionId}/applications/{tutorId}`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `runQuery` requests `tuitions`, `tuition_posts`, or `sessions` (`rating > 0`) | Enters collection rules |
| 2 | Rule requires `isAdmin()` or authenticated owner/participant UID | Fails auth check |
| 3 | Live production REST probe returns `HTTP 403` for `tuitions`, `tuition_posts`, and `sessions` while `public_tuitions` & `public_reviews` evaluate safely (`HTTP 200`) | **Handled Safely (`HTTP 403` / Sanitized `200`)** |

#### Conclusion
**Fix Verified** - Private student names, applicant details, and session schedule timestamps cannot be listed or queried directly through Firestore.

---

### Unverified Email Spoofing on Super-Admin & Privileged Endpoints
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unverified Token Claim Acceptance |
| Impact | High |
| Affected File | `firestore.rules:30`, `storage.rules:9`, `api/app.ts:951` |
| Test Scenario | Token carrying an admin email or user UID with `email_verified: false` attempting admin API calls or Firestore writes |

#### How It Was Fixed
Updated `isSuperAdmin()`, `isVerifiedEmail()`, `storage.rules` `isVerifiedUser()`, and `api/app.ts` `requireAdminUser()` / `isEmailVerifiedOrSuperAdmin()` so privileged and write operations require `email_verified == true`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed request arrives with `emailVerified: false` at `requireAdminUser` or Firestore rule | Auth context unpacked (`api/app.ts:986`) |
| 2 | Guard checks `!authCtx.emailVerified` (`api/app.ts:987`) and `request.auth.token.get('email_verified', false) == true` (`firestore.rules:31-37`) | Rejects before checking allowlist email |
| 3 | Request rejected (`403 EMAIL_NOT_VERIFIED` / `PERMISSION_DENIED`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Unverified email tokens cannot escalate to admin access or write Firestore/Storage data even if matching a privileged email address.

---

### Weak Password Acceptance Across Registration & Reset Flows
#### Summary
| Field | Value |
|---|---|
| Issue Type | Weak Credential Validation |
| Impact | Medium |
| Affected File | `shared/passwordPolicy.ts:1`, `api/app.ts` |
| Test Scenario | `POST /api/auth/reset-password` with `"short"` or `"abcd1234abcd1234"` |

#### How It Was Fixed
Standardized a 15–128 character password policy allowing multi-word passphrases and rejecting common/sequential/personal passwords in both client components and backend endpoints.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Password submission hits `evaluatePasswordStrength` in client UI or `/api/auth/reset-password` | Enters policy evaluator |
| 2 | Checks length (`15..128`), sequential/common dictionary, and personal context overlap | Returns `PASSWORD_TOO_SHORT` or `PASSWORD_COMMON_OR_WEAK` |
| 3 | Backend returns HTTP `400` without altering user password; verified by unit/integration tests | **Handled Safely (`400`)** |

#### Conclusion
**Fix Verified** - Weak and short passwords are rejected across both frontend forms and server reset handlers while preserving passphrase usability.
