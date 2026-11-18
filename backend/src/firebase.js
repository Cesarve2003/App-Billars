import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export function createFirebaseAuth(projectId) {
  if (!projectId) return null;
  const app = getApps().find((candidate) => candidate.name === 'app-billars-clientes')
    ?? initializeApp({ projectId }, 'app-billars-clientes');
  return getAuth(app);
}
