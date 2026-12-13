import { getDownloadURL, ref, uploadBytes, deleteObject } from 'firebase/storage';
import { storage } from './firebase';

const MAX_UPLOAD_BYTES = 1_500_000; // <= 1.5 MB inside 2 MB Storage rules ceiling

export interface StorageUploadResult {
  url: string;
  storagePath: string | null;
  usedStorage: boolean;
  warning?: string;
}

export function isStorageMediaUrl(value: string | null | undefined): boolean {
  if (!value) return false;
  return (
    value.startsWith('https://firebasestorage.googleapis.com/') ||
    value.startsWith('https://storage.googleapis.com/')
  );
}

async function dataUrlOrFileToJpegBlob(
  input: File | string,
  maxWidth = 1024,
  quality = 0.76
): Promise<Blob> {
  if (typeof input === 'string' && !input.startsWith('data:image/')) {
    throw new Error('Invalid image input format.');
  }
  const sourceDataUrl =
    typeof input === 'string'
      ? input
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Failed to read image file.'));
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(input);
        });

  return await new Promise<Blob>((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Invalid image format.'));
    img.onload = () => {
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable for image compression.'));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to compress image.'));
            return;
          }
          resolve(blob);
        },
        'image/jpeg',
        quality
      );
    };
    img.src = sourceDataUrl;
  });
}

async function shrinkToSafeStringFallback(input: File | string): Promise<string> {
  if (typeof input === 'string' && input.length <= 125_000) return input;
  const blob = await dataUrlOrFileToJpegBlob(input, 680, 0.58);
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to encode compressed fallback image.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(0, 138_000);
}

async function uploadToFirebaseStorage(
  storagePath: string,
  input: File | string,
  maxWidth = 1024
): Promise<StorageUploadResult> {
  if (typeof input === 'string' && !input.startsWith('data:image/')) {
    return { url: input, storagePath: null, usedStorage: false };
  }

  let blob = await dataUrlOrFileToJpegBlob(input, maxWidth, 0.78);
  if (blob.size > MAX_UPLOAD_BYTES) {
    blob = await dataUrlOrFileToJpegBlob(input, 800, 0.6);
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('Compressed image exceeds maximum upload size (1.5 MB).');
  }

  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, blob, {
      contentType: 'image/jpeg',
      cacheControl: 'public, max-age=86400',
    });
    const url = await getDownloadURL(storageRef);
    return { url, storagePath, usedStorage: true };
  } catch (err) {
    const fallbackUrl = await shrinkToSafeStringFallback(input);
    return {
      url: fallbackUrl,
      storagePath: null,
      usedStorage: false,
      warning:
        err instanceof Error
          ? `Firebase Storage upload deferred (${err.message}); stored compressed image reference.`
          : 'Firebase Storage upload deferred; stored compressed image reference.',
    };
  }
}

export async function uploadPlayerPaymentProof(
  userId: string,
  paymentId: string,
  fileOrDataUrl: File | string
): Promise<StorageUploadResult> {
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safePid = paymentId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return await uploadToFirebaseStorage(`proofs/${safeUid}/${safePid}.jpg`, fileOrDataUrl, 1024);
}

export async function uploadMatchResultProof(
  matchId: string,
  userId: string,
  fileOrDataUrl: File | string
): Promise<StorageUploadResult> {
  const safeMid = matchId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return await uploadToFirebaseStorage(
    `results/${safeMid}/${safeUid}/${Date.now()}.jpg`,
    fileOrDataUrl,
    1024
  );
}

export async function uploadPlayerAvatar(
  userId: string,
  fileOrDataUrl: File | string
): Promise<StorageUploadResult> {
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return await uploadToFirebaseStorage(`avatars/${safeUid}/avatar.jpg`, fileOrDataUrl, 512);
}

export async function uploadAdminMedia(
  folder: 'qr' | 'banners' | 'sponsors',
  assetId: string,
  fileOrDataUrl: File | string
): Promise<StorageUploadResult> {
  const safeId = assetId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return await uploadToFirebaseStorage(`public/${folder}/${safeId}.jpg`, fileOrDataUrl, 1200);
}

export async function deleteStorageAsset(storagePath: string): Promise<void> {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // ignore missing or unauthorized delete cleanly
  }
}
