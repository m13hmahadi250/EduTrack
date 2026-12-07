import { auth } from './firebase';

interface CachedPhotoEntry {
  blobUrl: string;
  viewerUid: string;
  tutorId: string;
  version: string;
}

const photoCache = new Map<string, CachedPhotoEntry>();
const inFlightRequests = new Map<string, Promise<string | null>>();
const cacheListeners = new Set<(tutorId?: string) => void>();

export function isAuthorizedProxyPhotoUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.trim().startsWith('/api/media/tutor-photo/');
}

export function parseAuthorizedProxyPhotoUrl(
  url: string
): { tutorId: string; version: string } | null {
  if (!isAuthorizedProxyPhotoUrl(url)) return null;
  try {
    const parsed = new URL(url.trim(), 'https://edutrack.local');
    const parts = parsed.pathname.split('/').filter(Boolean);
    const tutorId = parts[3] ? decodeURIComponent(parts[3]) : '';
    if (!tutorId) return null;
    const version = parsed.searchParams.get('v') || '0';
    return { tutorId, version };
  } catch {
    return null;
  }
}

function buildCacheKey(viewerUid: string, tutorId: string, version?: string | number | null): string {
  const v = version !== undefined && version !== null && String(version).trim() !== '' ? String(version).trim() : '0';
  return `${viewerUid}::${tutorId}::${v}`;
}

export function subscribeAuthorizedPhotoCache(listener: (tutorId?: string) => void): () => void {
  cacheListeners.add(listener);
  return () => {
    cacheListeners.delete(listener);
  };
}

function notifyCacheChange(tutorId?: string) {
  cacheListeners.forEach((fn) => {
    try {
      fn(tutorId);
    } catch {}
  });
}

export function getCachedAuthorizedPhotoUrl(
  tutorId: string,
  version?: string | number | null
): string | null {
  const uid = auth.currentUser?.uid;
  if (!uid || !tutorId) return null;
  const key = buildCacheKey(uid, tutorId, version);
  const direct = photoCache.get(key);
  if (direct) return direct.blobUrl;

  if (version === undefined || version === null || version === '') {
    for (const entry of photoCache.values()) {
      if (entry.viewerUid === uid && entry.tutorId === tutorId) {
        return entry.blobUrl;
      }
    }
  }
  return null;
}

export function clearAuthorizedPhotoCache(tutorId?: string): void {
  let changed = false;
  for (const [key, entry] of Array.from(photoCache.entries())) {
    if (!tutorId || entry.tutorId === tutorId) {
      try {
        URL.revokeObjectURL(entry.blobUrl);
      } catch {}
      photoCache.delete(key);
      changed = true;
    }
  }
  if (!tutorId) {
    inFlightRequests.clear();
    clearAuthorizedDocCache();
  } else {
    for (const key of Array.from(inFlightRequests.keys())) {
      if (key.includes(`::${tutorId}::`)) {
        inFlightRequests.delete(key);
      }
    }
    clearAuthorizedDocCache(tutorId);
  }
  if (changed) {
    notifyCacheChange(tutorId);
  }
}

export async function fetchAuthorizedTutorPhoto(
  tutorId: string,
  version?: string | number | null
): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const currentUser = auth.currentUser;
  if (!currentUser || !tutorId) return null;

  const viewerUid = currentUser.uid;
  const vStr = version !== undefined && version !== null && String(version).trim() !== '' ? String(version).trim() : '0';
  const cacheKey = buildCacheKey(viewerUid, tutorId, vStr);

  const cached = photoCache.get(cacheKey);
  if (cached) {
    return cached.blobUrl;
  }

  const existingPromise = inFlightRequests.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async (): Promise<string | null> => {
    try {
      const idToken = await currentUser.getIdToken();
      if (!idToken) return null;

      // Ensure account did not switch mid-flight
      if (auth.currentUser?.uid !== viewerUid) return null;

      const query = vStr !== '0' ? `?v=${encodeURIComponent(vStr)}` : '';
      const res = await fetch(`/api/media/tutor-photo/${encodeURIComponent(tutorId)}${query}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        cache: 'no-store',
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          clearAuthorizedPhotoCache(tutorId);
        }
        return null;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        return null;
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0 || auth.currentUser?.uid !== viewerUid) {
        return null;
      }

      // Revoke older cached versions for this tutor + viewer before storing latest
      for (const [k, existing] of Array.from(photoCache.entries())) {
        if (existing.viewerUid === viewerUid && existing.tutorId === tutorId && k !== cacheKey) {
          try {
            URL.revokeObjectURL(existing.blobUrl);
          } catch {}
          photoCache.delete(k);
        }
      }

      const blobUrl = URL.createObjectURL(blob);
      photoCache.set(cacheKey, {
        blobUrl,
        viewerUid,
        tutorId,
        version: vStr,
      });
      notifyCacheChange(tutorId);
      return blobUrl;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

export type VerificationDocKind = 'nid-front' | 'nid-back' | 'academic';

export interface VerificationDocResult {
  ok: true;
  blobUrl: string;
  contentType: string;
  isPdf: boolean;
}

export interface VerificationDocError {
  ok: false;
  error: string;
  code?: string;
  status?: number;
}

export type VerificationDocResponse = VerificationDocResult | VerificationDocError;

interface CachedDocEntry {
  blobUrl: string;
  contentType: string;
  isPdf: boolean;
  viewerUid: string;
  tutorId: string;
  docKind: VerificationDocKind;
  index: number;
  version: string;
}

const verificationDocCache = new Map<string, CachedDocEntry>();
const verificationDocInFlight = new Map<string, Promise<VerificationDocResponse>>();

function hashSourceHint(hint?: string | null): string {
  if (!hint) return '0';
  let hash = 0;
  for (let i = 0; i < hint.length; i++) {
    hash = ((hash << 5) - hash + hint.charCodeAt(i)) | 0;
  }
  return String(hash >>> 0);
}

export function clearAuthorizedDocCache(tutorId?: string): void {
  for (const [key, entry] of Array.from(verificationDocCache.entries())) {
    if (!tutorId || entry.tutorId === tutorId) {
      try {
        URL.revokeObjectURL(entry.blobUrl);
      } catch {}
      verificationDocCache.delete(key);
    }
  }
  if (!tutorId) {
    verificationDocInFlight.clear();
  } else {
    for (const key of Array.from(verificationDocInFlight.keys())) {
      if (key.includes(`::${tutorId}::`)) {
        verificationDocInFlight.delete(key);
      }
    }
  }
}

export async function fetchAuthorizedVerificationDoc(params: {
  tutorId: string;
  docKind: VerificationDocKind;
  index?: number;
  sourceHint?: string | null;
  forceRefresh?: boolean;
}): Promise<VerificationDocResponse> {
  if (typeof window === 'undefined') {
    return { ok: false, error: 'Document preview is unavailable during server rendering.' };
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return { ok: false, error: 'Please sign in as an administrator to view documents.', status: 401 };
  }

  const tutorId = String(params.tutorId || '').trim();
  if (!tutorId) {
    return { ok: false, error: 'Invalid tutor reference.', status: 400 };
  }

  const docKind = params.docKind;
  const index = typeof params.index === 'number' && params.index >= 0 ? params.index : 0;
  const version = hashSourceHint(params.sourceHint);
  const viewerUid = currentUser.uid;
  const cacheKey = `${viewerUid}::${tutorId}::${docKind}::${index}::${version}`;

  if (params.forceRefresh) {
    const existing = verificationDocCache.get(cacheKey);
    if (existing) {
      try {
        URL.revokeObjectURL(existing.blobUrl);
      } catch {}
      verificationDocCache.delete(cacheKey);
    }
  } else {
    const cached = verificationDocCache.get(cacheKey);
    if (cached) {
      return {
        ok: true,
        blobUrl: cached.blobUrl,
        contentType: cached.contentType,
        isPdf: cached.isPdf,
      };
    }
  }

  const pending = verificationDocInFlight.get(cacheKey);
  if (pending && !params.forceRefresh) {
    return pending;
  }

  const promise = (async (): Promise<VerificationDocResponse> => {
    try {
      let idToken = await currentUser.getIdToken();
      if (!idToken) {
        return { ok: false, error: 'Authentication token unavailable. Please sign in again.', status: 401 };
      }
      if (auth.currentUser?.uid !== viewerUid) {
        return { ok: false, error: 'Account session changed.', status: 401 };
      }

      const qs = new URLSearchParams();
      if (docKind === 'academic') qs.set('index', String(index));
      if (version !== '0') qs.set('v', version);
      const queryString = qs.toString() ? `?${qs.toString()}` : '';
      const requestUrl = `/api/media/verification-doc/${encodeURIComponent(tutorId)}/${docKind}${queryString}`;

      let res = await fetch(requestUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        credentials: 'same-origin',
        cache: 'no-store',
      });

      if (res.status === 401 && auth.currentUser?.uid === viewerUid) {
        const refreshedToken = await currentUser.getIdToken(true).catch(() => null);
        if (refreshedToken) {
          idToken = refreshedToken;
          res = await fetch(requestUrl, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${idToken}`,
            },
            credentials: 'same-origin',
            cache: 'no-store',
          });
        }
      }

      if (!res.ok) {
        let message = 'Unable to load verification document.';
        let code: string | undefined;
        try {
          const errJson = await res.json();
          if (errJson?.error) message = String(errJson.error);
          if (errJson?.code) code = String(errJson.code);
        } catch {}
        return { ok: false, error: message, code, status: res.status };
      }

      const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        return { ok: false, error: 'Document file appears to be empty.', status: 404 };
      }
      if (auth.currentUser?.uid !== viewerUid) {
        return { ok: false, error: 'Account session changed.', status: 401 };
      }

      const effectiveMime = contentType || blob.type || '';
      const isPdf = effectiveMime === 'application/pdf' || params.sourceHint?.toLowerCase().includes('.pdf') || false;
      const typedBlob = isPdf && blob.type !== 'application/pdf'
        ? new Blob([blob], { type: 'application/pdf' })
        : blob;

      // Revoke stale versions for same slot
      for (const [k, existing] of Array.from(verificationDocCache.entries())) {
        if (
          existing.viewerUid === viewerUid &&
          existing.tutorId === tutorId &&
          existing.docKind === docKind &&
          existing.index === index &&
          k !== cacheKey
        ) {
          try {
            URL.revokeObjectURL(existing.blobUrl);
          } catch {}
          verificationDocCache.delete(k);
        }
      }

      const blobUrl = URL.createObjectURL(typedBlob);
      verificationDocCache.set(cacheKey, {
        blobUrl,
        contentType: effectiveMime || (isPdf ? 'application/pdf' : 'image/webp'),
        isPdf,
        viewerUid,
        tutorId,
        docKind,
        index,
        version,
      });

      return {
        ok: true,
        blobUrl,
        contentType: effectiveMime || (isPdf ? 'application/pdf' : 'image/webp'),
        isPdf,
      };
    } catch {
      return {
        ok: false,
        error: 'Network error while fetching encrypted document. Please check your connection and retry.',
      };
    } finally {
      verificationDocInFlight.delete(cacheKey);
    }
  })();

  verificationDocInFlight.set(cacheKey, promise);
  return promise;
}

