// Shared types + helpers for the customer "Write a Review" page.

export const REVIEW_API = {
  rules: 'CustomerReview/GetUploadRules',
  submit: 'CustomerReview/SubmitReview',
  myReviews: 'CustomerReview/GetMyReviews',
  start: 'CustomerReview/StartVideoUpload',
  chunk: 'CustomerReview/UploadVideoChunk',
  complete: 'CustomerReview/CompleteVideoUpload',
  abort: 'CustomerReview/AbortVideoUpload',
};

export const MAX_REVIEW_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_REVIEW_IMAGES = 5;
const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024;

export interface PickedImage {
  name: string;
  dataUrl: string;
}

export interface UploadRules {
  MaxVideoMB: number;
  MaxDurationSeconds: number;
  MaxImages: number;
  MaxImageMB: number;
  MaxTextLength: number;
  PartSizeBytes: number;
}

export const DEFAULT_RULES: UploadRules = {
  MaxVideoMB: 40,
  MaxDurationSeconds: 120,
  MaxImages: 5,
  MaxImageMB: 5,
  MaxTextLength: 1000,
  PartSizeBytes: 6 * 1024 * 1024,
};

export interface PickedVideo {
  file: File;
  objectUrl: string;
  duration: number;
}

export interface MyReview {
  Id: number;
  ReviewText: string;
  ImageUrls: string[];
  VideoUrl: string;
  DurationSeconds: number;
  Status: 'Pending' | 'Approved' | 'Rejected' | string;
  RejectionReason: string;
  FreeplayAmount: number;
  AddedDate: string;
  ReviewedDate: string | null;
}

export function statusClass(status: string): string {
  switch ((status || '').toLowerCase()) {
    case 'approved':
      return 'is-resolved';
    case 'rejected':
      return 'is-rejected';
    default:
      return 'is-pending';
  }
}

export function formatDuration(sec: number): string {
  if (!sec && sec !== 0) return '-';
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Reads an image file as a data URL after checking type and size. */
export function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject('Only image files (PNG, JPG, WEBP) can be attached.');
      return;
    }
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      reject(`"${file.name}" is larger than 15 MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject('Could not read the selected image.');
    reader.readAsDataURL(file);
  });
}

/** Shrinks a photo to at most `maxSide` px and re-encodes as JPEG so uploads stay small/fast. */
export function compressImage(dataUrl: string, maxSide = 1600, quality = 0.82): Promise<string> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || dataUrl.startsWith('data:image/gif')) {
      resolve(dataUrl);
      return;
    }
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', quality);
        resolve(out.length < dataUrl.length ? out : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/** Validates, reads and compresses the files from an <input type="file" multiple>. */
export async function pickImages(files: FileList | null, alreadySelected: number): Promise<{ images: PickedImage[]; errors: string[] }> {
  const images: PickedImage[] = [];
  const errors: string[] = [];
  if (!files || !files.length) return { images, errors };

  const room = MAX_REVIEW_IMAGES - alreadySelected;
  if (room <= 0) {
    errors.push(`You can attach up to ${MAX_REVIEW_IMAGES} images.`);
    return { images, errors };
  }

  const list = Array.from(files);
  if (list.length > room) {
    errors.push(`Only ${MAX_REVIEW_IMAGES} images are allowed - the first ${room} were added.`);
  }

  for (const file of list.slice(0, room)) {
    try {
      const raw = await readImageFile(file);
      const dataUrl = await compressImage(raw);
      const bytes = ((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4;
      if (bytes > MAX_REVIEW_IMAGE_BYTES) {
        errors.push(`"${file.name}" is too large even after compression (max 5 MB).`);
        continue;
      }
      images.push({ name: file.name, dataUrl });
    } catch (msg: any) {
      errors.push(String(msg));
    }
  }
  return { images, errors };
}
