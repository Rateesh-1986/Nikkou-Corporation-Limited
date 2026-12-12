import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createAuthInstance(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuthInstance();
// CRITICAL: Explicit firestoreDatabaseId binding per firebase-integration-rpc
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Guard against @firebase/auth@13.5.0 detached PopupOperation.onAuthEvent unhandled rejection
// when window.closed polling or cancellation races with an in-flight signInWithIdp exchange.
if (typeof window !== 'undefined') {
  const win = window as Window & { __nikkouAuthRejectionGuard?: boolean };
  if (!win.__nikkouAuthRejectionGuard) {
    win.__nikkouAuthRejectionGuard = true;
    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : '';
      if (msg.includes('Pending promise was never set')) {
        event.preventDefault();
      }
    });
  }
}

let prewarmPromise: Promise<void> | null = null;
let activeSignInPromise: Promise<User | null> | null = null;

export function prewarmPopupAuth(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (prewarmPromise) return prewarmPromise;

  prewarmPromise = (async () => {
    try {
      await auth.authStateReady();
      const internalAuth = auth as Auth & {
        _popupRedirectResolver?: {
          _initialize?: (authInstance: Auth) => Promise<unknown>;
        };
      };
      if (typeof internalAuth._popupRedirectResolver?._initialize === 'function') {
        await internalAuth._popupRedirectResolver._initialize(auth);
      }
    } catch {
      prewarmPromise = null;
    }
  })();

  return prewarmPromise;
}

function formatGoogleSignInError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error || '');

  switch (code) {
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site and click Continue again.';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before authentication finished. Please try again.';
    case 'auth/cancelled-popup-request':
      return 'A previous sign-in request was interrupted. Please click Continue once to sign in.';
    case 'auth/unauthorized-domain':
      return 'This preview domain is not authorized for Firebase Google Sign-In. Please check Firebase Authentication authorized domains.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is disabled or blocked in this iframe. Please enable cookies/site storage or open the app in a new tab.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Google authentication. Please check your connection and try again.';
    default:
      if (message.includes('Pending promise was never set')) {
        return 'The Google sign-in session was interrupted before completing. Please click Continue to try again.';
      }
      return message || 'Google Sign-In failed. Please try again.';
  }
}

export async function signInWithGooglePopup(): Promise<User | null> {
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  activeSignInPromise = (async () => {
    try {
      const result = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver
      );
      return result.user;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      const message = error instanceof Error ? error.message : String(error || '');

      const isRaceError =
        message.includes('Pending promise was never set') ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/popup-closed-by-user';

      if (isRaceError) {
        // Give any in-flight signInWithIdp exchange a brief window to finish updating auth.currentUser
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        if (auth.currentUser) {
          return auth.currentUser;
        }
      }

      throw new Error(formatGoogleSignInError(error));
    } finally {
      activeSignInPromise = null;
    }
  })();

  return activeSignInPromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied or not found still confirms live server connectivity
    return true;
  }
}
