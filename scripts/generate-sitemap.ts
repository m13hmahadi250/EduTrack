import fs from 'fs';
import path from 'path';
import {
  buildSitemapXml,
  isEligiblePublicSitemapTutor,
  type SitemapTutorEntry,
  type SitemapTuitionEntry,
} from '../api/sitemap';

const CANONICAL_URL = 'https://edutrackbd.vercel.app';

export async function fetchActiveTutorsFromFirebase(): Promise<SitemapTutorEntry[]> {
  const tutors: SitemapTutorEntry[] = [];

  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      const projectId = firebaseConfig.projectId || 'edutrackbd-233';
      const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
      const apiKey = firebaseConfig.apiKey;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);

      try {
        const restUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/users?key=${apiKey}&pageSize=300`;
        const res = await fetch(restUrl, { signal: controller.signal });
        if (res.ok) {
          const json = await res.json();
          const documents = json.documents || [];
          for (const doc of documents) {
            const fields = doc.fields || {};
            const role = fields.role?.stringValue;
            if (role !== 'tutor') continue;

            const docName = doc.name || '';
            const rawId = docName.split('/').pop() || fields.id?.stringValue;
            if (!rawId) continue;

            const hideFromSearch =
              fields.privacySettings?.mapValue?.fields?.hideFromSearch?.booleanValue === true;

            const candidate: SitemapTutorEntry = {
              id: fields.id?.stringValue || rawId,
              name: fields.name?.stringValue || 'Verified Tutor',
              district: fields.district?.stringValue,
              university: fields.university?.stringValue,
              isVerified: fields.isVerified?.booleanValue === true,
              isBlocked: fields.isBlocked?.booleanValue === true,
              showOnHomePage:
                typeof fields.showOnHomePage?.booleanValue === 'boolean'
                  ? fields.showOnHomePage.booleanValue
                  : true,
              privacySettings: { hideFromSearch },
              updatedAt: fields.updatedAt?.stringValue || doc.updateTime || fields.createdAt?.stringValue || doc.createTime,
            };

            if (isEligiblePublicSitemapTutor(candidate)) {
              tutors.push(candidate);
            }
          }
          console.log(`[Sitemap Generator] Fetched ${tutors.length} verified public tutors via Firestore REST API.`);
        }
      } finally {
        clearTimeout(timeout);
      }
    }
  } catch (restError: any) {
    console.log('[Sitemap Generator] Using existing/static sitemap fallback:', restError?.message || 'offline');
  }

  return tutors;
}

export function generateSitemapXml(
  tutors: SitemapTutorEntry[],
  baseUrl: string = CANONICAL_URL,
  tuitions: SitemapTuitionEntry[] = []
): string {
  return buildSitemapXml(baseUrl, { tutors, tuitions });
}

export async function runSitemapBuild() {
  console.log('[Sitemap Generator] Checking sitemap...');
  try {
    const publicPath = path.join(process.cwd(), 'public', 'sitemap.xml');
    const tutors = await fetchActiveTutorsFromFirebase();

    if (tutors.length > 0 || !fs.existsSync(publicPath)) {
      const xmlContent = generateSitemapXml(tutors, CANONICAL_URL, []);
      fs.writeFileSync(publicPath, xmlContent, 'utf-8');
      console.log(`[Sitemap Generator] Wrote sitemap.xml (${tutors.length} verified tutors) to ${publicPath}`);
    } else {
      console.log('[Sitemap Generator] Preserved existing public/sitemap.xml.');
    }
  } catch (err) {
    console.warn('[Sitemap Generator Notice]:', err);
  }
}

runSitemapBuild()
  .then(() => {
    process.exit(0);
  })
  .catch(() => {
    process.exit(0);
  });
