import { Injectable } from '@angular/core';

// Crops an image to the tight bounding box of its non-transparent content, then centers
// that content in a fresh square canvas at a fixed fill fraction - entirely client-side
// via canvas, no server, no API.
//
// Several of this project's logos were generated as wide "scene" compositions (2:1 or
// wider) with a lot of empty padding, so `object-contain` inside a square card box only
// fits them to the box's width and leaves large empty top/bottom margins - they end up
// looking much smaller than the near-square logos even though nothing else about them
// differs. Normalizing to a common square + fill fraction makes every logo that opts
// into this scale by the same rule regardless of its source aspect ratio or padding.
//
// Deliberately NOT wired in globally - use it only for the specific images known to need
// it (call sites gate on game code), never as a blanket replacement for <img>, since a
// logo that is mostly white/light text can have its anti-aliased edges misread as
// background if this service's grayscale-matting step were ever re-enabled broadly.
@Injectable({ providedIn: 'root' })
export class ChromaKeyService {
  private cache = new Map<string, Promise<string | null>>();

  // Returns a data: URL of the content-cropped, square-normalized image, or null if the
  // image couldn't be loaded/processed (CORS, 404, etc.) - callers should just fall back
  // to the original src in that case.
  normalizeToSquare(src: string, fillFraction = 0.88): Promise<string | null> {
    const key = `${src}::${fillFraction}`;
    let pending = this.cache.get(key);
    if (!pending) {
      pending = this.process(src, fillFraction);
      this.cache.set(key, pending);
    }
    return pending;
  }

  private process(src: string, fillFraction: number): Promise<string | null> {
    return new Promise((resolve) => {
      if (typeof document === 'undefined') { resolve(null); return; }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          if (!w || !h) { resolve(null); return; }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) { resolve(null); return; }

          ctx.drawImage(img, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);

          const bbox = this.opaqueBounds(imageData.data, w, h);
          if (!bbox) { resolve(null); return; } // fully transparent - nothing to show

          const bw = bbox.maxX - bbox.minX + 1;
          const bh = bbox.maxY - bbox.minY + 1;

          const outputSize = Math.max(w, h, 512);
          const scale = (outputSize * fillFraction) / Math.max(bw, bh);
          const destW = Math.round(bw * scale);
          const destH = Math.round(bh * scale);
          const destX = Math.round((outputSize - destW) / 2);
          const destY = Math.round((outputSize - destH) / 2);

          const out = document.createElement('canvas');
          out.width = outputSize;
          out.height = outputSize;
          const octx = out.getContext('2d');
          if (!octx) { resolve(null); return; }
          octx.imageSmoothingQuality = 'high';
          octx.drawImage(canvas, bbox.minX, bbox.minY, bw, bh, destX, destY, destW, destH);

          resolve(out.toDataURL('image/png'));
        } catch {
          resolve(null); // tainted canvas or other failure - fall back to original src
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  // Bounding box of every pixel with alpha above a small noise threshold, or null if the
  // whole image is transparent.
  private opaqueBounds(data: Uint8ClampedArray, w: number, h: number): { minX: number; minY: number; maxX: number; maxY: number } | null {
    const alphaThreshold = 8;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x++) {
        if (data[rowOff + x * 4 + 3] > alphaThreshold) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return maxX < 0 ? null : { minX, minY, maxX, maxY };
  }
}
