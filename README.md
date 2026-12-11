<div align="center">

# EduTrack Bangladesh

**Verified Home Tutor Marketplace & End-to-End Tuition Management Platform for Bangladesh**

[![Live Production](https://img.shields.io/badge/Live%20Platform-edutrackbd.vercel.app-0F4C81?style=for-the-badge&logo=vercel&logoColor=white)](https://edutrackbd.vercel.app/)
[![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-DD2C00?style=for-the-badge&logo=firebase&logoColor=white)](https://firebase.google.com/)
[![PWA Ready](https://img.shields.io/badge/PWA-Installable-10B981?style=for-the-badge&logo=pwa&logoColor=white)](https://edutrackbd.vercel.app/)

[Live Website](https://edutrackbd.vercel.app/) · [How It Works](https://edutrackbd.vercel.app/how-it-works) · [FAQ](https://edutrackbd.vercel.app/faq) · [WhatsApp Support](https://wa.me/message/AV6U6EXLFGRPJ1)

</div>

---

## Table of Contents

- [Overview](#overview)
- [Core Features](#core-features)
- [Role-Based Capabilities](#role-based-capabilities)
- [Tech Stack](#tech-stack)
- [Architecture & Project Structure](#architecture--project-structure)
- [Security & Privacy](#security--privacy)
- [API Reference](#api-reference)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Testing & Build Scripts](#testing--build-scripts)
- [Vercel Deployment](#vercel-deployment)
- [Support & Contact](#support--contact)

---

## Overview

**EduTrack Bangladesh** is a full-stack web platform and Progressive Web App (PWA) designed specifically for Bangladesh's home and online tutoring ecosystem. It bridges the gap between **Students**, **Parents/Guardians**, **Verified Tutors**, and **Platform Administrators** by combining a trust-first tutor marketplace with real-time class tracking, safety monitoring, and transparent payment workflows.

Built with a bilingual **English & Bangla** experience, adaptive **Light & Dark themes**, and zero-configuration **Vercel** serverless deployment, EduTrack Bangladesh replaces fragmented tutoring groups with a structured, accountable, and secure educational platform.

---

## Core Features

### 1. Trust-First Tutor Verification System
- **One-Document Verification:** Tutors verify their identity by submitting either a **National ID (NID)** or a **College/University Student ID** — reviewed and approved by platform administrators.
- **Authorized Manual Admin Verification:** Supports verified administrative overrides for tutors whose identity and credentials have been independently verified, granting identical verified privileges without false document claims.
- **Immutable Audit Trail:** Every manual approval or verification revocation is recorded in an admin-only audit log with administrator details, reason, and timestamp.
- **Zero Auto-Verification:** Document uploads never auto-approve accounts; blocked or unverified accounts are automatically excluded from public listings and marketplace actions.

### 2. Tuition Marketplace & Explainable Matching
- **Smart Tutor Discovery:** Search verified tutors across all **64 districts of Bangladesh** with district alias support, subject filters, class range matching, budget filtering, and availability overlap.
- **Tuition Circulars & Applications:** Students and guardians publish structured tuition posts; verified tutors apply with real-time status tracking (`Applied`, `Shortlisted`, `Trial Scheduled`, `Confirmed`, `Completed`).
- **Explainable Matching:** Transparent, plain-language match reasons based on district/area, subjects, class level, schedule compatibility, and salary expectations — no opaque black-box scores.
- **Bangladesh-Timezone Trial Scheduling:** Structured trial class booking normalized to `Asia/Dhaka` (`UTC+6`) with conflict detection and privacy protection until confirmation.

### 3. Live GPS Safety & Geolocation Intelligence
- **Real-Time Safe-Transit Tracking:** Interactive **Leaflet** maps with routing and live location tracking during active home tutoring sessions so guardians have peace of mind.
- **Regional Demand Heatmap:** Visualizes tuition demand hotspots across Bangladesh to help tutors identify high-opportunity areas.
- **District & Subject SEO Directory:** Dedicated directory landing pages and dynamic XML sitemaps for organic search discovery across major cities and subjects.

### 4. End-to-End Academic & Financial Management
- **Class Logs & Interactive Calendar:** Track scheduled, completed, and missed tutoring classes with visual monthly calendars and attendance history.
- **Homework & Deadline Management:** Assign homework with file attachments, track submission statuses, and receive automatic deadline reminders.
- **Weekly Availability Planner:** Tutors configure recurring teaching slots in an interactive calendar synced directly with student booking requests.
- **bKash Payment & Withdrawal Flow:** Structured tuition fee records, bKash checkout workflow, tutor earnings overview, withdrawal requests, and downloadable **PDF invoices/reports** (`jsPDF`).
- **Ratings, Reviews & Referrals:** Verified session-based tutor ratings, trust badges, and a built-in referral rewards system.

### 5. Bilingual UX, PWA & Platform Polish
- **Adaptive Theme & Motion:** Smooth Light/Dark theme switching without flash, subtle layered ambient backgrounds, and responsive mobile-first layouts.
- **Quick Start Guided Tour:** Tailored 4-step interactive onboarding walkthrough for Students, Guardians, and Tutors on first login.
- **Smart Profile Completion Gate:** Clear bilingual guidance showing remaining profile requirements with instant real-time unlocking upon completion.
- **Real-Time Messaging & Notifications:** Direct in-app chat between matched users, live unread indicators, toast alerts, and configurable email workflow notifications.
- **Context-Aware AI Study & Platform Assistant:** Built-in bilingual chat assistant answering platform workflow, verification, and academic questions.
- **PWA & Offline Resilience:** Installable on Android, iOS, and desktop with service worker caching and offline connection indicators.
- **Always-Available WhatsApp Support:** Direct one-tap WhatsApp support embedded across authentication flows for immediate onboarding assistance.

---

## Role-Based Capabilities

| Role | Key Capabilities |
| :--- | :--- |
| **Student** | Browse verified tutors, post tuition circulars, schedule trial classes, track live sessions & class logs, submit homework, chat with tutors, manage payments, and leave reviews. |
| **Guardian / Parent** | Manage one or more student profiles, monitor tutor arrival via live GPS tracking, review attendance calendars and homework progress, approve trial sessions, and manage tuition payments. |
| **Tutor** | Build a verified academic profile, set weekly teaching availability, apply to tuition circulars, receive tuition email alerts, log classes, assign homework, track earnings/withdrawals, and earn verification badges. |
| **Administrator** | Review verification documents in a secure full-screen lightbox, approve/reject/manually verify or revoke tutors with audit logging, manage user directory & geolocation map, inspect session audits, send targeted/bulk emails & broadcasts, monitor platform analytics, and switch into **Read-Only Role Preview** (`Student`, `Guardian`, `Verified/Unverified Tutor`). |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.8, Vite 6, React Router v7, Tailwind CSS v4, Motion, Lucide Icons |
| **State & Performance** | Zustand, `react-window` (virtualized lists), `vite-plugin-pwa`, `react-helmet-async` |
| **Maps & Visualization** | Leaflet, React-Leaflet, Leaflet MarkerCluster, Leaflet Routing Machine, Recharts, jsPDF |
| **Backend & Serverless** | Express 4 (`/api/app.ts`), `tsx` (local dev server), Vercel Serverless Functions (`/api/index.ts`) |
| **Auth & Database** | Firebase Authentication (Email/Password + Google OAuth), Cloud Firestore with RBAC Rules |
| **Media Storage** | Cloudflare R2 (S3-compatible via `@aws-sdk/client-s3`), Multer, Sharp (WebP & EXIF stripping) |
| **Email & Notifications** | Brevo REST API (transactional OTP, password reset, workflow & tuition alert emails) |
| **AI Services** | Groq & Google Gemini (`@google/genai`) server-side proxy endpoints |

---

## Architecture & Project Structure

EduTrack Bangladesh runs a unified full-stack TypeScript architecture:
- In **development**, `server.ts` starts Express on port `3000` with Vite middleware attached.
- In **production (Vercel)**, Vite compiles the SPA into `dist/`, while `/api/index.ts` exports the Express app as a serverless handler routed via `vercel.json`.

```text
├── api/                         # Express API & serverless entrypoints
│   ├── app.ts                   # Core REST routes (auth, storage, media proxy, mail, notifications, AI)
│   ├── authStore.ts             # Stateless HMAC + hashed OTP & password-reset token store
│   ├── chatbotConfig.ts         # AI assistant guardrails, PII scrubbing & role prompts
│   ├── config.ts                # Environment & Firebase config resolution
│   ├── firebaseAdmin.ts         # Firebase token & Firestore verification helpers
│   ├── index.ts                 # Vercel Serverless Function entrypoint
│   ├── mailService.ts           # Brevo email client & bilingual HTML templates
│   └── sitemap.ts               # Dynamic XML sitemap generator
├── shared/                      # Isomorphic business logic shared by frontend, API & tests
│   ├── adminPreview.ts          # Admin read-only role preview guards & synthetic profiles
│   ├── availabilityUtils.ts     # Schedule & weekly slot matching utilities
│   ├── matching.ts              # Explainable tutor-student & circular matching engine
│   ├── profileCompletion.ts     # Profile completion & verification access control rules
│   ├── tuitionLifecycle.ts      # Bangladesh (UTC+6) trial & tuition lifecycle logic
│   ├── tutorListing.ts          # Public tutor eligibility & search normalization
│   └── tutorPrivacy.ts          # Contact & private photo redaction rules
├── src/
│   ├── components/              # Modular UI components (Marketplace, Map, Calendar, Chat, Modals)
│   │   └── admin/               # Admin dashboard modules (Verification, Role Preview, Bulk Mail, Analytics)
│   ├── pages/                   # Public pages, Auth flows & Dashboard Router
│   │   └── dashboard/           # StudentDashboard, TutorDashboard & AdminDashboard
│   ├── firebase.ts              # Client Firebase SDK initialization
│   └── store.ts                 # Zustand global store with Firestore real-time listeners & write guards
├── scripts/                     # Build-time utilities (static sitemap generation)
├── tests/                       # Automated unit, security & API integration test suite
├── firestore.rules              # Role-based Cloud Firestore security rules
├── firestore.indexes.json       # Composite Firestore query indexes
├── server.ts                    # Local full-stack development server
└── vercel.json                  # Vercel build, caching & rewrite configuration
```

---

## Security & Privacy

- **CSPRNG 6-Digit Email OTP:** Generated strictly server-side using `crypto.randomInt`, hashed with SHA-256, verified via `crypto.timingSafeEqual`, and never exposed in responses or client logs. Includes a 5-minute TTL, max 5 attempts, single-use invalidation, 55-second resend cooldown, and per-IP/per-email rate limiting.
- **Role-Based Firestore Security (`firestore.rules`):**
  - Default-deny policy on unmatched paths.
  - Prevents client-side privilege escalation (`role: 'admin'`), self-verification, or tampering with protected verification fields.
  - Isolates sensitive documents (`nidNumber`, `nidUrl`, `studentIdUrl`) inside `/user_private/{userId}`, readable only by the owner and verified admins.
  - Stores private verification notes exclusively in admin-only immutable `/verification_audits/{auditId}`.
- **Protected Media Proxy & Upload Hardening:**
  - Uploads are restricted to allowlisted folders (`profiles`, `nid`, `documents`, `homework`, `general`), MIME types (`jpeg`, `png`, `webp`, `gif`, `pdf`), and a **5 MB** limit.
  - Images are automatically EXIF-stripped and WebP-optimized via `sharp`.
  - Verification documents are served through `/api/media/verification-doc/:tutorId/:docKind` with strict owner/admin authorization and magic-byte verification.
- **Privacy-First Tuition Flows:** Tutor phone numbers, emails, and private photos remain protected prior to confirmed engagement, and workflow notes automatically redact sensitive contact details.

---

## API Reference

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health & configuration readiness check |
| `GET` | `/api/sitemap.xml` | Dynamic SEO sitemap including public tutor & tuition routes |
| `POST` | `/api/auth/send-otp` | Send 6-digit email verification OTP |
| `POST` | `/api/auth/verify-otp` | Verify OTP and issue signed verification token |
| `POST` | `/api/auth/forgot-password` | Send privacy-safe password reset email |
| `GET` | `/api/auth/verify-reset-token` | Validate password reset token |
| `POST` | `/api/auth/reset-password` | Complete password reset and invalidate token |
| `POST` | `/api/storage/upload` | Validated server-side media upload to Cloudflare R2 |
| `POST` | `/api/storage/presign` | Generate presigned Cloudflare R2 upload URL |
| `GET` | `/api/media/tutor-photo/:tutorId` | Privacy-aware tutor photo delivery |
| `GET` | `/api/media/verification-doc/:tutorId/:docKind` | Authorized owner/admin verification document viewer |
| `POST` | `/api/notifications/workflow` | Authenticated tuition lifecycle email notifications |
| `POST` | `/api/notifications/tuition-alert` | Frequency-filtered new tuition alerts for matching tutors |
| `POST` | `/api/mail/send-welcome` | Send onboarding welcome email |
| `POST` | `/api/mail/send-custom` | Admin-only targeted email dispatch |
| `POST` | `/api/mail/send-bulk` | Admin-only bulk email campaign dispatch |
| `GET` / `POST` | `/api/ai/health`, `/api/ai/chat`, `/api/groq/chat` | Rate-limited bilingual AI assistant proxy |

---

## Getting Started

### Prerequisites
- **Node.js** `v20.x` or `v22.x` LTS
- **npm** `v10+`

### Local Installation

```bash
# 1. Clone the repository
git clone https://github.com/<your-username>/edutrack-bangladesh.git
cd edutrack-bangladesh

# 2. Install dependencies
npm install

# 3. Create your local environment file
cp .env.example .env.local
# Fill in your Brevo, Cloudflare R2, and optional AI keys in .env.local

# 4. Start the full-stack development server (http://localhost:3000)
npm run dev
```

---

## Environment Variables

Refer to `.env.example` for the full template. Never commit `.env` or secret credentials to version control.

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `APP_URL` | Server | Public site URL (e.g., `https://edutrackbd.vercel.app`) |
| `BREVO_API_KEY` | Server | Brevo REST API key for transactional emails |
| `BREVO_SENDER_EMAIL` | Server | Verified sender email address |
| `BREVO_SENDER_NAME` | Server | Sender display name (`EduTrack Bangladesh`) |
| `R2_ACCESS_KEY_ID` | Server | Cloudflare R2 access key ID |
| `R2_SECRET_ACCESS_KEY` | Server | Cloudflare R2 secret access key |
| `R2_BUCKET_NAME` | Server | Cloudflare R2 bucket name |
| `R2_ENDPOINT` | Server | Cloudflare R2 S3-compatible endpoint |
| `R2_PUBLIC_URL` | Server | Public CDN domain for non-sensitive assets |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Server (Optional) | Firebase Admin JSON (stateless HMAC OTP works automatically without it) |
| `OTP_HMAC_SECRET` | Server (Optional) | Custom HMAC signing secret for OTP tokens |
| `GROQ_API_KEY` | Server (Optional) | Groq API key for the platform AI assistant |
| `GEMINI_API_KEY` | Server (Optional) | Gemini API key for server-side AI helpers |
| `VITE_CARTO_API_KEY` | Client (Optional) | Optional Carto basemap key for map styling |

---

## Testing & Build Scripts

```bash
# TypeScript static type-checking
npm run lint

# Run the automated security, business logic & API test suite
npx tsx tests/edutrack.test.ts

# Generate sitemap and build production bundle
npm run build

# Start production server locally
npm start
```

---

## Vercel Deployment

The project is pre-configured for one-click deployment on **Vercel** (`vercel.json` + `api/index.ts`):

1. Connect your GitHub repository to **Vercel**.
2. Add the required server environment variables from `.env.example` under **Project Settings → Environment Variables**.
3. Deploy — Vercel automatically builds the Vite frontend into `dist/`, serves immutable cache headers for static assets, routes `/sitemap.xml` dynamically, and runs all `/api/*` endpoints as serverless functions.

---

## Support & Contact

- **Website:** [https://edutrackbd.vercel.app/](https://edutrackbd.vercel.app/)
- **WhatsApp Support:** [Chat with EduTrack Bangladesh](https://wa.me/message/AV6U6EXLFGRPJ1)
- **Email:** [edutrackbangladesh@gmail.com](mailto:edutrackbangladesh@gmail.com)

---

<div align="center">
  <sub>Built with care for students, guardians, and educators across Bangladesh.</sub>
</div>
