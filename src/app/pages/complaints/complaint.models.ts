// Shared types + helpers for the customer complaint pages.

export const COMPLAINT_API = {
  meta: 'Complaint/GetComplaintMeta',
  submit: 'Complaint/SubmitComplaint',
  list: 'Complaint/GetMyComplaints',
  detail: 'Complaint/GetMyComplaintDetail',
  reply: 'Complaint/ReplyToMyComplaint',
};

export const COMPLAINT_STATUSES = ['Pending', 'In Progress', 'Resolved', 'Rejected'];

export const DEFAULT_COMPLAINT_CATEGORIES = [
  'Deposit',
  'Cash Withdraw',
  'Score Redeem',
  'Game Issue',
  'Account',
  'Bonus / Promotion',
  'Technical',
  'Other',
];

export const MAX_COMPLAINT_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_COMPLAINT_IMAGES = 5;
const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024;

/** An image picked by the user, already shrunk and ready to send. */
export interface PickedImage {
  name: string;
  dataUrl: string;
}

export interface ComplaintListItem {
  Id: number;
  TicketNo: string;
  Subject: string;
  Category: string;
  Description: string;
  Status: string;
  IsUnread: boolean;
  ReplyCount: number;
  AttachmentCount: number;
  AddedDate: string;
  LastActivityDate: string;
}

export interface ComplaintReply {
  Id: number;
  SenderType: 'Customer' | 'Admin' | 'System' | string;
  SenderName: string;
  Message: string;
  Images: string[];
  AddedDate: string;
}

export interface ComplaintDetail {
  Id: number;
  TicketNo: string;
  Subject: string;
  Category: string;
  Description: string;
  Images: string[];
  Status: string;
  IsClosed: boolean;
  AddedDate: string;
  LastActivityDate: string;
  Replies: ComplaintReply[];
}

/** CSS modifier for a status badge. */
export function statusClass(status: string): string {
  switch ((status || '').toLowerCase()) {
    case 'pending':
      return 'is-pending';
    case 'in progress':
      return 'is-progress';
    case 'resolved':
      return 'is-resolved';
    case 'rejected':
      return 'is-rejected';
    default:
      return 'is-pending';
  }
}

export function statusIcon(status: string): string {
  switch ((status || '').toLowerCase()) {
    case 'in progress':
      return 'fa-solid fa-spinner';
    case 'resolved':
      return 'fa-solid fa-circle-check';
    case 'rejected':
      return 'fa-solid fa-circle-xmark';
    default:
      return 'fa-solid fa-hourglass-half';
  }
}

export function categoryIcon(category: string): string {
  switch ((category || '').toLowerCase()) {
    case 'deposit':
      return 'fa-solid fa-wallet';
    case 'cash withdraw':
      return 'fa-solid fa-money-bill-transfer';
    case 'score redeem':
      return 'fa-solid fa-coins';
    case 'game issue':
      return 'fa-solid fa-gamepad';
    case 'account':
      return 'fa-solid fa-user-shield';
    case 'bonus / promotion':
      return 'fa-solid fa-gift';
    case 'technical':
      return 'fa-solid fa-screwdriver-wrench';
    default:
      return 'fa-solid fa-circle-question';
  }
}

/** The API returns UTC dates without a zone marker; treat them as UTC. */
export function toLocalDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value);
  const d = new Date(hasZone ? value : value + 'Z');
  return isNaN(d.getTime()) ? null : d;
}

export function timeAgo(value: string | null | undefined): string {
  const d = toLocalDate(value);
  if (!d) return '';
  const diff = Math.max(0, Date.now() - d.getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Reads an image file as a data URL after checking type and size. */
export function readImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject('Only image files (PNG, JPG, WEBP) can be attached.');
      return;
    }
    // Large phone photos are allowed here - they are shrunk before sending.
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

/**
 * Shrinks a photo/screenshot to at most `maxSide` px and re-encodes it as JPEG so
 * several images stay small enough to upload together. Falls back to the original
 * data URL when the browser cannot process it (or when re-encoding is not smaller).
 */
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

/**
 * Validates, reads and compresses the files from an <input type="file" multiple>,
 * respecting the per-message image limit. Returns the new images plus any error
 * messages to show (too many files, wrong type, too large).
 */
export async function pickImages(files: FileList | null, alreadySelected: number): Promise<{ images: PickedImage[]; errors: string[] }> {
  const images: PickedImage[] = [];
  const errors: string[] = [];
  if (!files || !files.length) return { images, errors };

  const room = MAX_COMPLAINT_IMAGES - alreadySelected;
  if (room <= 0) {
    errors.push(`You can attach up to ${MAX_COMPLAINT_IMAGES} images.`);
    return { images, errors };
  }

  const list = Array.from(files);
  if (list.length > room) {
    errors.push(`Only ${MAX_COMPLAINT_IMAGES} images are allowed - the first ${room} were added.`);
  }

  for (const file of list.slice(0, room)) {
    try {
      const raw = await readImageFile(file);
      const dataUrl = await compressImage(raw);
      const bytes = ((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4;
      if (bytes > MAX_COMPLAINT_IMAGE_BYTES) {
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
