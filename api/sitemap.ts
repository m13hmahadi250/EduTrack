import { Request, Response } from "express";
import { initializeApp, getApps } from "firebase/app";
import { getFirestore, collection, getDocs, query, where, limit } from "firebase/firestore";
import fs from "fs";
import path from "path";

export const CURATED_SEO_LANDING_SLUGS = [
  "dhaka",
  "chattogram",
  "sylhet",
  "rajshahi",
  "khulna",
  "mathematics",
  "science",
  "english-medium",
  "ssc-hsc",
  "admission",
] as const;

function getFirebaseConfig(): Record<string, any> | null {
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, "utf-8"));
    }
  } catch (e) {
    console.warn("Could not read firebase-applet-config.json for sitemap:", e);
  }
  if (process.env.VITE_FIREBASE_API_KEY && process.env.VITE_FIREBASE_PROJECT_ID) {
    return {
      apiKey: process.env.VITE_FIREBASE_API_KEY,
      authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.VITE_FIREBASE_APP_ID,
      firestoreDatabaseId:
        process.env.FIREBASE_DATABASE_ID ||
        process.env.VITE_FIREBASE_DATABASE_ID ||
        "ai-studio-e4374c71-7f99-4902-8bb2-6b72aca112de",
    };
  }
  return null;
}

export interface SitemapTutorEntry {
  id: string;
  name: string;
  university?: string;
  district?: string;
  subjects?: string[];
  updatedAt?: string;
  isVerified?: boolean;
  isBlocked?: boolean;
  showOnHomePage?: boolean;
  privacySettings?: { hideFromSearch?: boolean };
}

export interface SitemapTuitionEntry {
  id: string;
  title: string;
  subject?: string;
  district?: string;
  updatedAt?: string;
  status?: string;
}

export function isEligiblePublicSitemapTutor(data: Partial<SitemapTutorEntry> | null | undefined): boolean {
  if (!data || typeof data !== "object") return false;
  if (data.isVerified !== true) return false;
  if (data.isBlocked === true) return false;
  if (data.showOnHomePage === false) return false;
  if (data.privacySettings?.hideFromSearch === true) return false;
  return Boolean(data.id);
}

async function fetchLiveDataFromFirestore(): Promise<{
  tutors: SitemapTutorEntry[];
  tuitions: SitemapTuitionEntry[];
}> {
  const tutors: SitemapTutorEntry[] = [];
  const tuitions: SitemapTuitionEntry[] = [];

  try {
    const config = getFirebaseConfig();
    if (!config) return { tutors, tuitions };

    const appName = "sitemap-generator-app";
    let fbApp = getApps().find((a) => a.name === appName);
    if (!fbApp) {
      fbApp = initializeApp(config, appName);
    }

    const db = config.firestoreDatabaseId
      ? getFirestore(fbApp, config.firestoreDatabaseId)
      : getFirestore(fbApp);

    // 1. Fetch strictly verified, non-blocked, publicly visible tutors from public_tutors
    try {
      const qTutors = query(
        collection(db, "public_tutors"),
        where("isVerified", "==", true),
        limit(300)
      );
      const snap = await getDocs(qTutors);
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        const candidate: SitemapTutorEntry = {
          id: docSnap.id,
          name: data.name || "Verified Tutor",
          university: data.university,
          district: data.district || "Bangladesh",
          subjects: Array.isArray(data.subjects) ? data.subjects : [],
          updatedAt: data.updatedAt || data.createdAt,
          isVerified: data.isVerified === true,
          isBlocked: data.isBlocked === true,
          showOnHomePage: data.showOnHomePage,
          privacySettings: data.privacySettings,
        };
        if (isEligiblePublicSitemapTutor(candidate)) {
          tutors.push(candidate);
        }
      });
    } catch (e) {
      console.warn("Sitemap public_tutors fetch warning:", e);
    }

    // 2. Fetch active real tuition circulars from public_tuitions (never emit closed or seed items)
    try {
      const qTuitions = query(collection(db, "public_tuitions"), limit(150));
      const tSnap = await getDocs(qTuitions);
      tSnap.forEach((docSnap) => {
        const data = docSnap.data();
        const status = String(data.status || "active").toLowerCase();
        if (status === "active") {
          tuitions.push({
            id: docSnap.id,
            title: data.title || `${data.subject || "Academic"} Tutor Needed`,
            subject: data.subject,
            district: data.district,
            updatedAt: data.updatedAt || data.createdAt,
            status,
          });
        }
      });
    } catch (e) {
      console.warn("Sitemap public_tuitions fetch warning:", e);
    }
  } catch (err) {
    console.error("Failed to fetch live sitemap data:", err);
  }

  return { tutors, tuitions };
}

function escapeXml(unsafe: string): string {
  return String(unsafe || "").replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      case '"':
        return "&quot;";
      default:
        return c;
    }
  });
}

function normalizeIsoDate(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toISOString().split("T")[0];
}

export function buildSitemapXml(
  baseUrl: string,
  liveData: { tutors: SitemapTutorEntry[]; tuitions: SitemapTuitionEntry[] },
  today: string = new Date().toISOString().split("T")[0]
): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");

  const staticPages: Array<{
    loc: string;
    priority: string;
    changefreq: string;
    lastmod: string;
    image?: { loc: string; title: string; caption: string };
  }> = [
    {
      loc: `${cleanBase}/`,
      priority: "1.0",
      changefreq: "daily",
      lastmod: today,
      image: {
        loc: `${cleanBase}/og-image.png`,
        title: "EduTrack Bangladesh - Verified Home & Online Tutors",
        caption: "Find verified home and online tutors across Bangladesh on EduTrack.",
      },
    },
    {
      loc: `${cleanBase}/about`,
      priority: "0.8",
      changefreq: "monthly",
      lastmod: today,
    },
    {
      loc: `${cleanBase}/how-it-works`,
      priority: "0.8",
      changefreq: "monthly",
      lastmod: today,
    },
    {
      loc: `${cleanBase}/faq`,
      priority: "0.8",
      changefreq: "monthly",
      lastmod: today,
    },
    {
      loc: `${cleanBase}/contact`,
      priority: "0.7",
      changefreq: "monthly",
      lastmod: today,
    },
    ...CURATED_SEO_LANDING_SLUGS.map((slug) => ({
      loc: `${cleanBase}/tutors/${slug}`,
      priority: "0.85",
      changefreq: "weekly",
      lastmod: today,
    })),
  ];

  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n`;
  xml += `        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;

  for (const page of staticPages) {
    xml += `  <url>\n`;
    xml += `    <loc>${escapeXml(page.loc)}</loc>\n`;
    xml += `    <lastmod>${page.lastmod}</lastmod>\n`;
    xml += `    <changefreq>${page.changefreq}</changefreq>\n`;
    xml += `    <priority>${page.priority}</priority>\n`;
    if (page.image) {
      xml += `    <image:image>\n`;
      xml += `      <image:loc>${escapeXml(page.image.loc)}</image:loc>\n`;
      xml += `      <image:title>${escapeXml(page.image.title)}</image:title>\n`;
      xml += `      <image:caption>${escapeXml(page.image.caption)}</image:caption>\n`;
      xml += `    </image:image>\n`;
    }
    xml += `  </url>\n`;
  }

  // Only verified, non-blocked, publicly visible tutors (never private photos or R2 URLs)
  for (const tutor of liveData.tutors) {
    if (!isEligiblePublicSitemapTutor(tutor)) continue;
    const modDate = normalizeIsoDate(tutor.updatedAt, today);
    xml += `  <url>\n`;
    xml += `    <loc>${cleanBase}/teachers/${escapeXml(tutor.id)}</loc>\n`;
    xml += `    <lastmod>${modDate}</lastmod>\n`;
    xml += `    <changefreq>weekly</changefreq>\n`;
    xml += `    <priority>0.8</priority>\n`;
    xml += `  </url>\n`;
  }

  // Only real active tuition circulars (never seed or closed posts)
  for (const tuition of liveData.tuitions) {
    if (tuition.status && String(tuition.status).toLowerCase() !== "active") continue;
    if (String((tuition as any).studentId || "").toUpperCase() === "SEED_DIRECTORY") continue;
    const modDate = normalizeIsoDate(tuition.updatedAt, today);
    xml += `  <url>\n`;
    xml += `    <loc>${cleanBase}/tuitions/${escapeXml(tuition.id)}</loc>\n`;
    xml += `    <lastmod>${modDate}</lastmod>\n`;
    xml += `    <changefreq>daily</changefreq>\n`;
    xml += `    <priority>0.7</priority>\n`;
    xml += `  </url>\n`;
  }

  xml += `</urlset>`;
  return xml;
}

export async function generateSitemap(_req: Request, res: Response) {
  try {
    const baseUrl = "https://edutrackbd.vercel.app";
    const today = new Date().toISOString().split("T")[0];
    const liveData = await fetchLiveDataFromFirestore();
    const xml = buildSitemapXml(baseUrl, liveData, today);

    res.header("Content-Type", "application/xml; charset=utf-8");
    res.header("Cache-Control", "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).send(xml);
  } catch (err) {
    console.error("Error generating dynamic sitemap:", err);
    res.status(500).send("Error generating sitemap");
  }
}

export default generateSitemap;
