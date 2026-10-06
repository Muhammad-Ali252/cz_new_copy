import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, Subscription, interval } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { WebSocketService } from '../../../Services/web-socket.service';
import {
  COMPLAINT_API,
  ComplaintDetail,
  ComplaintReply,
  MAX_COMPLAINT_IMAGES,
  PickedImage,
  categoryIcon,
  pickImages,
  statusClass,
  statusIcon,
  timeAgo,
  toLocalDate,
} from '../complaint.models';

@Component({
  standalone: true,
  selector: 'app-complaint-detail',
  imports: [CommonModule, FormsModule],
  templateUrl: './complaint-detail.component.html',
  styleUrl: './complaint-detail.component.scss',
})
export class ComplaintDetailComponent implements OnInit, OnDestroy {
  private api = inject(ApiCallService);
  private errors = inject(ErrorhandlingService);
  private toastr = inject(ToastrService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private socket = inject(WebSocketService);

  @ViewChild('threadEnd') threadEnd?: ElementRef<HTMLDivElement>;

  private destroy$ = new Subject<void>();
  private loadSub?: Subscription;

  complaintId = 0;
  complaint: ComplaintDetail | null = null;
  isLoading = true;
  notFound = false;

  replyText = '';
  replyImages: PickedImage[] = [];
  isReadingImages = false;
  isSending = false;
  readonly maxImages = MAX_COMPLAINT_IMAGES;

  // image gallery viewer
  gallery: string[] = [];
  galleryIndex = 0;

  readonly maxReply = 2000;
  readonly statusClass = statusClass;
  readonly statusIcon = statusIcon;
  readonly categoryIcon = categoryIcon;
  readonly timeAgo = timeAgo;

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      this.complaintId = Number(params.get('id')) || 0;
      if (!this.complaintId) {
        this.notFound = true;
        this.isLoading = false;
        return;
      }
      this.load(true);
    });

    // Live update from the existing WebSocket when support replies / changes the status
    this.socket.invokeComplaintUpdate.pipe(takeUntil(this.destroy$)).subscribe((msg: any) => {
      if (this.complaintId && (!msg?.message_id || Number(msg.message_id) === this.complaintId)) {
        this.load(false);
      }
    });

    // Light polling as a fallback in case the socket is disconnected
    interval(30000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.complaint && !this.complaint.IsClosed && !this.isSending && typeof document !== 'undefined' && !document.hidden) {
          this.load(false);
        }
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.loadSub?.unsubscribe();
  }

  get messages(): ComplaintReply[] {
    return this.complaint?.Replies ?? [];
  }

  get adminReplyCount(): number {
    return this.messages.filter((m) => m.SenderType === 'Admin').length;
  }

  load(showLoader: boolean): void {
    if (showLoader) this.isLoading = true;
    const previousCount = this.messages.length;

    this.loadSub?.unsubscribe();
    this.loadSub = this.api
      .GetCallWithToken(`${COMPLAINT_API.detail}?ComplaintId=${this.complaintId}`)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          if (res?.responseCode === 200 && res.data) {
            this.complaint = res.data as ComplaintDetail;
            this.notFound = false;
            if (showLoader || this.messages.length !== previousCount) this.scrollToEnd();
          } else if (showLoader) {
            this.notFound = true;
          }
          this.isLoading = false;
        },
        error: (err: any) => {
          if (showLoader) {
            this.errors.handleHttpError(err);
            this.notFound = true;
          }
          this.isLoading = false;
        },
      });
  }

  isMine(m: ComplaintReply): boolean {
    return m.SenderType === 'Customer';
  }

  isSystem(m: ComplaintReply): boolean {
    return m.SenderType === 'System';
  }

  formatDate(value: string): string {
    const d = toLocalDate(value);
    if (!d) return '';
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  /** "Oct 2, 2026" */
  formatDay(value: string): string {
    const d = toLocalDate(value);
    if (!d) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /** "9:29 PM" */
  formatClock(value: string): string {
    const d = toLocalDate(value);
    if (!d) return '';
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }

  formatTime(value: string): string {
    const d = toLocalDate(value);
    if (!d) return '';
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  async onImagesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files;
    if (!files || !files.length) return;
    this.isReadingImages = true;
    try {
      const { images, errors } = await pickImages(files, this.replyImages.length);
      this.replyImages = [...this.replyImages, ...images];
      errors.forEach((e) => this.toastr.error(e));
    } finally {
      input.value = '';
      this.isReadingImages = false;
    }
  }

  removeImage(index: number): void {
    this.replyImages = this.replyImages.filter((_, i) => i !== index);
  }

  onComposerKeydown(event: KeyboardEvent): void {
    // Ctrl/Cmd + Enter sends
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.sendReply();
    }
  }

  sendReply(): void {
    const message = this.replyText.trim();
    if (!this.complaint || this.complaint.IsClosed || this.isSending || this.isReadingImages) return;
    if (!message) {
      this.toastr.error('Please type a message.');
      return;
    }
    if (message.length > this.maxReply) {
      this.toastr.error(`Message cannot exceed ${this.maxReply} characters.`);
      return;
    }

    this.isSending = true;
    this.api
      .PostCallWithToken(
        { ComplaintId: this.complaint.Id, Message: message, Images: this.replyImages.map((i) => i.dataUrl) },
        COMPLAINT_API.reply
      )
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.isSending = false;
          if (res?.responseCode === 200) {
            this.replyText = '';
            this.replyImages = [];
            this.toastr.success(res.responseMessage || 'Message sent.');
            this.load(false);
          } else {
            this.toastr.error(res?.errorMessage || 'Unable to send your message.');
          }
        },
        error: (err: any) => {
          this.isSending = false;
          this.errors.handleHttpError(err);
        },
      });
  }

  openGallery(images: string[], index: number): void {
    if (!images?.length) return;
    this.gallery = images;
    this.galleryIndex = index;
  }

  closeGallery(): void {
    this.gallery = [];
    this.galleryIndex = 0;
  }

  step(delta: number): void {
    if (!this.gallery.length) return;
    this.galleryIndex = (this.galleryIndex + delta + this.gallery.length) % this.gallery.length;
  }

  @HostListener('document:keydown', ['$event'])
  onGalleryKey(event: KeyboardEvent): void {
    if (!this.gallery.length) return;
    if (event.key === 'Escape') this.closeGallery();
    else if (event.key === 'ArrowRight') this.step(1);
    else if (event.key === 'ArrowLeft') this.step(-1);
  }

  goBack(): void {
    this.router.navigate(['/dashboard/complaints']);
  }

  trackById(_: number, m: ComplaintReply): number {
    return m.Id;
  }

  private scrollToEnd(): void {
    setTimeout(() => this.threadEnd?.nativeElement?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 80);
  }
}
