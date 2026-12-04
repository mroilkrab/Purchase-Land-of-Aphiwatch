import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { LandPlot, PortfolioSettings } from '../types/land';

// Support both firebase-applet-config.json and Vite environment variables (Vercel deploy)
const rawConfig = (firebaseConfig as any) || {};
export const activeFirebaseConfig = {
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || rawConfig.projectId || 'gen-lang-client-0888631165',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || rawConfig.appId || '',
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || rawConfig.apiKey || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || rawConfig.authDomain || 'gen-lang-client-0888631165.firebaseapp.com',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || rawConfig.storageBucket || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || rawConfig.messagingSenderId || '',
  oAuthClientId: import.meta.env.VITE_FIREBASE_OAUTH_CLIENT_ID || rawConfig.oAuthClientId || '',
  firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || rawConfig.firestoreDatabaseId || '',
};

const app = !getApps().length ? initializeApp(activeFirebaseConfig) : getApp();
export const auth = getAuth(app);
export const db = activeFirebaseConfig.firestoreDatabaseId
  ? getFirestore(app, activeFirebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

export const SHARED_PORTFOLIO_DOC_ID = 'apiwat_portfolio_shared';
export const CLIENT_SESSION_ID =
  typeof window !== 'undefined'
    ? `sess-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
    : 'server-sess';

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

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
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
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionValidated = false;
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionValidated) return true;
  connectionValidated = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (Firestore offline).');
      return false;
    }
    return true;
  }
}

// Base Provider: Standard Google Sign-In (Email, Profile)
export const baseGoogleProvider = new GoogleAuthProvider();
baseGoogleProvider.setCustomParameters({
  prompt: 'select_account',
});

// Elevated Provider: Only requested when user connects Google Sheets / Drive
export const sheetsGoogleProvider = new GoogleAuthProvider();
sheetsGoogleProvider.addScope('https://www.googleapis.com/auth/spreadsheets');
sheetsGoogleProvider.addScope('https://www.googleapis.com/auth/drive.file');
sheetsGoogleProvider.setCustomParameters({
  prompt: 'consent',
});

const TOKEN_STORAGE_KEY = 'google_oauth_access_token_v1';
const SHEETS_TOKEN_STORAGE_KEY = 'google_oauth_sheets_token_v1';

let cachedAccessToken: string | null = (() => {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY) || null;
  } catch (e) {
    return null;
  }
})();

let cachedSheetsAccessToken: string | null = (() => {
  try {
    return sessionStorage.getItem(SHEETS_TOKEN_STORAGE_KEY) || localStorage.getItem(SHEETS_TOKEN_STORAGE_KEY) || null;
  } catch (e) {
    return null;
  }
})();

export interface GoogleAuthErrorInfo {
  code: string;
  originalMessage: string;
  currentHostname: string;
  currentOrigin: string;
  projectId: string;
  authDomain: string;
  isUnauthorizedDomain: boolean;
  isPopupBlocked: boolean;
  isCancelled: boolean;
  isUnverifiedApp: boolean;
  title: string;
  descriptionThai: string;
  stepsToFix: string[];
  firebaseConsoleUrl: string;
  googleCloudConsoleUrl: string;
  googleCloudConsentUrl: string;
}

export const getDomainDiagnosticInfo = () => {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  const isVercel = hostname.includes('vercel.app');
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
  const projectId = activeFirebaseConfig.projectId;
  return {
    hostname,
    origin,
    isVercel,
    isLocalhost,
    projectId,
    authDomain: activeFirebaseConfig.authDomain,
    firebaseConsoleSettingsUrl: `https://console.firebase.google.com/project/${projectId}/authentication/settings`,
    googleCloudConsoleCredentialsUrl: `https://console.cloud.google.com/apis/credentials?project=${projectId}`,
    googleCloudConsentUrl: `https://console.cloud.google.com/apis/credentials/consent?project=${projectId}`,
  };
};

export const parseGoogleAuthError = (error: any): GoogleAuthErrorInfo => {
  const code = error?.code || 'auth/unknown-error';
  const originalMessage = error?.message || String(error);
  const diag = getDomainDiagnosticInfo();

  const msgLower = (originalMessage + ' ' + code).toLowerCase();
  const isUnauthorizedDomain = code === 'auth/unauthorized-domain';
  const isPopupBlocked = code === 'auth/popup-blocked';
  const isCancelled = code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
  const isUnverifiedApp =
    msgLower.includes('access_denied') ||
    msgLower.includes('unverified') ||
    msgLower.includes('blocked') ||
    msgLower.includes('verification') ||
    msgLower.includes("developer hasn't given you access") ||
    msgLower.includes('ยังไม่ผ่านกระบวนการยืนยัน');

  let title = 'ไม่สามารถเชื่อมต่อบัญชี Google ได้';
  let descriptionThai = originalMessage;
  let stepsToFix: string[] = [];

  if (isUnverifiedApp) {
    title = 'การเข้าถึงถูกบล็อก: ยังไม่ผ่านกระบวนการยืนยันตัวตนของ Google (Unverified App)';
    descriptionThai =
      'Google บล็อกไม่ให้อีเมลอื่นล็อกอินเนื่องจากมีการขอสิทธิ์ Google Sheets / Drive (Sensitive Scope) ขณะที่สถานะโครงการใน Google Cloud Console อยู่ในโหมดทดสอบ (Testing Mode)';
    stepsToFix = [
      '1. ให้ล็อกอินด้วย "เข้าสู่ระบบโหมดมาตรฐาน (Standard Login)" ซึ่งจะขอเฉพาะสิทธิ์อีเมลและโปรไฟล์ ทำให้ทุกล็อกอินผ่านได้ 100% โดยไม่ต้องขอสิทธิ์ Sheets',
      '2. หากต้องการให้บัญชีนี้ซิงค์ Google Sheets ได้ด้วย: เจ้าของระบบเปิด Google Cloud Console -> APIs & Services -> OAuth consent screen',
      '3. ในหัวข้อ "Test users (ผู้ใช้ทดสอบ)" ให้กด "+ ADD USERS" แล้วกรอกอีเมลนี้ลงไป จากนั้นกด Save',
      '4. หรือเปลี่ยนสถานะ Publishing status จาก "Testing" เป็น "Publish App" เพื่อให้ทุกบัญชีเข้าใช้งานได้',
    ];
  } else if (isUnauthorizedDomain) {
    title = 'โดเมน Vercel ยังไม่ได้รับอนุญาตใน Firebase Console';
    descriptionThai = `ระบบ Firebase ไม่อนุญาตให้ล็อกอินจากโดเมน "${diag.hostname}" เนื่องจากยังไม่ได้เพิ่มชื่อโดเมนนี้ในรายการ Authorized Domains ของ Firebase`;
    stepsToFix = [
      `1. กดปุ่ม "คัดลอกโดเมน" เพื่อคัดลอก: ${diag.hostname}`,
      `2. เปิด Firebase Console ไปที่แท็บ "การตั้งค่า (Settings)" -> หัวข้อ "โดเมนที่ได้รับอนุญาต (Authorized domains)"`,
      `3. กดปุ่ม "เพิ่มโดเมน (Add domain)" แล้ววาง "${diag.hostname}" จากนั้นกดบันทึก`,
      `4. กลับมาที่หน้านี้แล้วกดปุ่ม "ลองเข้าสู่ระบบ Google อีกครั้ง" ได้ทันที`,
    ];
  } else if (isPopupBlocked) {
    title = 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป (Pop-up Blocked)';
    descriptionThai = 'เบราว์เซอร์ของคุณป้องกันการเปิดหน้าต่างเข้าสู่ระบบ Google แบบป๊อปอัป';
    stepsToFix = [
      '1. สังเกตไอคอนแจ้งเตือนป๊อปอัปที่แถบ URL ของเบราว์เซอร์ (ด้านบนขวา)',
      '2. เลือก "อนุญาตป๊อปอัปเสมอสำหรับเว็บไซต์นี้ (Always allow pop-ups)"',
      '3. กดปุ่มเข้าสู่ระบบ Google ใหม่อีกครั้ง',
    ];
  } else if (code === 'auth/operation-not-allowed') {
    title = 'ยังไม่ได้เปิดใช้งาน Google Sign-in ใน Firebase';
    descriptionThai = 'ใน Firebase Console ยังไม่ได้เปิดใช้งานตัวเลือก Google เป็น Sign-in method';
    stepsToFix = [
      '1. เปิด Firebase Console -> Authentication -> แท็บ "Sign-in method"',
      '2. เลือก "Google" และกดเปิดใช้งาน (Enable)',
      '3. กรอกอีเมลสนับสนุนโครงการแล้วกดบันทึก',
    ];
  } else if (isCancelled) {
    title = 'ยกเลิกการเข้าสู่ระบบ';
    descriptionThai = 'หน้าต่างเข้าสู่ระบบ Google ถูกปิดก่อนทำรายการเสร็จสมบูรณ์';
    stepsToFix = ['กดปุ่มเข้าสู่ระบบ Google อีกครั้ง และเลือกบัญชี Google จนเสร็จสิ้นขั้นตอน'];
  }

  return {
    code,
    originalMessage,
    currentHostname: diag.hostname,
    currentOrigin: diag.origin,
    projectId: diag.projectId,
    authDomain: diag.authDomain,
    isUnauthorizedDomain,
    isPopupBlocked,
    isCancelled,
    isUnverifiedApp,
    title,
    descriptionThai,
    stepsToFix,
    firebaseConsoleUrl: diag.firebaseConsoleSettingsUrl,
    googleCloudConsoleUrl: diag.googleCloudConsoleCredentialsUrl,
    googleCloudConsentUrl: diag.googleCloudConsentUrl,
  };
};

export const googleSignIn = async (
  options?: { requestSheetsScope?: boolean }
): Promise<{ user: User; accessToken: string | null } | null> => {
  try {
    const targetProvider = options?.requestSheetsScope ? sheetsGoogleProvider : baseGoogleProvider;
    const result = await signInWithPopup(auth, targetProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);

    if (credential?.accessToken) {
      cachedAccessToken = credential.accessToken;
      try {
        sessionStorage.setItem(TOKEN_STORAGE_KEY, credential.accessToken);
        localStorage.setItem(TOKEN_STORAGE_KEY, credential.accessToken);
      } catch (e) {}

      if (options?.requestSheetsScope) {
        cachedSheetsAccessToken = credential.accessToken;
        try {
          sessionStorage.setItem(SHEETS_TOKEN_STORAGE_KEY, credential.accessToken);
          localStorage.setItem(SHEETS_TOKEN_STORAGE_KEY, credential.accessToken);
        } catch (e) {}
      }
    }

    return { user: result.user, accessToken: credential?.accessToken || cachedAccessToken };
  } catch (error: any) {
    const errorInfo = parseGoogleAuthError(error);
    error.authErrorInfo = errorInfo;
    console.error('Google Sign in error:', errorInfo);
    throw error;
  }
};

export const connectGoogleSheetsScope = async (): Promise<string | null> => {
  try {
    const res = await googleSignIn({ requestSheetsScope: true });
    return res?.accessToken || null;
  } catch (error: any) {
    console.error('Connect Google Sheets Scope error:', error);
    throw error;
  }
};

export const initAuth = (
  onLogin: (user: User) => void,
  onLogout: () => void
): (() => void) => {
  return onAuthStateChanged(auth, (currentUser) => {
    if (currentUser) {
      onLogin(currentUser);
    } else {
      onLogout();
    }
  });
};

export const getAccessToken = async (): Promise<string | null> => {
  if (cachedAccessToken) return cachedAccessToken;
  try {
    const stored = sessionStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(TOKEN_STORAGE_KEY);
    if (stored) {
      cachedAccessToken = stored;
      return stored;
    }
  } catch (e) {}
  return null;
};

export const getSheetsAccessToken = async (forcePrompt = false): Promise<string | null> => {
  if (!forcePrompt) {
    if (cachedSheetsAccessToken) return cachedSheetsAccessToken;
    try {
      const stored =
        sessionStorage.getItem(SHEETS_TOKEN_STORAGE_KEY) || localStorage.getItem(SHEETS_TOKEN_STORAGE_KEY);
      if (stored) {
        cachedSheetsAccessToken = stored;
        return stored;
      }
    } catch (e) {}
  }

  if (forcePrompt) {
    const token = await connectGoogleSheetsScope();
    return token;
  }

  return getAccessToken();
};

export const hasGrantedSheetsScope = (): boolean => {
  if (cachedSheetsAccessToken) return true;
  try {
    return !!(
      sessionStorage.getItem(SHEETS_TOKEN_STORAGE_KEY) || localStorage.getItem(SHEETS_TOKEN_STORAGE_KEY)
    );
  } catch (e) {
    return false;
  }
};

export const isInsufficientScopesError = (error: any): boolean => {
  const msg = (error?.message || String(error)).toLowerCase();
  return (
    msg.includes('insufficient authentication scopes') ||
    msg.includes('insufficient scopes') ||
    msg.includes('insufficient_scope') ||
    msg.includes('access_token_scope_insufficient') ||
    (msg.includes('403') && msg.includes('scope'))
  );
};

export const logoutGoogle = async () => {
  await signOut(auth);
  cachedAccessToken = null;
  cachedSheetsAccessToken = null;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(SHEETS_TOKEN_STORAGE_KEY);
    localStorage.removeItem(SHEETS_TOKEN_STORAGE_KEY);
  } catch (e) {}
};

// Strips undefined recursively because Firestore rejects `undefined` property values
const stripUndefinedDeep = <T>(val: T): T => {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, any>)) {
      if (v !== undefined) {
        clean[k] = stripUndefinedDeep(v);
      }
    }
    return clean as T;
  }
  return val;
};

/**
 * Ensures Firestore payload fits safely below the 1MB Firestore document limit.
 */
export const sanitizePlotsForFirestore = (plots: LandPlot[]): LandPlot[] => {
  const cleaned = stripUndefinedDeep(plots);
  try {
    const rawSize = new Blob([JSON.stringify(cleaned)]).size;
    if (rawSize < 800_000) {
      return cleaned;
    }
  } catch {
    // Fallback to sanitizing oversized data URLs
  }

  return cleaned.map((plot) => ({
    ...plot,
    images: plot.images?.map((img) => ({
      ...img,
      url:
        img.url && img.url.startsWith('data:') && img.url.length > 1200
          ? `[image_stored_locally_${img.id}]`
          : img.url,
    })),
  }));
};

/**
 * Preserves local IndexedDB base64 images when merging incoming Firestore snapshots.
 */
export const mergeIncomingFirestorePlots = (
  incomingPlots: LandPlot[],
  localPlots: LandPlot[]
): LandPlot[] => {
  if (!Array.isArray(incomingPlots)) return localPlots;
  const localPlotMap = new Map(localPlots.map((p) => [p.id, p]));

  return incomingPlots.map((remotePlot) => {
    const localPlot = localPlotMap.get(remotePlot.id);
    if (!localPlot || !remotePlot.images || remotePlot.images.length === 0) {
      return remotePlot;
    }
    const localImgMap = new Map((localPlot.images || []).map((img) => [img.id, img]));
    return {
      ...remotePlot,
      images: remotePlot.images.map((img) => {
        if (img.url && img.url.startsWith('[image_stored_locally_')) {
          const matchedLocal = localImgMap.get(img.id);
          if (matchedLocal?.url) {
            return { ...img, url: matchedLocal.url };
          }
        }
        return img;
      }),
    };
  });
};

// Firestore Cloud Backup & Real-Time Sync
export const syncToFirestore = async (
  userId: string,
  plots: LandPlot[],
  settings: PortfolioSettings,
  clientUpdatedAtMs: number = Date.now()
): Promise<{ success: boolean; timestamp: string }> => {
  const docId = userId || SHARED_PORTFOLIO_DOC_ID;
  const path = `land_portfolios/${docId}`;
  try {
    const portfolioDocRef = doc(db, 'land_portfolios', docId);
    const payload = {
      plots: sanitizePlotsForFirestore(plots),
      settings: stripUndefinedDeep(settings),
      updatedAt: serverTimestamp(),
      clientTimestamp: new Date(clientUpdatedAtMs).toISOString(),
      clientUpdatedAtMs,
      senderSessionId: CLIENT_SESSION_ID,
      updatedByEmail: auth.currentUser?.email || null,
    };
    await setDoc(portfolioDocRef, payload, { merge: true });
    return { success: true, timestamp: new Date().toLocaleString('th-TH') };
  } catch (error: any) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
};

export const loadFromFirestore = async (
  userId: string
): Promise<{ plots: LandPlot[]; settings: PortfolioSettings; clientUpdatedAtMs?: number } | null> => {
  const docId = userId || SHARED_PORTFOLIO_DOC_ID;
  const path = `land_portfolios/${docId}`;
  try {
    const portfolioDocRef = doc(db, 'land_portfolios', docId);
    const docSnap = await getDoc(portfolioDocRef);
    if (docSnap.exists()) {
      const data = docSnap.data();
      return {
        plots: data.plots || [],
        settings: data.settings || {},
        clientUpdatedAtMs: typeof data.clientUpdatedAtMs === 'number' ? data.clientUpdatedAtMs : 0,
      };
    }
    return null;
  } catch (error: any) {
    handleFirestoreError(error, OperationType.GET, path);
  }
};

export interface FirestoreRealtimeSnapshotPayload {
  exists: boolean;
  plots?: LandPlot[];
  settings?: Partial<PortfolioSettings>;
  clientUpdatedAtMs: number;
  updatedByEmail?: string | null;
  fromCache: boolean;
}

/**
 * Attaches a live onSnapshot listener to Firestore for real-time cross-device & Vercel sync.
 * Must only be called when auth is ready and user is authenticated.
 */
export const subscribeFirestorePortfolio = (
  docId: string,
  onSnapshotData: (payload: FirestoreRealtimeSnapshotPayload) => void,
  onErrorInfo: (errorInfo: FirestoreErrorInfo) => void
): (() => void) => {
  const targetDocId = docId || SHARED_PORTFOLIO_DOC_ID;
  const path = `land_portfolios/${targetDocId}`;
  const portfolioDocRef = doc(db, 'land_portfolios', targetDocId);

  return onSnapshot(
    portfolioDocRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onSnapshotData({
          exists: false,
          clientUpdatedAtMs: 0,
          fromCache: snapshot.metadata.fromCache,
        });
        return;
      }
      if (snapshot.metadata.hasPendingWrites) {
        return;
      }
      const data = snapshot.data();
      if (data?.senderSessionId === CLIENT_SESSION_ID) {
        return;
      }
      onSnapshotData({
        exists: true,
        plots: Array.isArray(data?.plots) ? data.plots : undefined,
        settings: data?.settings && typeof data.settings === 'object' ? data.settings : undefined,
        clientUpdatedAtMs: typeof data?.clientUpdatedAtMs === 'number' ? data.clientUpdatedAtMs : 0,
        updatedByEmail: data?.updatedByEmail || null,
        fromCache: snapshot.metadata.fromCache,
      });
    },
    (error) => {
      const errInfo = buildFirestoreErrorInfo(error, OperationType.GET, path);
      console.error('Firestore Error: ', JSON.stringify(errInfo));
      onErrorInfo(errInfo);
    }
  );
};

/**
 * Mirrors active/revoked RBAC authorizedUsers to /portfolio_members/{email}
 * when signed in as the bootstrapped portfolio owner.
 */
export const syncPortfolioMembersToFirestore = async (
  authorizedUsers?: Array<{ email: string; role: string; status: string }>
): Promise<void> => {
  if (!authorizedUsers || !auth.currentUser?.email) return;
  if (auth.currentUser.email.toLowerCase() !== 'aspowernetwork@gmail.com') return;

  for (const member of authorizedUsers) {
    const emailLower = (member.email || '').toLowerCase().trim();
    if (!emailLower || !emailLower.includes('@')) continue;
    const memberPath = `portfolio_members/${emailLower}`;
    try {
      await setDoc(doc(db, 'portfolio_members', emailLower), {
        email: emailLower,
        role: member.role || 'viewer',
        status: member.status || 'active',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn(`Could not sync member ${memberPath}:`, err);
    }
  }
};

