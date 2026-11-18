import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { ApiCallService } from '../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../Services/error-handling.service';
import { ReviewVideoUploadService } from './review-video-upload.service';
import {
  DEFAULT_RULES,
  MyReview,
  PickedVideo,
  REVIEW_API,
  UploadRules,
  formatDuration,
  statusClass,
} from './review.models';
import { VideoShowcaseComponent } from '../landing-page/video-showcase/video-showcase.component';

@Component({
  standalone: true,
  selector: 'app-write-review',
  imports: [CommonModule, ReactiveFormsModule, VideoShowcaseComponent],
  templateUrl: './write-review.component.html',
  styleUrl: './write-review.component.scss',
})
export class WriteReviewComponent implements OnInit {
  private api = inject(ApiCallService);
  private errors = inject(ErrorhandlingService);
  private toastr = inject(ToastrService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private videoUpload = inject(ReviewVideoUploadService);

  rules: UploadRules = DEFAULT_RULES;

  myReviews: MyReview[] = [];
  isLoadingReviews = true;
  // The form is replaced by the review list below once the customer has a review
  // that's still Pending or already Approved. A Rejected review frees up the form
  // again so they can resubmit (GetMyReviews returns newest first).
  hasExistingReview = false;

  isSubmitting = false;

  video: PickedVideo | null = null;
  videoError = '';
  isInspectingVideo = false;
  isUploadingVideo = false;
  uploadProgress = 0;

  form: FormGroup = this.fb.group({
    reviewText: ['', [Validators.required, Validators.maxLength(1000)]],
  });

  readonly statusClass = statusClass;
  readonly formatDuration = formatDuration;

  ngOnInit(): void {
    this.loadRules();
    this.loadMyReviews();
  }

  private loadRules(): void {
    this.api.GetCallWithToken(REVIEW_API.rules).subscribe({
      next: (res: any) => {
        if (res?.responseCode === 200 && res.data) this.rules = { ...DEFAULT_RULES, ...res.data };
      },
      error: () => {
        /* keep defaults */
      },
    });
  }

  loadMyReviews(): void {
    this.isLoadingReviews = true;
    this.api.PostCallWithToken({ PageNumber: 1, PageSize: 20 }, REVIEW_API.myReviews).subscribe({
      next: (res: any) => {
        this.isLoadingReviews = false;
        if (res?.responseCode === 200 && res.data) {
          this.myReviews = res.data.Items ?? [];
          // Admin banned / hid this customer's review section: don't show this screen
          const isBanned = res.data?.IsBanned === true || this.myReviews.some((r: any) => r.Status === 'Banned');
          if (isBanned) {
            this.router.navigate(['/dashboard/home']);
            return;
          }
          const latest = this.myReviews[0];
          this.hasExistingReview = this.myReviews.length > 0 && latest?.Status !== 'Rejected';
        }
      },
      error: (err: any) => {
        this.isLoadingReviews = false;
        this.errors.handleHttpError(err);
      },
    });
  }

  goBack(): void {
    this.router.navigate(['/dashboard/home']);
  }

  /* ---------------- video ---------------- */

  async onVideoSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    this.removeVideo();
    this.videoError = '';
    this.isInspectingVideo = true;
    try {
      this.video = await this.videoUpload.inspect(file, this.rules);
    } catch (e: any) {
      this.videoError = e?.message || 'This video could not be used.';
    } finally {
      this.isInspectingVideo = false;
    }
  }

  removeVideo(): void {
    if (this.video) URL.revokeObjectURL(this.video.objectUrl);
    this.video = null;
    this.videoError = '';
  }

  /* ---------------- submit ---------------- */

  get canSubmit(): boolean {
    const text = (this.form.value.reviewText || '').trim();
    return !!this.video && text.length > 0 && !this.isSubmitting && !this.isUploadingVideo;
  }

  async submit(): Promise<void> {
    if (!this.canSubmit) {
      if (!(this.form.value.reviewText || '').trim()) {
        this.toastr.error('Review text is required.');
      } else if (!this.video) {
        this.toastr.error('A video is required to submit your review.');
      }
      return;
    }

    this.isSubmitting = true;
    try {
      let videoKey = '';
      let videoSizeBytes = 0;
      let durationSeconds = 0;

      if (this.video) {
        this.isUploadingVideo = true;
        this.uploadProgress = 0;
        const result = await this.videoUpload.upload(this.video, (pct) => (this.uploadProgress = pct));
        videoKey = result.key;
        videoSizeBytes = result.sizeBytes;
        durationSeconds = Math.ceil(this.video.duration);
        this.isUploadingVideo = false;
      }

      const payload = {
        ReviewText: (this.form.value.reviewText || '').trim(),
        Images: [],
        VideoKey: videoKey,
        VideoSizeBytes: videoSizeBytes,
        DurationSeconds: durationSeconds,
      };

      this.api.PostCallWithToken(payload, REVIEW_API.submit).subscribe({
        next: (res: any) => {
          this.isSubmitting = false;
          if (res?.responseCode === 200) {
            this.toastr.success(res.responseMessage || 'Thanks! Your review has been submitted.');
            this.resetForm();
            this.loadMyReviews();
          } else {
            this.toastr.error(res?.errorMessage || 'Unable to submit your review.');
          }
        },
        error: (err: any) => {
          this.isSubmitting = false;
          this.errors.handleHttpError(err);
        },
      });
    } catch (e: any) {
      this.isSubmitting = false;
      this.isUploadingVideo = false;
      this.toastr.error(e?.message || 'The video could not be uploaded. Please try again.');
    }
  }

  private resetForm(): void {
    this.form.reset({ reviewText: '' });
    this.removeVideo();
    this.uploadProgress = 0;
  }

  trackById(_: number, item: MyReview): number {
    return item.Id;
  }
}
