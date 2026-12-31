// api/_firebaseAdmin.js
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

function cleanPrivateKey(rawKey) {
  if (!rawKey) return '';
  let key = String(rawKey).trim();
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1);
  }
  return key.replace(/\\n/g, '\n');
}

function inferProjectId(clientEmail) {
  const match = String(clientEmail || '').match(
    /@([a-z0-9-]+)\.iam\.gserviceaccount\.com$/i
  );
  return match ? match[1] : '';
}

function initAdmin() {
  if (getApps().length > 0) return getApps()[0];

  const clientEmail = String(
    process.env.FIREBASE_CLIENT_EMAIL ||
      process.env.FIREBASE_ADMIN_CLIENT_EMAIL ||
      ''
  ).trim();

  const privateKey = cleanPrivateKey(
    process.env.FIREBASE_PRIVATE_KEY || process.env.FIREBASE_ADMIN_PRIVATE_KEY
  );

  const projectId = String(
    process.env.FIREBASE_PROJECT_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      inferProjectId(clientEmail) ||
      ''
  ).trim();

  if (projectId && clientEmail && privateKey) {
    return initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });
  }

  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (rawJson) {
    const parsed = JSON.parse(rawJson);
    if (parsed.private_key) {
      parsed.private_key = cleanPrivateKey(parsed.private_key);
    }
    return initializeApp({
      credential: cert(parsed),
    });
  }

  throw new Error(
    'Missing Firebase Admin env vars (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY).'
  );
}

export function getFirebaseAdmin() {
  const app = initAdmin();
  return {
    auth: getAuth(app),
    db: getFirestore(app),
    FieldValue,
  };
}
