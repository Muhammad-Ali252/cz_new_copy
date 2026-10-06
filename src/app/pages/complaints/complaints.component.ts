import { Component, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged, takeUntil } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';
import { ApiCallService } from '../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../Services/error-handling.service';
import { WebSocketService } from '../../Services/web-socket.service';
import {
  COMPLAINT_API,
  COMPLAINT_STATUSES,
  ComplaintListItem,
  DEFAULT_COMPLAINT_CATEGORIES,
  MAX_COMPLAINT_IMAGES,
  PickedImage,
  categoryIcon,
  pickImages,
  statusClass,
  statusIcon,
  timeAgo,
} from './complaint.models';

@Component({
  standalone: true,
  selector: 'app-complaints',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './complaints.component.html',
  styleUrl: './complaints.component.scss',
})
export class ComplaintsComponent implements OnInit, OnDestroy {
  private api = inject(ApiCallService);
  private errors = inject(ErrorhandlingService);
  private toastr = inject(ToastrService);
  private router = inject(Router);
  private fb = inject(FormBuilder);
  private socket = inject(WebSocketService);

  private destroy$ = new Subject<void>();
  private search$ = new Subject<string>();
  private listSub?: Subscription;

  readonly statuses = COMPLAINT_STATUSES;
  categories: string[] = [...DEFAULT_COMPLAINT_CATEGORIES];

  complaints: ComplaintListItem[] = [];
  counts: Record<string, number> = {};
  activeStatus = '';
  searchText = '';
  pageNumber = 1;
  readonly pageSize = 10;
  totalRecords = 0;
  isLoading = true;
  isLoadingMore = false;

  // New complaint form
  isFormOpen = false;
  isSubmitting = false;
  isReadingImages = false;
  images: PickedImage[] = [];
  readonly maxImages = MAX_COMPLAINT_IMAGES;
  form: FormGroup = this.fb.group({
    category: ['', [Validators.required]],
    subject: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(200)]],
    description: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(2000)]],
  });

  readonly statusClass = statusClass;
  readonly statusIcon = statusIcon;
  readonly categoryIcon = categoryIcon;
  readonly timeAgo = timeAgo;
  readonly skeletons = [1, 2, 3, 4];

  ngOnInit(): void {
    this.loadMeta();
    this.loadComplaints(true);

    this.search$
      .pipe(debounceTime(400), distinctUntilChanged(), takeUntil(this.destroy$))
      .subscribe(() => this.loadComplaints(true));

    // Live update when support replies / changes a status (existing WebSocket)
    this.socket.invokeComplaintUpdate.pipe(takeUntil(this.destroy$)).subscribe(() => this.loadComplaints(true));
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.listSub?.unsubscribe();
    this.toggleBodyScroll(false);
  }

  get totalCount(): number {
    return Object.values(this.counts).reduce((a, b) => a + b, 0);
  }

  get hasMore(): boolean {
    return this.complaints.length < this.totalRecords;
  }

  countFor(status: string): number {
    return this.counts[status] || 0;
  }

  private loadMeta(): void {
    this.api
      .GetCallWithToken(COMPLAINT_API.meta)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          const cats = res?.data?.Categories ?? res?.data?.categories;
          if (res?.responseCode === 200 && Array.isArray(cats) && cats.length) {
            this.categories = cats;
          }
        },
        error: () => {
          /* keep the default category list */
        },
      });
  }

  loadComplaints(reset: boolean): void {
    if (reset) {
      this.pageNumber = 1;
      this.isLoading = true;
    } else {
      this.isLoadingMore = true;
    }

    const payload = {
      PageNumber: this.pageNumber,
      PageSize: this.pageSize,
      Status: this.activeStatus,
      SearchText: this.searchText.trim(),
    };

    this.listSub?.unsubscribe();
    this.listSub = this.api
      .PostCallWithToken(payload, COMPLAINT_API.list)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          if (res?.responseCode === 200 && res.data) {
            const items: ComplaintListItem[] = res.data.Items ?? [];
            this.complaints = reset ? items : [...this.complaints, ...items];
            this.totalRecords = res.data.TotalRecords ?? 0;
            const counts: Record<string, number> = {};
            (res.data.Counts ?? []).forEach((c: any) => (counts[c.Status] = c.Count));
            this.counts = counts;
          } else {
            if (reset) this.complaints = [];
            this.toastr.error(res?.errorMessage || 'Unable to load your complaints.');
          }
          this.isLoading = false;
          this.isLoadingMore = false;
        },
        error: (err: any) => {
          this.errors.handleHttpError(err);
          this.isLoading = false;
          this.isLoadingMore = false;
        },
      });
  }

  setStatus(status: string): void {
    if (this.activeStatus === status) return;
    this.activeStatus = status;
    this.loadComplaints(true);
  }

  onSearch(value: string): void {
    this.searchText = value;
    this.search$.next(value.trim());
  }

  loadMore(): void {
    if (!this.hasMore || this.isLoadingMore) return;
    this.pageNumber++;
    this.loadComplaints(false);
  }

  openComplaint(item: ComplaintListItem): void {
    this.router.navigate(['/dashboard/complaints', item.Id]);
  }

  goBack(): void {
    this.router.navigate(['/dashboard/home']);
  }

  /* ---------------- New complaint ---------------- */

  openForm(): void {
    this.isFormOpen = true;
    this.toggleBodyScroll(true);
  }

  closeForm(force = false): void {
    if (this.isSubmitting && !force) return;
    this.isFormOpen = false;
    this.form.reset({ category: '', subject: '', description: '' });
    this.images = [];
    this.toggleBodyScroll(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isFormOpen) this.closeForm();
  }

  selectCategory(cat: string): void {
    this.form.get('category')?.setValue(cat);
    this.form.get('category')?.markAsTouched();
  }

  async onImagesSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files;
    if (!files || !files.length) return;
    this.isReadingImages = true;
    try {
      const { images, errors } = await pickImages(files, this.images.length);
      this.images = [...this.images, ...images];
      errors.forEach((e) => this.toastr.error(e));
    } finally {
      input.value = '';
      this.isReadingImages = false;
    }
  }

  removeImage(index: number): void {
    this.images = this.images.filter((_, i) => i !== index);
  }

  fieldError(name: string): string {
    const c = this.form.get(name);
    if (!c || !c.touched || !c.errors) return '';
    if (c.errors['required']) {
      return name === 'category' ? 'Please choose a category.' : 'This field is required.';
    }
    if (c.errors['minlength']) return `Please enter at least ${c.errors['minlength'].requiredLength} characters.`;
    if (c.errors['maxlength']) return `Maximum ${c.errors['maxlength'].requiredLength} characters allowed.`;
    return '';
  }

  length(name: string): number {
    return (this.form.get(name)?.value || '').length;
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.value;
    const payload = {
      Subject: (v.subject || '').trim(),
      Category: v.category,
      Description: (v.description || '').trim(),
      Images: this.images.map((i) => i.dataUrl),
    };

    if (payload.Subject.length < 5 || payload.Description.length < 10) {
      this.toastr.error('Please add a few more details before submitting.');
      return;
    }

    this.isSubmitting = true;
    this.api
      .PostCallWithToken(payload, COMPLAINT_API.submit)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.isSubmitting = false;
          if (res?.responseCode === 200) {
            this.toastr.success(res.responseMessage || 'Your complaint has been submitted.');
            this.closeForm(true);
            this.activeStatus = '';
            this.loadComplaints(true);
          } else {
            this.toastr.error(res?.errorMessage || 'Unable to submit your complaint.');
          }
        },
        error: (err: any) => {
          this.isSubmitting = false;
          this.errors.handleHttpError(err);
        },
      });
  }

  trackById(_: number, item: ComplaintListItem): number {
    return item.Id;
  }

  private toggleBodyScroll(lock: boolean): void {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = lock ? 'hidden' : '';
  }
}
