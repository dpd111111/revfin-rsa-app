import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';

export interface UploadedProofResult {
  url: string;
  storagePath: string | null;
  expiresAtIso: string; // createdAt + 3 days
  uploadedToStorage: boolean;
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

function readFileAsImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function compressImage(
  file: File,
  maxWidth = 800,
  quality = 0.65
): Promise<{ blob: Blob; dataUrl: string }> {
  const img = await readFileAsImage(file);
  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image compressor.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Compression failed'))),
      'image/jpeg',
      quality
    );
  });

  return { blob, dataUrl };
}

/**
 * Compresses and uploads verification photo proof to Firebase Storage under
 * `verification-photos/{sessionId}/{phase}_{timestamp}.jpg` with 3-day `expiresAt` metadata.
 * If Storage bucket is unavailable, falls back cleanly to a compact JPEG data URL
 * so the verification workflow stays uninterrupted.
 */
export async function uploadVerificationPhoto(
  file: File,
  sessionId: string,
  phase: 'online' | 'offline_defective'
): Promise<UploadedProofResult> {
  const createdAt = new Date();
  const expiresAtIso = new Date(createdAt.getTime() + THREE_DAYS_MS).toISOString();
  const safeSession = sessionId.replace(/[^a-zA-Z0-9_\-]/g, '_');
  const storagePath = `verification-photos/${safeSession}/${phase}_${createdAt.getTime()}.jpg`;

  let { blob, dataUrl } = await compressImage(file, 800, 0.65);

  // Ensure data URL fallback always stays comfortably below Firestore's 600KB rule cap
  if (dataUrl.length > 450_000) {
    const smaller = await compressImage(file, 560, 0.5);
    blob = smaller.blob;
    dataUrl = smaller.dataUrl;
  }

  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, blob, {
      contentType: 'image/jpeg',
      cacheControl: 'public, max-age=259200',
      customMetadata: {
        createdAt: createdAt.toISOString(),
        expiresAt: expiresAtIso,
        sessionId: safeSession,
        phase,
      },
    });
    const downloadUrl = await getDownloadURL(storageRef);
    return {
      url: downloadUrl,
      storagePath,
      expiresAtIso,
      uploadedToStorage: true,
    };
  } catch (error) {
    console.warn(
      '[Storage] Firebase Storage upload unavailable — using compressed inline preview fallback (enable Storage bucket in Firebase Console & apply storage.lifecycle.json).',
      error
    );
    return {
      url: dataUrl,
      storagePath: null,
      expiresAtIso,
      uploadedToStorage: false,
    };
  }
}
