import { Component, ViewChild, ElementRef, AfterViewInit } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiCallService } from '../../../Services/api-call-service.service';
import { ErrorhandlingService } from '../../../Services/error-handling.service';
import { CommonModule } from '@angular/common';
import { ToastrService } from 'ngx-toastr';
import { LoaderService } from '../../../Services/loader-service.service';
import { GuideStep } from '../../../Interfaces/interfaces';
import { UtilsService } from '../../../Services/utils.service';
import { LoaderComponent } from '../../../components/loader/loader.component';

@Component({
  selector: 'app-buy-now',
  templateUrl: './buy-now.component.html',
  styleUrls: ['./buy-now.component.scss'],
  standalone: true,
  imports: [CommonModule, RouterModule, LoaderComponent],
})
export class BuyNowComponent implements AfterViewInit {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('scratchArea') scratchAreaRef!: ElementRef<HTMLDivElement>;
  @ViewChild('brushEffect') brushEffectRef!: ElementRef<HTMLDivElement>;

  private ctx!: CanvasRenderingContext2D;
  isScratching = false;
  isRevealed = false;
  private lastPoint: { x: number; y: number } | null = null;
  cardData: any;
  brushPosition = -50; // Start off-screen
  brushTop = 0;
  particles: { x: number; y: number }[] = [];
  private animationId: number | null = null;
  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private apiCallService: ApiCallService,
    private handleError: ErrorhandlingService,
    private toastr: ToastrService,
    private _loaderService: LoaderService,
    private _utils: UtilsService
  ) {
    this.route.params.subscribe((params) => {
      const rawData = params['cardData'];
      if (rawData) {
        try {
          this.cardData = JSON.parse(decodeURIComponent(rawData));
        } catch (error) {
          console.error('Invalid cardData format:', error);
          this.cardData = {
            title: 'Golden Fortune',
            price: '$20',
            prize: '$200',
          };
        }
      }
    });
  }


  ngOnInit() {
    this.scrollToTopSmooth();
  }
  ngAfterViewInit() {
    // this.showCongratulations();
    this.initCanvas();
    //  if (this.scratchVideo && this.scratchVideo.nativeElement) {
    //    this.scratchVideo.nativeElement.playbackRate = 0.5; // 0.5x speed (half speed)
    //  }
  }

  private initCanvas() {
    const canvas = this.canvasRef.nativeElement;
    const scratchArea = this.scratchAreaRef.nativeElement;
    canvas.width = scratchArea.offsetWidth;
    canvas.height = scratchArea.offsetHeight;

    this.ctx = canvas.getContext('2d')!;
    this.ctx.fillStyle = '#e5e7eb';
    this.ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  hasStarted: boolean = false;

  // Start Auto Scratch ----------------------
  startAutoScratch() {
    if (this.animationId) return; // Prevent multiple animations

    this.isScratching = true;
    this.particles = []; // Reset particles
    const canvas = this.canvasRef.nativeElement;
    const startTime = Date.now();
    let frameCount = 0;

    const animate = () => {
      const elapsed = Date.now() - startTime;
      if (elapsed >= 3000) { // 5 seconds
        // Animation complete
        this.isScratching = false;
        this.brushPosition = -50; // Reset brush position
        this.brushTop = 0;
        this.particles = []; // Clear particles
        if (this.animationId) {
          cancelAnimationFrame(this.animationId);
          this.animationId = null;
        }
        // Reveal prize after 5 seconds if API has responded
        if (this.revealedPrize) {
          this.isRevealed = true;
          this.revealPrize();
          this.showReturnButton = true;
          this.showCongratulations();
        }
        return;
      }

      frameCount++;
      if (frameCount % 6 === 0) { // Scratch every 6th frame (about 10fps instead of 60fps)
        // Random position for rough scratching
        const randomX = Math.random() * canvas.width;
        const randomY = Math.random() * canvas.height;
        this.brushPosition = randomX; // Update brush position for visual effect
        this.brushTop = randomY;

        // Erase canvas at random position with varying size
        this.ctx.globalCompositeOperation = 'destination-out';
        this.ctx.beginPath();
        const radius = 15 + Math.random() * 20; // Random radius between 15-35
        this.ctx.arc(randomX, randomY, radius, 0, Math.PI * 2);
        this.ctx.fill();

        // Add particles at scratch location
        for (let i = 0; i < 3; i++) {
          this.particles.push({
            x: randomX + (Math.random() - 0.5) * 40,
            y: randomY + (Math.random() - 0.5) * 40
          });
        }

        // Limit particles to prevent too many
        if (this.particles.length > 20) {
          this.particles = this.particles.slice(-20);
        }
      }

      this.animationId = requestAnimationFrame(animate);
    };

    this.animationId = requestAnimationFrame(animate);
  }

  showReturnButton: boolean = false;
  showSuccessModal: boolean = false;

  scratchTicket(event: MouseEvent | TouchEvent | null = null) {
    // Removed manual scratching
  }

  closeSuccessModal() {
    this.showSuccessModal = false;
  }

  // Buy Ticket Api Call -------------
  playScratching: boolean = false;
  BuyAndOpenScratchTicket(event: any = null, isFromButton: boolean = false) {
    // this._loaderService.show();
    // Prevent multiple calls
    if (this.isDisabled) {
      this._loaderService.hide();
      return;
    }

    this.playScratching = isFromButton;
    this.isScratching = true;
    this.isRevealed = false;
    this.startAutoScratch();
    this.isDisabled = true;

    const payload = {
      customerId: Number(this.customerId),
      betType: 'scratch',
      bet: this.cardData.ticketprice,
    };

    this.apiCallService
      .PostCallWithToken(payload, 'Spinner/CustomerBet')
      .subscribe(
        (response) => {
          this.playScratching = false;
          if (response && response.responseCode === 200) {
            this.revealedPrize = response.data;
            // Reveal will happen after 5 seconds animation
            this._loaderService?.triggerWalletFunction();
            this._loaderService.hide();
          } else {
            this.handleError.handleResponseError(response);
            this._loaderService.hide();
          }

          // Allow another call only after response
          this.isDisabled = false;
        },
        (error) => {
          this.handleError.handleHttpError(error);
          this.isDisabled = false;
          this.playScratching = false;
          this._loaderService.hide();
        }
      );
  }

  // Reveal Price or Close Modlaa Functions ---------

  revealPrize() {
    if (this.isRevealed) return;

    const canvas = this.canvasRef.nativeElement;
    this.ctx.globalCompositeOperation = 'destination-out';
    this.ctx.fillRect(0, 0, canvas.width, canvas.height);
    // this.isRevealed = true;
  }

  get customerId() {
    return localStorage.getItem('customerId');
  }

  revealedPrize: number = 0;
  isDisabled: boolean = false;

  showCongrats: boolean = false;
  private showCongratulations() {
    this.showCongrats = true;
  }
  closeModal() {
    this.showCongrats = false;
    // this.router.navigate(['dashboard/SectrechCards']);
  }

  redirectToCards() {
    this.isRevealed = false;
    this.showCongrats = false;
    this.isScratching = false;
    this.BuyAndOpenScratchTicket();
    // this.router.navigate(['dashboard/SectrechCards']);
  }

  // Show Guide User Manual -------------------

  showGuide() {
    const steps: GuideStep[] = [
      {
        imageUrlLg:
          'https://cmax-2.pages.dev/assets/usermanual/scratchwin.png',

      },
      // {
      //   imageUrlLg: '/Images/user-manual/scratch-cards/card-inner-after-lg.png',
      //   imageUrlSm: '/Images/user-manual/scratch-cards/card-inner-after-sm.png',
      //   alt: 'scratch card after revealed',
      // },
    ];

    this._utils.open(steps, 0, {
      title: 'Scratch Card Guide',
    });
  }
  back() {
    window.history.back();
  }

  private scrollToTopSmooth(): void {
    try {
      // Use smooth scrolling when supported
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      // Fallback for older browsers/environments
      try {
        window.scrollTo(0, 0);
      } catch {
        // ignore
      }
    }
  }
}
