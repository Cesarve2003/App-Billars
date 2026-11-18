import {
  createUserWithEmailAndPassword, GoogleAuthProvider, reload, sendEmailVerification,
  sendPasswordResetEmail, signInWithCredential, signInWithEmailAndPassword, signOut, updateProfile,
} from 'firebase/auth';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { exchangeFirebaseToken } from './api';
import { firebaseAuth } from './firebase';

export class ClientAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClientAuthError';
  }
}

export const googleNativeAvailable = Platform.OS === 'android' && Constants.expoGoConfig == null;

function auth() {
  if (!firebaseAuth) throw new ClientAuthError('Firebase aún no está configurado en esta instalación.');
  return firebaseAuth;
}

function readableError(error: unknown) {
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
  const messages: Record<string, string> = {
    'auth/email-already-in-use': 'Ese correo ya tiene una cuenta.',
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/invalid-email': 'Escribe un correo válido.',
    'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.',
    'auth/weak-password': 'La contraseña no cumple los requisitos de seguridad.',
    'auth/network-request-failed': 'No se pudo conectar con Firebase.',
  };
  return new ClientAuthError(messages[code] ?? (error instanceof Error ? error.message : 'No se pudo autenticar.'));
}

export async function registerWithEmail(name: string, email: string, password: string) {
  try {
    const credential = await createUserWithEmailAndPassword(auth(), email.trim().toLowerCase(), password);
    await updateProfile(credential.user, { displayName: name.trim() });
    await sendEmailVerification(credential.user);
    await signOut(auth());
  } catch (error) { throw readableError(error); }
}

export async function loginWithEmail(email: string, password: string) {
  try {
    const credential = await signInWithEmailAndPassword(auth(), email.trim().toLowerCase(), password);
    await reload(credential.user);
    if (!credential.user.emailVerified) {
      await sendEmailVerification(credential.user).catch(() => undefined);
      await signOut(auth());
      throw new ClientAuthError('Tu correo aún no está verificado. Te enviamos un nuevo enlace.');
    }
    return exchangeFirebaseToken(await credential.user.getIdToken(true));
  } catch (error) {
    if (error instanceof ClientAuthError) throw error;
    throw readableError(error);
  }
}

export async function loginWithGoogle() {
  if (!googleNativeAvailable) {
    throw new ClientAuthError('Google requiere instalar la development build de App Billars.');
  }
  try {
    const google = await import('react-native-nitro-google-signin');
    google.GoogleOneTapSignIn.configure({ webClientId: 'autoDetect', autoSelectOnSignIn: false });
    await google.GoogleOneTapSignIn.checkPlayServices();
    let response = await google.GoogleOneTapSignIn.signIn();
    if (google.isNoSavedCredentialFoundResponse(response)) {
      response = await google.GoogleOneTapSignIn.createAccount();
    }
    if (google.isNoSavedCredentialFoundResponse(response)) {
      response = await google.GoogleOneTapSignIn.presentExplicitSignIn();
    }
    if (google.isCancelledResponse(response)) throw new ClientAuthError('Se canceló el ingreso con Google.');
    if (!google.isSuccessResponse(response) || !response.data.idToken) {
      throw new ClientAuthError('Google no devolvió una identidad válida.');
    }
    const credential = GoogleAuthProvider.credential(response.data.idToken);
    const firebaseCredential = await signInWithCredential(auth(), credential);
    return exchangeFirebaseToken(await firebaseCredential.user.getIdToken(true));
  } catch (error) {
    if (error instanceof ClientAuthError) throw error;
    const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : '';
    if (code === 'DEVELOPER_ERROR') {
      throw new ClientAuthError('Google necesita que el SHA-1 de esta build esté registrado en Firebase.');
    }
    throw readableError(error);
  }
}

export async function requestPasswordReset(email: string) {
  try { await sendPasswordResetEmail(auth(), email.trim().toLowerCase()); }
  catch (error) { throw readableError(error); }
}

export async function signOutIdentityProviders() {
  if (firebaseAuth) await signOut(firebaseAuth).catch(() => undefined);
  if (googleNativeAvailable) {
    const google = await import('react-native-nitro-google-signin').catch(() => null);
    await google?.GoogleOneTapSignIn.signOut().catch(() => undefined);
  }
}
