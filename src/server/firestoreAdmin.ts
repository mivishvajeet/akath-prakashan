import fs from 'node:fs';
import {
  initializeApp as initializeAdminApp,
  getApps as getAdminApps,
  getApp as getAdminApp,
  cert,
  applicationDefault,
  type App as AdminApp,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth as getAdminAuth, type Auth as AdminAuth } from 'firebase-admin/auth';
import { Firestore as CloudFirestore } from '@google-cloud/firestore';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { ExternalAccountClient, GoogleAuth } from 'google-auth-library';

export type CredentialSource =
  | 'emulator'
  | 'service-account-json-env'
  | 'vercel-workload-identity-federation'
  | 'google-application-credentials-file'
  | 'application-default-credentials'
  | 'none';

export type PersistenceEngine = 'firebase-firestore' | 'local-json-snapshot';

export interface AdminFirestoreAccessStatus {
  adminAppInitialized: boolean;
  authReady: boolean;
  firestoreReady: boolean;
  credentialSource: CredentialSource;
  emulatorHost: string | null;
  projectId: string;
  firestoreDatabaseId: string;
  serverReadWriteCapable: boolean;
  lastReadWriteCheckAt: string | null;
  lastReadWriteError: string | null;
  setupRequirement: string | null;
}

let cachedAdminApp: AdminApp | null = null;
let cachedAuthApp: AdminApp | null = null;
let cachedFirestore: Firestore | null = null;
let detectedCredentialSource: CredentialSource = 'none';
let initErrorMessage: string | null = null;
let lastReadWriteVerified = false;
let lastReadWriteCheckAt: string | null = null;
let lastReadWriteError: string | null = null;
let latestVercelOidcToken: string | null = null;

/** Set from the trusted Vercel function request before Firestore is initialized. */
export function setVercelOidcToken(token: string | null): void {
  latestVercelOidcToken = token?.trim() || null;
}

const FIRESTORE_ADMIN_APP_NAME = 'akath-admin-firestore';

function resolveServiceAccountFromEnv(): {
  credential: ReturnType<typeof cert> | ReturnType<typeof applicationDefault> | null;
  googleAuth?: GoogleAuth;
  source: CredentialSource;
  error?: string;
} {
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return { credential: null, source: 'emulator' };
  }

  const inlineJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (inlineJson) {
    try {
      const parsed = JSON.parse(inlineJson) as ServiceAccount;
      return { credential: cert(parsed), source: 'service-account-json-env' };
    } catch (err) {
      return {
        credential: null,
        source: 'none',
        error: `Invalid FIREBASE_SERVICE_ACCOUNT_JSON: ${err instanceof Error ? err.message : 'parse failed'}`,
      };
    }
  }

  const projectNumber = process.env.GCP_PROJECT_NUMBER?.trim();
  const poolId = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID?.trim();
  const providerId = process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID?.trim();
  const serviceAccountEmail = process.env.GCP_SERVICE_ACCOUNT_EMAIL?.trim();

  if (process.env.VERCEL && projectNumber && poolId && providerId && serviceAccountEmail) {
    try {
      const authClient = ExternalAccountClient.fromJSON({
        type: 'external_account',
        audience: `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${poolId}/providers/${providerId}`,
        subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
        token_url: 'https://sts.googleapis.com/v1/token',
        service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${serviceAccountEmail}:generateAccessToken`,
        subject_token_supplier: {
          getSubjectToken: async () => {
            if (!latestVercelOidcToken) {
              throw new Error('Vercel OIDC token is missing from the current function request.');
            }
            return latestVercelOidcToken;
          },
        },
      });

      if (!authClient) {
        throw new Error('Google Auth Library could not create an external account client.');
      }

      return {
        source: 'vercel-workload-identity-federation',
        credential: null,
        googleAuth: new GoogleAuth({
          authClient,
          projectId: firebaseConfig.projectId,
        }),
      };
    } catch (err) {
      return {
        credential: null,
        source: 'none',
        error: `Failed to initialize Vercel Workload Identity Federation: ${err instanceof Error ? err.message : 'unknown error'}`,
      };
    }
  }

  const gacPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (gacPath) {
    try {
      if (!fs.existsSync(gacPath)) {
        return {
          credential: null,
          source: 'none',
          error: `GOOGLE_APPLICATION_CREDENTIALS file not found at ${gacPath}`,
        };
      }
      const raw = fs.readFileSync(gacPath, 'utf-8');
      const parsed = JSON.parse(raw) as ServiceAccount;
      return { credential: cert(parsed), source: 'google-application-credentials-file' };
    } catch (err) {
      return {
        credential: null,
        source: 'none',
        error: `Failed to load GOOGLE_APPLICATION_CREDENTIALS: ${err instanceof Error ? err.message : 'invalid JSON'}`,
      };
    }
  }

  // Check standard gcloud ADC file without triggering metadata server network hangs
  const homeDir = process.env.HOME || process.env.USERPROFILE || '';
  const adcFile = homeDir
    ? `${homeDir}/.config/gcloud/application_default_credentials.json`
    : '';
  if (adcFile && fs.existsSync(adcFile)) {
    return {
      credential: applicationDefault(),
      source: 'application-default-credentials',
    };
  }

  return {
    credential: null,
    source: 'none',
    error:
      'No server-side Firebase credentials found. Set GOOGLE_APPLICATION_CREDENTIALS, FIREBASE_SERVICE_ACCOUNT_JSON, or FIRESTORE_EMULATOR_HOST.',
  };
}

/**
 * Returns an IAM-free Firebase Admin Auth instance (projectId only) for
 * cryptographic RS256 ID token verification.
 */
export function getIamFreeAdminAuthInstance(): AdminAuth {
  if (!cachedAuthApp) {
    cachedAuthApp = getAdminApps().some((a) => a.name === '[DEFAULT]')
      ? getAdminApp()
      : initializeAdminApp({ projectId: firebaseConfig.projectId });
  }
  return getAdminAuth(cachedAuthApp);
}

/**
 * Initializes and returns the Firebase Admin Firestore instance ONLY when
 * valid server credentials (service account / ADC) or FIRESTORE_EMULATOR_HOST
 * are present. Returns null otherwise so callers never silently pretend
 * Firestore is active.
 */
export function getAdminFirestore(): Firestore | null {
  if (cachedFirestore) return cachedFirestore;

  const resolved = resolveServiceAccountFromEnv();
  detectedCredentialSource = resolved.source;

  if (resolved.source === 'none') {
    initErrorMessage =
      resolved.error ||
      'Server-side Firestore Admin SDK requires service-account credentials or FIRESTORE_EMULATOR_HOST.';
    return null;
  }

  try {
    const dbId = firebaseConfig.firestoreDatabaseId;

    // firebase-admin/firestore rejects custom OAuth/WIF credential objects, so
    // construct the underlying @google-cloud/firestore client directly with
    // GoogleAuth wrapping ExternalAccountClient for Vercel OIDC federation.
    if (resolved.source === 'vercel-workload-identity-federation' && resolved.googleAuth) {
      const firestoreSettings = {
        projectId: firebaseConfig.projectId,
        ...(dbId && dbId !== '(default)' ? { databaseId: dbId } : {}),
        auth: resolved.googleAuth,
      };
      cachedFirestore = new CloudFirestore(
        firestoreSettings as ConstructorParameters<typeof CloudFirestore>[0]
      ) as unknown as Firestore;
      initErrorMessage = null;
      return cachedFirestore;
    }

    const existing = getAdminApps().find((a) => a.name === FIRESTORE_ADMIN_APP_NAME);
    if (existing) {
      cachedAdminApp = existing;
    } else if (resolved.source === 'emulator') {
      cachedAdminApp = initializeAdminApp(
        { projectId: firebaseConfig.projectId },
        FIRESTORE_ADMIN_APP_NAME
      );
    } else if (resolved.credential) {
      cachedAdminApp = initializeAdminApp(
        {
          credential: resolved.credential,
          projectId: firebaseConfig.projectId,
        },
        FIRESTORE_ADMIN_APP_NAME
      );
    }

    if (!cachedAdminApp) {
      initErrorMessage = 'Failed to initialize Firebase Admin app for Firestore.';
      return null;
    }

    cachedFirestore =
      dbId && dbId !== '(default)' && resolved.source !== 'emulator'
        ? getFirestore(cachedAdminApp, dbId)
        : getFirestore(cachedAdminApp);

    initErrorMessage = null;
    return cachedFirestore;
  } catch (err) {
    initErrorMessage =
      err instanceof Error ? err.message : 'Failed to initialize Admin Firestore';
    cachedFirestore = null;
    return null;
  }
}

/**
 * Performs an actual server-side Firestore read/write capability check using
 * the Admin SDK (never fakes success when credentials are missing).
 */
export async function verifyAdminFirestoreReadWrite(): Promise<{
  capable: boolean;
  checkedAt: string;
  error: string | null;
}> {
  const checkedAt = new Date().toISOString();
  const db = getAdminFirestore();
  if (!db) {
    lastReadWriteVerified = false;
    lastReadWriteCheckAt = checkedAt;
    lastReadWriteError =
      initErrorMessage ||
      'Admin Firestore SDK is not initialized (missing credentials or emulator).';
    return {
      capable: false,
      checkedAt,
      error: lastReadWriteError,
    };
  }

  try {
    const probeRef = db.collection('_server_health').doc('probe');
    await probeRef.set(
      {
        projectId: firebaseConfig.projectId,
        checkedAt,
        source: detectedCredentialSource,
      },
      { merge: true }
    );
    const snap = await probeRef.get();
    lastReadWriteVerified = snap.exists;
    lastReadWriteCheckAt = checkedAt;
    lastReadWriteError = snap.exists ? null : 'Probe write succeeded but read returned empty.';
    return {
      capable: snap.exists,
      checkedAt,
      error: lastReadWriteError,
    };
  } catch (err) {
    lastReadWriteVerified = false;
    lastReadWriteCheckAt = checkedAt;
    lastReadWriteError =
      err instanceof Error ? err.message : 'Firestore Admin read/write failed';
    return {
      capable: false,
      checkedAt,
      error: lastReadWriteError,
    };
  }
}

export function getAdminFirestoreAccessStatus(): AdminFirestoreAccessStatus {
  const db = getAdminFirestore();
  const setupRequirement = db
    ? null
    : 'Configure Vercel Workload Identity Federation (GCP_PROJECT_NUMBER, GCP_WORKLOAD_IDENTITY_POOL_ID, GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID, GCP_SERVICE_ACCOUNT_EMAIL), GOOGLE_APPLICATION_CREDENTIALS, FIREBASE_SERVICE_ACCOUNT_JSON, or FIRESTORE_EMULATOR_HOST to enable server-side Firestore persistence.';

  return {
    adminAppInitialized: Boolean(cachedAdminApp || cachedAuthApp || cachedFirestore),
    authReady: true,
    firestoreReady: Boolean(db),
    credentialSource: detectedCredentialSource,
    emulatorHost: process.env.FIRESTORE_EMULATOR_HOST || null,
    projectId: firebaseConfig.projectId,
    firestoreDatabaseId: firebaseConfig.firestoreDatabaseId || '(default)',
    serverReadWriteCapable: Boolean(db) && lastReadWriteVerified,
    lastReadWriteCheckAt,
    lastReadWriteError: db ? lastReadWriteError : initErrorMessage,
    setupRequirement,
  };
}

export function getActivePersistenceEngine(): PersistenceEngine {
  const status = getAdminFirestoreAccessStatus();
  return status.firestoreReady && status.serverReadWriteCapable
    ? 'firebase-firestore'
    : 'local-json-snapshot';
}

/**
 * Resets cached Admin Firestore state (intended for unit/integration tests).
 */
export function resetAdminFirestoreCacheForTests(): void {
  cachedFirestore = null;
  cachedAdminApp = null;
  detectedCredentialSource = 'none';
  initErrorMessage = null;
  lastReadWriteVerified = false;
  lastReadWriteCheckAt = null;
  lastReadWriteError = null;
}

