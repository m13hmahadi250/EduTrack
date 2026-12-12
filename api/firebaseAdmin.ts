import crypto from "crypto";
import {
  getFirebasePublicConfig,
  inspectServiceAccountEnv,
  type ParsedServiceAccount,
} from "./config.js";

type ServiceAccount = ParsedServiceAccount;

function loadFirebaseConfig() {
  return getFirebasePublicConfig();
}

function parseServiceAccount(): ServiceAccount | null {
  const check = inspectServiceAccountEnv();
  if (!check.configured && check.reason === "invalid_format") {
    console.warn("[FirebaseAdmin] FIREBASE_SERVICE_ACCOUNT_KEY is set but could not be parsed as valid service account JSON.");
  }
  return check.account;
}

export function isFirebaseAdminConfigured(): boolean {
  return inspectServiceAccountEnv().configured;
}

let cachedToken: { accessToken: string; expiresAtMs: number; clientEmail: string } | null = null;
const EXTERNAL_FETCH_TIMEOUT_MS = 12_000;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export async function getGoogleAdminAccessToken(): Promise<{ accessToken: string; projectId: string; databaseId: string }> {
  const sa = parseServiceAccount();
  if (!sa) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY is not configured.");
  }
  const fbCfg = loadFirebaseConfig();
  const projectId = sa.project_id || fbCfg.projectId;
  const databaseId = fbCfg.firestoreDatabaseId;

  const nowMs = Date.now();
  if (cachedToken && cachedToken.clientEmail === sa.client_email && cachedToken.expiresAtMs - 60_000 > nowMs) {
    return { accessToken: cachedToken.accessToken, projectId, databaseId };
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + 3600;
  const tokenUri = sa.token_uri || "https://oauth2.googleapis.com/token";

  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/cloud-platform",
      aud: tokenUri,
      iat,
      exp,
    })
  );

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${header}.${claim}.${signature}`;

  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    cachedToken = null;
    const errText = await res.text().catch(() => "");
    throw new Error(`Failed to obtain Firebase Admin OAuth token (HTTP ${res.status}): ${errText.slice(0, 200)}`);
  }

  const data: any = await res.json();
  if (!data?.access_token) {
    cachedToken = null;
    throw new Error("OAuth token response missing access_token.");
  }
  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs: nowMs + (Number(data.expires_in) || 3600) * 1000,
    clientEmail: sa.client_email,
  };

  return { accessToken: cachedToken.accessToken, projectId, databaseId };
}

export interface FirebaseAdminUserInfo {
  uid: string;
  email: string;
  emailVerified: boolean;
  providers: string[];
  disabled: boolean;
}

export async function lookupFirebaseUserByEmail(email: string): Promise<FirebaseAdminUserInfo | null> {
  const { accessToken, projectId } = await getGoogleAdminAccessToken();
  const normalizedEmail = email.trim().toLowerCase();

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:lookup`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ email: [normalizedEmail] }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    }
  );

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Firebase accounts:lookup failed (HTTP ${res.status}): ${body.slice(0, 200)}`);
  }

  const data: any = await res.json();
  const user = Array.isArray(data?.users) ? data.users[0] : null;
  if (!user || !user.localId) {
    return null;
  }

  const providers = Array.isArray(user.providerUserInfo)
    ? user.providerUserInfo.map((p: any) => String(p.providerId || "")).filter(Boolean)
    : [];

  return {
    uid: String(user.localId),
    email: String(user.email || normalizedEmail).toLowerCase(),
    emailVerified: Boolean(user.emailVerified),
    providers,
    disabled: Boolean(user.disabled),
  };
}

export async function updateFirebaseUserPassword(uid: string, newPassword: string): Promise<void> {
  const { accessToken, projectId } = await getGoogleAdminAccessToken();

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:update`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        localId: uid,
        password: newPassword,
      }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    }
  );

  if (!res.ok) {
    const body: any = await res.json().catch(() => ({}));
    const msg = body?.error?.message || `Firebase accounts:update failed (HTTP ${res.status})`;
    throw new Error(msg);
  }
}

export async function updateFirebaseUserEmailVerified(uid: string, emailVerified = true): Promise<void> {
  const { accessToken, projectId } = await getGoogleAdminAccessToken();

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:update`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        localId: uid,
        emailVerified: Boolean(emailVerified),
      }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    }
  );

  if (!res.ok) {
    const body: any = await res.json().catch(() => ({}));
    const msg = body?.error?.message || `Firebase emailVerified update failed (HTTP ${res.status})`;
    throw new Error(msg);
  }
}

// -----------------------------------------------------------------------------
// Firestore REST Helpers for Server-Side Persistent Challenges
// -----------------------------------------------------------------------------
function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((item) => item !== undefined).map((item) => toFirestoreValue(item)),
      },
    };
  }
  if (typeof val === "object") {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== "object") return undefined;
  if ("nullValue" in val) return null;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("stringValue" in val) return String(val.stringValue);
  if ("timestampValue" in val) return String(val.timestampValue);
  if ("arrayValue" in val) {
    const vals = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return vals.map((item: any) => fromFirestoreValue(item));
  }
  if ("mapValue" in val) {
    return decodeFirestoreFields(val.mapValue?.fields);
  }
  return undefined;
}

function decodeFirestoreFields(fields: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function encodeFirestoreFields(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = toFirestoreValue(v);
    }
  }
  return out;
}

export async function firestoreGetDoc(collection: string, docId: string): Promise<{ data: Record<string, any>; updateTime?: string } | null> {
  const { accessToken, projectId, databaseId } = await getGoogleAdminAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore GET failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const json: any = await res.json();
  return {
    data: decodeFirestoreFields(json.fields),
    updateTime: json.updateTime,
  };
}

export async function firestoreSetDoc(
  collection: string,
  docId: string,
  data: Record<string, any>,
  preconditionUpdateTime?: string
): Promise<boolean> {
  const { accessToken, projectId, databaseId } = await getGoogleAdminAccessToken();
  const params = new URLSearchParams();
  if (preconditionUpdateTime) {
    params.set("currentDocument.updateTime", preconditionUpdateTime);
  }
  const qs = params.toString() ? `?${params.toString()}` : "";
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}${qs}`;

  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (res.status === 409 || res.status === 412) {
    // Precondition failed (concurrent modification)
    return false;
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore PATCH failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return true;
}

export async function firestoreQueryByField(
  collection: string,
  field: string,
  value: string,
  limit = 20
): Promise<Array<{ id: string; data: Record<string, any>; updateTime?: string }>> {
  const { accessToken, projectId, databaseId } = await getGoogleAdminAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: {
          fieldFilter: {
            field: { fieldPath: field },
            op: "EQUAL",
            value: toFirestoreValue(value),
          },
        },
        limit,
      },
    }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore runQuery failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const rows: any[] = await res.json();
  const results: Array<{ id: string; data: Record<string, any>; updateTime?: string }> = [];
  for (const row of rows) {
    if (row.document && row.document.fields) {
      const nameParts = String(row.document.name || "").split("/");
      const id = nameParts[nameParts.length - 1] || "";
      results.push({
        id,
        data: decodeFirestoreFields(row.document.fields),
        updateTime: row.document.updateTime,
      });
    }
  }
  return results;
}

// -----------------------------------------------------------------------------
// Cryptographic Firebase Auth ID Token Verification (Google Secure Token x509)
// -----------------------------------------------------------------------------
export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified?: boolean;
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

async function fetchGoogleSecureTokenCerts(forceRefresh = false): Promise<Record<string, string>> {
  const nowMs = Date.now();
  if (!forceRefresh && cachedGoogleCerts && cachedGoogleCerts.expiresAtMs > nowMs) {
    return cachedGoogleCerts.certs;
  }

  const res = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com",
    { signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS) }
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch Google x509 certs (HTTP ${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get("cache-control") || "";
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAtMs: nowMs + maxAgeSec * 1000,
  };
  return certs;
}

function base64UrlDecode(str: string): Buffer {
  const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, "base64");
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  const token = String(idToken || "").trim();
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed Firebase ID token");
  }

  let header: any;
  let payload: any;
  try {
    header = JSON.parse(base64UrlDecode(parts[0]).toString("utf-8"));
    payload = JSON.parse(base64UrlDecode(parts[1]).toString("utf-8"));
  } catch {
    throw new Error("Invalid Firebase ID token encoding");
  }

  if (header?.alg !== "RS256" || typeof header?.kid !== "string" || !header.kid) {
    throw new Error("Unsupported Firebase ID token header");
  }

  const fbCfg = loadFirebaseConfig();
  const projectId = fbCfg.projectId;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload?.aud !== projectId) {
    throw new Error("Firebase ID token audience mismatch");
  }
  if (payload?.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error("Firebase ID token issuer mismatch");
  }
  if (typeof payload?.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("Firebase ID token expired");
  }
  if (typeof payload?.iat !== "number" || payload.iat > nowSec + 300) {
    throw new Error("Firebase ID token issued in the future");
  }
  const uid = String(payload?.sub || payload?.user_id || "").trim();
  if (!uid || uid.length > 128) {
    throw new Error("Firebase ID token missing valid subject");
  }

  let certs = await fetchGoogleSecureTokenCerts(false);
  let pem = certs[header.kid];
  if (!pem) {
    certs = await fetchGoogleSecureTokenCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) {
    throw new Error("Signing certificate not found for Firebase ID token");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${parts[0]}.${parts[1]}`);
  const signatureBytes = base64UrlDecode(parts[2]);
  const valid = verifier.verify(pem, signatureBytes);
  if (!valid) {
    throw new Error("Invalid Firebase ID token signature");
  }

  return {
    uid,
    email: typeof payload.email === "string" ? payload.email : undefined,
    emailVerified: Boolean(payload.email_verified),
  };
}

function loadFirestoreAuthHeaders(callerIdToken?: string): Promise<{
  headers: Record<string, string>;
  projectId: string;
  databaseId: string;
}> {
  return (async () => {
    const fbCfg = loadFirebaseConfig();
    if (isFirebaseAdminConfigured()) {
      const { accessToken, projectId, databaseId } = await getGoogleAdminAccessToken();
      return {
        headers: { Authorization: `Bearer ${accessToken}` },
        projectId,
        databaseId,
      };
    }
    if (!callerIdToken) {
      throw new Error("Neither FIREBASE_SERVICE_ACCOUNT_KEY nor caller Firebase ID token is available.");
    }
    const apiKey = fbCfg.apiKey || "";
    const headers: Record<string, string> = {
      Authorization: `Bearer ${callerIdToken}`,
    };
    if (apiKey) headers["X-Goog-Api-Key"] = apiKey;
    return {
      headers,
      projectId: fbCfg.projectId,
      databaseId: fbCfg.firestoreDatabaseId,
    };
  })();
}

export async function firestoreGetDocWithToken(
  collection: string,
  docId: string,
  callerIdToken?: string
): Promise<{ data: Record<string, any>; updateTime?: string } | null> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore GET failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const json: any = await res.json();
  return {
    data: decodeFirestoreFields(json.fields),
    updateTime: json.updateTime,
  };
}

export async function firestoreGetSubdoc(
  collection: string,
  docId: string,
  subcollection: string,
  subDocId: string,
  callerIdToken?: string
): Promise<{ data: Record<string, any>; updateTime?: string } | null> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}/${encodeURIComponent(subcollection)}/${encodeURIComponent(subDocId)}`;

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore subdoc GET failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const json: any = await res.json();
  return {
    data: decodeFirestoreFields(json.fields),
    updateTime: json.updateTime,
  };
}

const CONFIRMED_SESSION_STATUS_SET = new Set(["scheduled", "active", "completed"]);

export async function firestoreHasConfirmedSession(
  studentId: string,
  tutorId: string,
  callerIdToken?: string
): Promise<boolean> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "sessions" }],
        where: {
          compositeFilter: {
            op: "AND",
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: "studentId" },
                  op: "EQUAL",
                  value: toFirestoreValue(studentId),
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: "tutorId" },
                  op: "EQUAL",
                  value: toFirestoreValue(tutorId),
                },
              },
            ],
          },
        },
        limit: 50,
      },
    }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore confirmed-session runQuery failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const rows: any[] = await res.json();
  return rows.some((row) => {
    if (!row?.document?.fields) return false;
    const decoded = decodeFirestoreFields(row.document.fields);
    return CONFIRMED_SESSION_STATUS_SET.has(String(decoded.status || ""));
  });
}

export async function firestoreCreateDocIfAbsentWithToken(
  collection: string,
  docId: string,
  data: Record<string, any>,
  callerIdToken?: string
): Promise<{ created: boolean; alreadyExists?: boolean; unavailable?: boolean }> {
  try {
    const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
    const params = new URLSearchParams({ "currentDocument.exists": "false" });
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}?${params.toString()}`;

    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    if (res.status === 409 || res.status === 412) {
      return { created: false, alreadyExists: true };
    }
    if (res.status === 403 || res.status === 401) {
      return { created: false, unavailable: true };
    }
    if (!res.ok) {
      return { created: false, unavailable: true };
    }
    return { created: true };
  } catch {
    return { created: false, unavailable: true };
  }
}

export async function firestorePatchDocWithToken(
  collection: string,
  docId: string,
  data: Record<string, any>,
  callerIdToken?: string
): Promise<boolean> {
  try {
    const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
    const updateMaskParams = Object.keys(data)
      .filter((k) => data[k] !== undefined)
      .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
      .join("&");
    const qs = updateMaskParams ? `?${updateMaskParams}` : "";
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}${qs}`;

    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    return res.ok;
  } catch {
    return false;
  }
}

async function loadPublicFirestoreHeaders(): Promise<{
  headers: Record<string, string>;
  projectId: string;
  databaseId: string;
}> {
  const fbCfg = loadFirebaseConfig();
  if (isFirebaseAdminConfigured()) {
    const { accessToken, projectId, databaseId } = await getGoogleAdminAccessToken();
    return {
      headers: { Authorization: `Bearer ${accessToken}` },
      projectId,
      databaseId,
    };
  }
  const headers: Record<string, string> = {};
  if (fbCfg.apiKey) {
    headers["X-Goog-Api-Key"] = fbCfg.apiKey;
  }
  return {
    headers,
    projectId: fbCfg.projectId,
    databaseId: fbCfg.firestoreDatabaseId,
  };
}

function buildFirestoreDocumentName(
  projectId: string,
  databaseId: string,
  ...pathSegments: string[]
): string {
  const encodedPath = pathSegments.map((s) => encodeURIComponent(s)).join("/");
  return `projects/${projectId}/databases/${databaseId}/documents/${encodedPath}`;
}

export interface AtomicCommitWriteSpec {
  type: "set" | "patch" | "delete" | "transform_increment";
  path: string[];
  data?: Record<string, any>;
  updateMaskFields?: string[];
  precondition?: {
    exists?: boolean;
    updateTime?: string;
  };
  increments?: Array<{ fieldPath: string; delta: number }>;
}

export async function firestoreCommitAtomicWrites(
  specs: AtomicCommitWriteSpec[],
  callerIdToken?: string
): Promise<{ committed: boolean; conflict?: boolean; status: number }> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:commit`;

  const writes: any[] = specs.map((spec) => {
    const name = buildFirestoreDocumentName(projectId, databaseId, ...spec.path);
    const currentDocument =
      spec.precondition && (spec.precondition.exists !== undefined || spec.precondition.updateTime)
        ? {
            ...(spec.precondition.exists !== undefined ? { exists: spec.precondition.exists } : {}),
            ...(spec.precondition.updateTime ? { updateTime: spec.precondition.updateTime } : {}),
          }
        : undefined;

    if (spec.type === "delete") {
      return {
        delete: name,
        ...(currentDocument ? { currentDocument } : {}),
      };
    }

    if (spec.type === "transform_increment") {
      return {
        transform: {
          document: name,
          fieldTransforms: (spec.increments || []).map((inc) => ({
            fieldPath: inc.fieldPath,
            increment: Number.isInteger(inc.delta)
              ? { integerValue: String(inc.delta) }
              : { doubleValue: inc.delta },
          })),
        },
        ...(currentDocument ? { currentDocument } : {}),
      };
    }

    const encodedFields = encodeFirestoreFields(spec.data || {});
    const maskPaths =
      spec.type === "patch"
        ? spec.updateMaskFields || Object.keys(spec.data || {}).filter((k) => spec.data?.[k] !== undefined)
        : undefined;

    return {
      update: {
        name,
        fields: encodedFields,
      },
      ...(maskPaths && maskPaths.length > 0 ? { updateMask: { fieldPaths: maskPaths } } : {}),
      ...(currentDocument ? { currentDocument } : {}),
    };
  });

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({ writes }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (res.status === 409 || res.status === 412) {
    return { committed: false, conflict: true, status: res.status };
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.warn(`[Firestore Commit] Failed (${res.status}): ${errText.slice(0, 200)}`);
    return { committed: false, status: res.status };
  }
  return { committed: true, status: res.status };
}

export async function firestoreSetDocWithToken(
  collection: string,
  docId: string,
  data: Record<string, any>,
  callerIdToken?: string
): Promise<boolean> {
  try {
    const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;

    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    return res.ok;
  } catch {
    return false;
  }
}

export async function firestoreSetSubdocWithToken(
  collection: string,
  docId: string,
  subcollection: string,
  subDocId: string,
  data: Record<string, any>,
  callerIdToken?: string
): Promise<boolean> {
  try {
    const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}/${encodeURIComponent(subcollection)}/${encodeURIComponent(subDocId)}`;

    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({ fields: encodeFirestoreFields(data) }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    return res.ok;
  } catch {
    return false;
  }
}

export async function firestoreListSubcollectionWithToken(
  collection: string,
  docId: string,
  subcollection: string,
  callerIdToken?: string,
  maxDocs = 200
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}/${encodeURIComponent(subcollection)}?pageSize=${Math.min(300, Math.max(1, maxDocs))}`;

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });
  if (res.status === 404 || res.status === 403) return [];
  if (!res.ok) return [];
  const json: any = await res.json();
  const docs = Array.isArray(json?.documents) ? json.documents : [];
  return docs
    .filter((d: any) => d?.fields)
    .map((d: any) => {
      const parts = String(d.name || "").split("/");
      return {
        id: parts[parts.length - 1] || "",
        data: decodeFirestoreFields(d.fields),
      };
    })
    .filter((item: any) => Boolean(item.id));
}

export async function firestoreQueryByFieldWithToken(
  collection: string,
  field: string,
  value: any,
  callerIdToken?: string,
  limit = 100
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: {
          fieldFilter: {
            field: { fieldPath: field },
            op: "EQUAL",
            value: toFirestoreValue(value),
          },
        },
        limit: Math.min(300, Math.max(1, limit)),
      },
    }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) return [];
  const rows: any[] = await res.json();
  const out: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.fields) {
      const parts = String(row.document.name || "").split("/");
      const id = parts[parts.length - 1] || "";
      if (id) out.push({ id, data: decodeFirestoreFields(row.document.fields) });
    }
  }
  return out;
}

export async function firestoreQueryArrayContainsWithToken(
  collection: string,
  field: string,
  value: any,
  callerIdToken?: string,
  limit = 100
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: {
          fieldFilter: {
            field: { fieldPath: field },
            op: "ARRAY_CONTAINS",
            value: toFirestoreValue(value),
          },
        },
        limit: Math.min(300, Math.max(1, limit)),
      },
    }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) return [];
  const rows: any[] = await res.json();
  const out: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.fields) {
      const parts = String(row.document.name || "").split("/");
      const id = parts[parts.length - 1] || "";
      if (id) out.push({ id, data: decodeFirestoreFields(row.document.fields) });
    }
  }
  return out;
}

export async function firestoreQueryApplicationsForTutor(
  tutorId: string,
  callerIdToken?: string,
  limit = 150
): Promise<Array<{ tuitionId: string; id: string; data: Record<string, any> }>> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "applications", allDescendants: true }],
        where: {
          fieldFilter: {
            field: { fieldPath: "tutorId" },
            op: "EQUAL",
            value: toFirestoreValue(tutorId),
          },
        },
        limit: Math.min(300, Math.max(1, limit)),
      },
    }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) return [];
  const rows: any[] = await res.json();
  const out: Array<{ tuitionId: string; id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.fields) {
      const parts = String(row.document.name || "").split("/");
      // .../documents/tuitions/{tuitionId}/applications/{appId}
      const appId = parts[parts.length - 1] || "";
      const tuitionId = parts.length >= 4 ? parts[parts.length - 3] : "";
      if (appId && tuitionId) {
        out.push({ tuitionId, id: appId, data: decodeFirestoreFields(row.document.fields) });
      }
    }
  }
  return out;
}

export async function firestoreQueryVerifiedPublicTutors(
  limit = 150
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
  const { headers, projectId, databaseId } = await loadPublicFirestoreHeaders();

  // 1. Prefer dedicated sanitized `public_tutors` projection collection
  try {
    const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
    const pubRes = await fetch(queryUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "public_tutors" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "isVerified" },
              op: "EQUAL",
              value: toFirestoreValue(true),
            },
          },
          limit: safeLimit,
        },
      }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    if (pubRes.ok) {
      const rows: any[] = await pubRes.json();
      const results: Array<{ id: string; data: Record<string, any> }> = [];
      for (const row of rows) {
        if (row?.document?.fields) {
          const nameParts = String(row.document.name || "").split("/");
          const id = nameParts[nameParts.length - 1] || "";
          if (id) {
            results.push({ id, data: decodeFirestoreFields(row.document.fields) });
          }
        }
      }
      if (results.length > 0) {
        return results;
      }
    }
  } catch {
    // Fall through to Admin fallback if public_tutors is empty or unreachable
  }

  // 2. Trusted backend Admin fallback (never exposes raw fields; caller projects via pickPublicTutorFields)
  if (!isFirebaseAdminConfigured()) {
    return [];
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "users" }],
        where: {
          compositeFilter: {
            op: "AND",
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: "role" },
                  op: "EQUAL",
                  value: toFirestoreValue("tutor"),
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: "isVerified" },
                  op: "EQUAL",
                  value: toFirestoreValue(true),
                },
              },
            ],
          },
        },
        limit: safeLimit,
      },
    }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore public tutors query failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const rows: any[] = await res.json();
  const results: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.fields) {
      const nameParts = String(row.document.name || "").split("/");
      const id = nameParts[nameParts.length - 1] || "";
      if (id) {
        results.push({
          id,
          data: decodeFirestoreFields(row.document.fields),
        });
      }
    }
  }
  return results;
}

export async function firestoreGetPublicTutorById(
  tutorId: string
): Promise<{ id: string; data: Record<string, any> } | null> {
  const cleanId = String(tutorId || "").trim();
  if (!cleanId) return null;
  const { headers, projectId, databaseId } = await loadPublicFirestoreHeaders();

  // 1. Check `public_tutors/{tutorId}` first
  try {
    const pubUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/public_tutors/${encodeURIComponent(cleanId)}`;
    const pubRes = await fetch(pubUrl, {
      headers,
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });
    if (pubRes.ok) {
      const json: any = await pubRes.json();
      if (json?.fields) {
        return { id: cleanId, data: decodeFirestoreFields(json.fields) };
      }
    }
  } catch {
    // Fall through
  }

  // 2. Admin-only fallback to `users/{tutorId}` (pre-backfill compatibility)
  if (!isFirebaseAdminConfigured()) {
    return null;
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(cleanId)}`;

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });
  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore public tutor GET failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const json: any = await res.json();
  if (!json?.fields) return null;
  return {
    id: cleanId,
    data: decodeFirestoreFields(json.fields),
  };
}

export async function firestoreQueryPublicTutorReviews(
  tutorId: string,
  limit = 30
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const cleanId = String(tutorId || "").trim();
  if (!cleanId) return [];
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 50);
  const { headers, projectId, databaseId } = await loadPublicFirestoreHeaders();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  // 1. Prefer sanitized `public_reviews` projection collection
  try {
    const pubRes = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "public_reviews" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "tutorId" },
              op: "EQUAL",
              value: toFirestoreValue(cleanId),
            },
          },
          limit: safeLimit,
        },
      }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    if (pubRes.ok) {
      const rows: any[] = await pubRes.json();
      const results: Array<{ id: string; data: Record<string, any> }> = [];
      for (const row of rows) {
        if (row?.document?.fields) {
          const nameParts = String(row.document.name || "").split("/");
          const id = nameParts[nameParts.length - 1] || "";
          if (id) {
            results.push({ id, data: decodeFirestoreFields(row.document.fields) });
          }
        }
      }
      if (results.length > 0) {
        return results;
      }
    }
  } catch {
    // Fall through
  }

  // 2. Admin-only fallback to rated `sessions` (never accessible anonymously once rules lock sessions)
  if (!isFirebaseAdminConfigured()) {
    return [];
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "sessions" }],
        where: {
          compositeFilter: {
            op: "AND",
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: "tutorId" },
                  op: "EQUAL",
                  value: toFirestoreValue(cleanId),
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: "rating" },
                  op: "GREATER_THAN",
                  value: toFirestoreValue(0),
                },
              },
            ],
          },
        },
        limit: safeLimit,
      },
    }),
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });

  if (res.status === 403) {
    return [];
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Firestore public tutor reviews query failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const rows: any[] = await res.json();
  const results: Array<{ id: string; data: Record<string, any> }> = [];
  for (const row of rows) {
    if (row?.document?.fields) {
      const nameParts = String(row.document.name || "").split("/");
      const id = nameParts[nameParts.length - 1] || "";
      if (id) {
        results.push({
          id,
          data: decodeFirestoreFields(row.document.fields),
        });
      }
    }
  }
  return results;
}

export async function firestoreQueryPublicTuitions(
  limit = 120
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
  const { headers, projectId, databaseId } = await loadPublicFirestoreHeaders();

  // 1. Prefer `public_tuitions` collection
  try {
    const pubUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/public_tuitions?pageSize=${safeLimit}`;
    const pubRes = await fetch(pubUrl, {
      headers,
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });
    if (pubRes.ok) {
      const json: any = await pubRes.json();
      const docs = Array.isArray(json?.documents) ? json.documents : [];
      if (docs.length > 0) {
        return docs
          .filter((d: any) => d?.fields)
          .map((d: any) => {
            const parts = String(d.name || "").split("/");
            return { id: parts[parts.length - 1] || "", data: decodeFirestoreFields(d.fields) };
          })
          .filter((item: any) => Boolean(item.id));
      }
    }
  } catch {
    // Fall through
  }

  // 2. Admin fallback to `tuitions` if pre-backfill (always sanitized via pickPublicTuitionFields before returning)
  if (!isFirebaseAdminConfigured()) {
    return [];
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/tuitions?pageSize=${safeLimit}`;
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const json: any = await res.json();
  const docs = Array.isArray(json?.documents) ? json.documents : [];
  return docs
    .filter((d: any) => d?.fields)
    .map((d: any) => {
      const parts = String(d.name || "").split("/");
      return { id: parts[parts.length - 1] || "", data: decodeFirestoreFields(d.fields) };
    })
    .filter((item: any) => Boolean(item.id));
}

export async function firestoreGetPublicTuitionById(
  tuitionId: string
): Promise<{ id: string; data: Record<string, any> } | null> {
  const cleanId = String(tuitionId || "").trim();
  if (!cleanId) return null;
  const { headers, projectId, databaseId } = await loadPublicFirestoreHeaders();

  try {
    const pubUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/public_tuitions/${encodeURIComponent(cleanId)}`;
    const pubRes = await fetch(pubUrl, {
      headers,
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });
    if (pubRes.ok) {
      const json: any = await pubRes.json();
      if (json?.fields) {
        return { id: cleanId, data: decodeFirestoreFields(json.fields) };
      }
    }
  } catch {
    // Fall through
  }

  if (!isFirebaseAdminConfigured()) {
    return null;
  }

  for (const col of ["tuitions", "tuition_posts"]) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${col}/${encodeURIComponent(cleanId)}`;
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const json: any = await res.json();
        if (json?.fields) {
          return { id: cleanId, data: decodeFirestoreFields(json.fields) };
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

export async function firestoreGetPublicSystemDoc(
  docId: string
): Promise<Record<string, any> | null> {
  try {
    const cleanId = String(docId || "").trim();
    if (!cleanId) return null;
    const { headers, projectId, databaseId } = await loadPublicFirestoreHeaders();
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/system/${encodeURIComponent(cleanId)}`;
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });
    if (res.status === 404 || res.status === 403) return null;
    if (!res.ok) return null;
    const json: any = await res.json();
    if (!json?.fields) return null;
    return decodeFirestoreFields(json.fields);
  } catch {
    return null;
  }
}

export async function firestoreDeleteDocWithToken(
  collection: string,
  docId: string,
  callerIdToken?: string
): Promise<boolean> {
  try {
    const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      method: "DELETE",
      headers,
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export async function firestoreQueryUsersByPhoneVariants(
  phoneVariants: string[],
  callerIdToken?: string
): Promise<{ checked: boolean; records: Array<{ id: string; data: Record<string, any> }> }> {
  const cleanVariants = Array.from(new Set(phoneVariants.map((v) => String(v || "").trim()).filter(Boolean))).slice(0, 10);
  if (cleanVariants.length === 0) {
    return { checked: true, records: [] };
  }

  let authHeaders: { headers: Record<string, string>; projectId: string; databaseId: string };
  try {
    authHeaders = await loadFirestoreAuthHeaders(callerIdToken);
  } catch {
    return { checked: false, records: [] };
  }

  const { headers, projectId, databaseId } = authHeaders;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "users" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "phone" },
              op: "IN",
              value: {
                arrayValue: {
                  values: cleanVariants.map((v) => toFirestoreValue(v)),
                },
              },
            },
          },
          limit: 20,
        },
      }),
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      return { checked: false, records: [] };
    }

    const rows: any[] = await res.json();
    const records: Array<{ id: string; data: Record<string, any> }> = [];
    for (const row of rows) {
      if (row?.document?.fields) {
        const nameParts = String(row.document.name || "").split("/");
        const id = nameParts[nameParts.length - 1] || "";
        if (id) {
          records.push({
            id,
            data: decodeFirestoreFields(row.document.fields),
          });
        }
      }
    }
    return { checked: true, records };
  } catch {
    return { checked: false, records: [] };
  }
}

export async function firestoreListCollectionWithToken(
  collection: string,
  callerIdToken?: string,
  maxDocs = 3000
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const { headers, projectId, databaseId } = await loadFirestoreAuthHeaders(callerIdToken);
  const results: Array<{ id: string; data: Record<string, any> }> = [];
  let pageToken = "";

  while (results.length < maxDocs) {
    const pageSize = Math.min(300, maxDocs - results.length);
    const params = new URLSearchParams({ pageSize: String(pageSize) });
    if (pageToken) params.set("pageToken", pageToken);

    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(collection)}?${params.toString()}`;
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(EXTERNAL_FETCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Firestore list ${collection} failed (${res.status}): ${errText.slice(0, 200)}`);
    }

    const json: any = await res.json();
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    for (const docItem of docs) {
      if (docItem?.fields) {
        const nameParts = String(docItem.name || "").split("/");
        const id = nameParts[nameParts.length - 1] || "";
        if (id) {
          results.push({
            id,
            data: decodeFirestoreFields(docItem.fields),
          });
        }
      }
    }

    if (!json?.nextPageToken || docs.length === 0) break;
    pageToken = String(json.nextPageToken);
  }

  return results;
}



