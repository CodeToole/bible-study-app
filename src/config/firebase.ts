import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

/**
 * Firebase web client config for bible-study-app-74105.
 * Values come from VITE_FIREBASE_* when set, otherwise the public client
 * config supplied for this project. These identify the app in the browser;
 * they are not private server keys. Firestore rules enforce access.
 */
const fallbackConfig = {
  apiKey: 'AIzaSyASoK8OoWNIojhs4MgTG765kN3agtYuC4U',
  authDomain: 'bible-study-app-74105.firebaseapp.com',
  projectId: 'bible-study-app-74105',
  storageBucket: 'bible-study-app-74105.firebasestorage.app',
  messagingSenderId: '116201816768',
  appId: '1:116201816768:web:2d6f4b1d00540203f7e325',
  measurementId: 'G-N6XQWH6LWF',
};

function envOr(value: string | undefined, fallback: string): string {
  return value && value.trim().length > 0 ? value : fallback;
}

export const firebaseConfig = {
  apiKey: envOr(import.meta.env.VITE_FIREBASE_API_KEY, fallbackConfig.apiKey),
  authDomain: envOr(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN, fallbackConfig.authDomain),
  projectId: envOr(import.meta.env.VITE_FIREBASE_PROJECT_ID, fallbackConfig.projectId),
  storageBucket: envOr(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET, fallbackConfig.storageBucket),
  messagingSenderId: envOr(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    fallbackConfig.messagingSenderId,
  ),
  appId: envOr(import.meta.env.VITE_FIREBASE_APP_ID, fallbackConfig.appId),
  measurementId: envOr(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID, fallbackConfig.measurementId),
};

/** Starter Teach Mode gate. Not a secret: it ships in the client bundle. */
export const TEACHER_INVITE_CODE = envOr(import.meta.env.VITE_TEACHER_INVITE_CODE, 'TEACH-2026');

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
