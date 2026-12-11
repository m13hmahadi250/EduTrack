# EduTrack Bangladesh — Technical Architecture & Developer Reference

This document provides detailed developer documentation kept separate from the main [README.md](../README.md), including the project directory layout, backend API routes, and environment configuration reference.

---

## Repository Structure

```text
EduTrack/
├── api/                         # Express API & Vercel serverless entrypoints
│   ├── app.ts                   # Core REST routes (auth, storage, media proxy, mail, notifications, AI)
│   ├── authStore.ts             # Stateless HMAC & hashed OTP / password-reset token store
│   ├── chatbotConfig.ts         # AI assistant guardrails, PII redaction, and role prompts
│   ├── config.ts                # Runtime environment and Firebase config resolution
│   ├── firebaseAdmin.ts         # Firebase ID token and Firestore authorization helpers
│   ├── index.ts                 # Vercel Serverless Function handler
│   ├── mailService.ts           # Brevo email client and bilingual transactional templates
│   └── sitemap.ts               # Dynamic XML sitemap generator
├── shared/                      # Isomorphic domain logic shared across frontend, API, and tests
│   ├── adminPreview.ts          # Admin read-only role preview guards and synthetic profiles
│   ├── availabilityUtils.ts     # Weekly schedule normalization and slot overlap checks
│   ├── matching.ts              # Explainable tutor-student and circular matching logic
│   ├── profileCompletion.ts     # Profile completion and verification access control rules
│   ├── tuitionLifecycle.ts      # Asia/Dhaka (UTC+6) trial scheduling and tuition lifecycle engine
│   ├── tutorListing.ts          # Public tutor visibility and 64-district search normalization
│   └── tutorPrivacy.ts          # Contact and private photo visibility controls
├── src/
│   ├── components/              # Modular UI components (Marketplace, Map, Calendar, Chat, Modals)
│   │   └── admin/               # Admin modules (Verification Lightbox, Manual Verify, Role Preview, Bulk Mail)
│   ├── pages/                   # Public pages, Auth flows, Directory, and Dashboard Router
│   │   └── dashboard/           # StudentDashboard, TutorDashboard, and AdminDashboard
│   ├── firebase.ts              # Client Firebase SDK initialization
│   └── store.ts                 # Zustand state with real-time Firestore listeners and write guards
├── scripts/                     # Build-time utilities (static sitemap generation)
├── tests/                       # Automated unit, business logic, security, and API tests
├── firestore.rules              # Role-based Cloud Firestore security rules
├── firestore.indexes.json       # Composite Firestore query indexes
├── server.ts                    # Local full-stack Express + Vite development server
└── vercel.json                  # Vercel build, cache headers, and SPA/API rewrite configuration
```

---

## Runtime & Deployment Model

- **Local Development (`npm run dev`):** Runs `tsx server.ts`, mounting the Express API (`/api/*`) alongside Vite middleware on port `3000`.
- **Production (`Vercel`):** Runs `npm run build` (`tsx scripts/generate-sitemap.ts && vite build`) to output the static SPA and PWA assets to `dist/`, while routing `/api/*` and `/sitemap.xml` to the Express serverless entrypoint at `api/index.ts`.

---

## Backend API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health and runtime configuration readiness probe |
| `GET` | `/api/sitemap.xml` | Dynamic SEO sitemap for public pages, tutors, and circulars |
| `POST` | `/api/auth/send-otp` | Generates and emails a 6-digit CSPRNG verification OTP |
| `POST` | `/api/auth/verify-otp` | Verifies OTP and issues a signed verification token |
| `POST` | `/api/auth/forgot-password` | Sends a privacy-safe password reset email |
| `GET` | `/api/auth/verify-reset-token` | Validates a hashed password reset token |
| `POST` | `/api/auth/reset-password` | Completes password update and invalidates the token |
| `POST` | `/api/storage/upload` | Server-validated media upload to Cloudflare R2 (`sharp` WebP optimization) |
| `POST` | `/api/storage/presign` | Generates a validated presigned upload URL for Cloudflare R2 |
| `GET` | `/api/media/tutor-photo/:tutorId` | Privacy-aware tutor profile photo delivery |
| `GET` | `/api/media/verification-doc/:tutorId/:docKind` | Authorized owner/admin verification document proxy |
| `POST` | `/api/notifications/workflow` | Authenticated tuition lifecycle workflow email notifications |
| `POST` | `/api/notifications/tuition-alert` | Frequency-filtered tuition circular alerts for matching tutors |
| `POST` | `/api/mail/send-welcome` | Onboarding welcome email dispatch |
| `POST` | `/api/mail/send-custom` | Admin-only targeted email dispatch |
| `POST` | `/api/mail/send-bulk` | Admin-only bulk email campaign dispatch |
| `GET` | `/api/ai/health` | AI assistant service readiness probe |
| `POST` | `/api/ai/chat`, `/api/groq/chat` | Rate-limited EduTrack AI Assistant proxy routes |

---

## Environment Variables Reference

Copy `.env.example` to `.env.local` for local development or configure variables in your deployment provider's project settings. Never commit real secrets or service account credentials.

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `APP_URL` | Server | Public application URL (e.g., `https://edutrackbd.vercel.app`) |
| `BREVO_API_KEY` | Server | Brevo REST API key for transactional email delivery |
| `BREVO_SENDER_EMAIL` | Server | Verified sender email address for outbound emails |
| `BREVO_SENDER_NAME` | Server | Display name for outbound emails (`EduTrack Bangladesh`) |
| `R2_ACCESS_KEY_ID` | Server | Cloudflare R2 S3-compatible access key ID |
| `R2_SECRET_ACCESS_KEY` | Server | Cloudflare R2 S3-compatible secret access key |
| `R2_BUCKET_NAME` | Server | Cloudflare R2 bucket name |
| `R2_ENDPOINT` | Server | Cloudflare R2 endpoint URL |
| `R2_PUBLIC_URL` | Server | Public CDN domain for non-sensitive assets |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Server (Optional) | Optional Firebase Admin JSON (stateless HMAC OTP operates without it) |
| `OTP_HMAC_SECRET` | Server (Optional) | Optional dedicated HMAC signing secret for OTP tokens |
| `GROQ_API_KEY` | Server (Optional) | Optional Groq API key for the EduTrack AI Assistant |
| `GEMINI_API_KEY` | Server (Optional) | Optional Gemini API key for server-side AI helpers |
| `VITE_CARTO_API_KEY` | Client (Optional) | Optional Carto basemap key for Leaflet map styling |

---

## Verification Commands

```bash
# TypeScript static type check
npm run lint

# Run automated unit, business logic, security, and API tests
npx tsx tests/edutrack.test.ts

# Generate sitemap and build production bundle
npm run build
```
