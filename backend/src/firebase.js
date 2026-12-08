import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';

export function createFirebaseServices(projectId) {
  if (!projectId) return { auth: null, messaging: null };
  const app = getApps().find((candidate) => candidate.name === 'app-billars-clientes')
    ?? initializeApp({ credential: applicationDefault(), projectId }, 'app-billars-clientes');
  return { auth: getAuth(app), messaging: getMessaging(app) };
}
