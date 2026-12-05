import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'chyrspar.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'chyrspar',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:000000000000:web:chryspar',
};

export const isFirebaseConfigured = Boolean(import.meta.env.VITE_FIREBASE_API_KEY);

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (auth.currentUser) {
    const token = await auth.currentUser.getIdToken(forceRefresh);
    localStorage.setItem('chryspar_token', token);
    return token;
  }
  return localStorage.getItem('chryspar_token');
}
