import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiCallService } from '../../Services/api-call-service.service';
import { PickedVideo, REVIEW_API, UploadRules } from './review.models';

export interface UploadResult {
  key: string;
  sizeBytes: number;
}

/**
 * Video checks + chunked upload for customer reviews. The file is sent in ~6 MB parts as
 * normal JSON calls (so existing auth/request handling keeps working) and stored straight
 * in Wasabi - nothing is buffered as one giant request, which keeps this fast even on a
 * slow connection. Duration is checked client-side before a single byte is sent.
 */
@Injectable({ providedIn: 'root' })
export class ReviewVideoUploadService {
  private cancelled = false;
  private current: { key: string; uploadId: string } | null = null;

  constructor(private api: ApiCallService) {}

  /** Checks type, size and length. Throws a friendly message if anything's wrong. */
  async inspect(file: File, rules: UploadRules): Promise<PickedVideo> {
    const isMp4 = file.type === 'video/mp4' || /\.mp4$/i.test(file.name);
    if (!isMp4) throw new Error('Only MP4 videos are allowed (H.264 / AAC works on every browser).');
    if (file.size > rules.MaxVideoMB * 1024 * 1024)
      throw new Error(`This video is ${(file.size / 1048576).toFixed(1)} MB. Maximum size is ${rules.MaxVideoMB} MB.`);

    const objectUrl = URL.createObjectURL(file);
    try {
      const meta = await this.readMeta(objectUrl);
      if (!meta.duration || !isFinite(meta.duration)) throw new Error('This video could not be read. Please export it again as MP4 (H.264).');
      if (meta.duration > rules.MaxDurationSeconds + 0.5)
        throw new Error(`This video is ${Math.round(meta.duration)} seconds long. Maximum length is ${Math.round(rules.MaxDurationSeconds / 60)} minute(s).`);
      return { file, objectUrl, duration: meta.duration };
    } catch (e) {
      URL.revokeObjectURL(objectUrl);
      throw e;
    }
  }

  private readMeta(url: string): Promise<{ duration: number }> {
    return new Promise((resolve, reject) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      const timer = setTimeout(() => reject(new Error('This video could not be read. Please export it again as MP4 (H.264).')), 15000);
      v.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve({ duration: v.duration });
      };
      v.onerror = () => {
        clearTimeout(timer);
        reject(new Error('This browser cannot play this video. Please export it as MP4 (H.264 / AAC).'));
      };
      v.src = url;
    });
  }

  /** Uploads the video in parts; onProgress gets 0-100. */
  async upload(video: PickedVideo, onProgress: (pct: number) => void): Promise<UploadResult> {
    this.cancelled = false;
    const start: any = await firstValueFrom(
      this.api.PostCallWithToken(
        { FileSizeBytes: video.file.size, FileName: video.file.name, ContentType: video.file.type || 'video/mp4', DurationSeconds: Math.ceil(video.duration) },
        REVIEW_API.start,
      ),
    );
    if (start?.responseCode !== 200) throw new Error(start?.errorMessage || 'Upload could not be started.');

    const { Key, UploadId, PartSizeBytes } = start.data;
    this.current = { key: Key, uploadId: UploadId };
    const partSize = PartSizeBytes || 6 * 1024 * 1024;
    const total = Math.max(1, Math.ceil(video.file.size / partSize));
    const parts: { PartNumber: number; ETag: string }[] = [];
    onProgress(1);

    try {
      for (let i = 0; i < total; i++) {
        if (this.cancelled) throw new Error('Upload cancelled.');
        const blob = video.file.slice(i * partSize, Math.min(video.file.size, (i + 1) * partSize));
        const data = await this.toBase64(blob);
        const res: any = await this.withRetry(() =>
          firstValueFrom(this.api.PostCallWithToken({ Key, UploadId, PartNumber: i + 1, Data: data }, REVIEW_API.chunk)),
        );
        if (res?.responseCode !== 200) throw new Error(res?.errorMessage || 'Upload failed.');
        parts.push({ PartNumber: i + 1, ETag: res.data.ETag });
        onProgress(Math.min(97, Math.round(((i + 1) / total) * 97)));
      }
      if (this.cancelled) throw new Error('Upload cancelled.');
      const done: any = await firstValueFrom(this.api.PostCallWithToken({ Key, UploadId, Parts: parts }, REVIEW_API.complete));
      if (done?.responseCode !== 200) throw new Error(done?.errorMessage || 'Upload failed.');
      onProgress(100);
      this.current = null;
      return { key: Key, sizeBytes: done.data.SizeBytes ?? video.file.size };
    } catch (e) {
      this.abortCurrent();
      throw e;
    }
  }

  cancel(): void {
    this.cancelled = true;
  }

  private abortCurrent(): void {
    const c = this.current;
    this.current = null;
    if (c) this.api.PostCallWithToken({ Key: c.key, UploadId: c.uploadId }, REVIEW_API.abort).subscribe({ next: () => {}, error: () => {} });
  }

  private async withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
    let last: any;
    for (let i = 0; i < tries; i++) {
      try {
        return await fn();
      } catch (e) {
        last = e;
        if (this.cancelled) break;
        await new Promise((r) => setTimeout(r, 800 * (i + 1)));
      }
    }
    throw last instanceof Error ? last : new Error('Network problem while uploading. Please try again.');
  }

  private toBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const s = String(reader.result || '');
        resolve(s.substring(s.indexOf(',') + 1));
      };
      reader.onerror = () => reject(new Error('Could not read the video file.'));
      reader.readAsDataURL(blob);
    });
  }
}
