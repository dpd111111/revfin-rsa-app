import {
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';

export const PRIMARY_OWNER_EMAIL = 'navovianext@gmail.com';

// Seeded once into Firestore by the Primary Owner via sentinel doc systemConfig/inviteBootstrap.
// Never displayed on public login screens; once used or deleted, they are never auto-recreated.
const INITIAL_ONE_TIME_CODES = ['DEvi0001', 'Devi2003', 'Revd1111'] as const;

const INVITE_CODE_REGEX = /^[a-zA-Z0-9_\-]{4,32}$/;

export interface AuthorizedEmailRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'OWNER' | 'OPS_MANAGER';
  inviteCodeUsed: string;
  createdAtLabel: string;
}

export interface InviteCodeRecord {
  code: string;
  status: 'ACTIVE' | 'USED';
  createdByUid: string;
  createdAtLabel: string;
  updatedAtLabel: string;
  usedByUid?: string;
  usedByEmail?: string;
  usedAtLabel?: string;
}

export interface UserAuthorizationResult {
  authorized: boolean;
  isOwner: boolean;
  role: 'OWNER' | 'OPS_MANAGER' | null;
}

function formatTimestamp(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toLocaleString([], {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Just now';
}

export function isPrimaryOwnerEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === PRIMARY_OWNER_EMAIL;
}

export async function signInWithGooglePopup(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

/**
 * Ensures the Primary Owner has an AuthorizedEmail record AND seeds the 3 initial
 * one-time invite codes ONCE (guarded by systemConfig/inviteBootstrap sentinel).
 */
async function ensureOwnerBootstrap(user: User): Promise<void> {
  const uid = user.uid;
  const email = (user.email || '').trim().toLowerCase();
  const displayName = (user.displayName || 'Primary Owner').slice(0, 120);

  // 1. Ensure Primary Owner appears in authorizedEmails directory
  const ownerDocPath = `authorizedEmails/${uid}`;
  try {
    const ownerSnap = await getDoc(doc(db, 'authorizedEmails', uid));
    if (!ownerSnap.exists()) {
      await setDoc(doc(db, 'authorizedEmails', uid), {
        uid,
        email,
        displayName,
        role: 'OWNER',
        inviteCodeUsed: 'PRIMARY_OWNER',
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ownerDocPath);
  }

  // 2. One-time seed of the 3 initial invite codes (never runs again once sentinel exists)
  const bootstrapRef = doc(db, 'systemConfig', 'inviteBootstrap');
  try {
    const bootstrapSnap = await getDoc(bootstrapRef);
    if (!bootstrapSnap.exists()) {
      const batch = writeBatch(db);
      for (const code of INITIAL_ONE_TIME_CODES) {
        batch.set(doc(db, 'inviteCodes', code), {
          code,
          status: 'ACTIVE',
          createdByUid: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(bootstrapRef, {
        seeded: true,
        seededByUid: uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'systemConfig/inviteBootstrap');
  }
}

/**
 * Checks whether a signed-in Google user is authorized for the Ops Control Panel.
 */
export async function checkUserAuthorization(
  user: User
): Promise<UserAuthorizationResult> {
  if (!user.email || !user.emailVerified) {
    return { authorized: false, isOwner: false, role: null };
  }

  if (isPrimaryOwnerEmail(user.email)) {
    await ensureOwnerBootstrap(user);
    return { authorized: true, isOwner: true, role: 'OWNER' };
  }

  const path = `authorizedEmails/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'authorizedEmails', user.uid));
    if (snap.exists()) {
      return { authorized: true, isOwner: false, role: 'OPS_MANAGER' };
    }
    return { authorized: false, isOwner: false, role: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Atomically redeems an ACTIVE one-time invite code and authorizes the signed-in Google email.
 * The Firestore security rules enforce that the code must be ACTIVE and transitions to USED
 * in the exact same batch as creating authorizedEmails/{uid}.
 */
export async function redeemOneTimeInviteCode(
  user: User,
  rawCode: string
): Promise<{ ok: boolean; message: string }> {
  const codeId = rawCode.trim();
  if (!INVITE_CODE_REGEX.test(codeId)) {
    return {
      ok: false,
      message: 'Invalid code format. Enter a valid one-time access code.',
    };
  }

  const email = (user.email || '').trim().toLowerCase();
  if (!email || !user.emailVerified) {
    return {
      ok: false,
      message: 'Your Google account must have a verified email address.',
    };
  }

  try {
    const batch = writeBatch(db);
    const codeRef = doc(db, 'inviteCodes', codeId);
    const authEmailRef = doc(db, 'authorizedEmails', user.uid);

    batch.update(codeRef, {
      status: 'USED',
      usedByUid: user.uid,
      usedByEmail: email,
      usedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(authEmailRef, {
      uid: user.uid,
      email,
      displayName: (user.displayName || '').slice(0, 120),
      role: 'OPS_MANAGER',
      inviteCodeUsed: codeId,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return {
      ok: true,
      message: `Email ${email} verified and authorized. Invite code permanently consumed.`,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (
      msg.includes('permission') ||
      msg.includes('not-found') ||
      msg.includes('no document to update')
    ) {
      return {
        ok: false,
        message: 'Invalid, expired, or already used one-time access code.',
      };
    }
    return {
      ok: false,
      message: 'Could not verify code right now. Please try again.',
    };
  }
}

/**
 * OWNER-ONLY: Fetch all authorized Google email records.
 */
export async function fetchAuthorizedEmails(): Promise<AuthorizedEmailRecord[]> {
  const path = 'authorizedEmails';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid || d.id),
          email: String(data.email || ''),
          displayName: String(data.displayName || ''),
          role: (data.role === 'OWNER' ? 'OWNER' : 'OPS_MANAGER') as
            | 'OWNER'
            | 'OPS_MANAGER',
          inviteCodeUsed: String(data.inviteCodeUsed || ''),
          createdAtLabel: formatTimestamp(data.createdAt),
        };
      })
      .sort((a, b) => (a.role === 'OWNER' ? -1 : b.role === 'OWNER' ? 1 : a.email.localeCompare(b.email)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * OWNER-ONLY: Revoke an authorized email (never allows deleting the Primary Owner).
 */
export async function removeAuthorizedEmail(userId: string): Promise<void> {
  const path = `authorizedEmails/${userId}`;
  try {
    await deleteDoc(doc(db, 'authorizedEmails', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * OWNER-ONLY: Fetch all invite codes (Active & Used).
 */
export async function fetchInviteCodes(): Promise<InviteCodeRecord[]> {
  const path = 'inviteCodes';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          code: String(data.code || d.id),
          status: (data.status === 'USED' ? 'USED' : 'ACTIVE') as 'ACTIVE' | 'USED',
          createdByUid: String(data.createdByUid || ''),
          createdAtLabel: formatTimestamp(data.createdAt),
          updatedAtLabel: formatTimestamp(data.updatedAt),
          usedByUid: data.usedByUid ? String(data.usedByUid) : undefined,
          usedByEmail: data.usedByEmail ? String(data.usedByEmail) : undefined,
          usedAtLabel: data.usedAt ? formatTimestamp(data.usedAt) : undefined,
        };
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
        return a.code.localeCompare(b.code);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * OWNER-ONLY: Create a new one-time invite code.
 */
export async function createOneTimeInviteCode(
  ownerUid: string,
  rawCode: string
): Promise<{ ok: boolean; message: string }> {
  const codeId = rawCode.trim();
  if (!INVITE_CODE_REGEX.test(codeId)) {
    return {
      ok: false,
      message: 'Code must be 4–32 characters using letters, numbers, "-" or "_".',
    };
  }

  const path = `inviteCodes/${codeId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'inviteCodes', codeId));
    if (existingSnap.exists()) {
      return {
        ok: false,
        message: `Invite code "${codeId}" already exists. Use Reset or pick another code.`,
      };
    }

    await setDoc(doc(db, 'inviteCodes', codeId), {
      code: codeId,
      status: 'ACTIVE',
      createdByUid: ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { ok: true, message: `One-time invite code "${codeId}" created and active.` };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * OWNER-ONLY: Reset a USED invite code back to ACTIVE (clears redeemer PII fields).
 */
export async function resetInviteCodeToActive(
  codeId: string
): Promise<{ ok: boolean; message: string }> {
  const path = `inviteCodes/${codeId}`;
  try {
    await updateDoc(doc(db, 'inviteCodes', codeId), {
      status: 'ACTIVE',
      usedByUid: deleteField(),
      usedByEmail: deleteField(),
      usedAt: deleteField(),
      updatedAt: serverTimestamp(),
    });
    return { ok: true, message: `Code "${codeId}" reset to ACTIVE for single-use.` };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * OWNER-ONLY: Permanently delete an invite code.
 */
export async function deleteInviteCode(
  codeId: string
): Promise<{ ok: boolean; message: string }> {
  const path = `inviteCodes/${codeId}`;
  try {
    await deleteDoc(doc(db, 'inviteCodes', codeId));
    return { ok: true, message: `Invite code "${codeId}" permanently deleted.` };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function generateRandomInviteCode(): string {
  const prefix = 'Revf';
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}${digits}`;
}
