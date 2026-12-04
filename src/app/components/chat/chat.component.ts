import { ApiPayloadService } from './../../Services/api-payload-service.service';
import {
  Component,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';
import {
  faDownload,
  faMinus,
  faExpand,
  faTimes,
  faPlus,
  faPaperPlane,
  faCheckDouble,
  faCheck,
} from '@fortawesome/free-solid-svg-icons';

import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ComingMessage,
  Message,
  UserReceive,
} from '../../Interfaces/interfaces';
import { ApiCallService } from '../../Services/api-call-service.service';
import { response } from 'express';
import { WebSocketService } from '../../Services/web-socket.service';
import { ToastrService } from 'ngx-toastr';
import { LoaderService } from '../../Services/loader-service.service';
import { Subject, takeUntil } from 'rxjs';
import { GameService } from '../../Services/game.service';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { MusicService } from '../../Services/music.service';
import { UtilsService } from '../../Services/utils.service';

@Component({
  selector: 'app-chat',
  standalone: true,
  providers: [ApiCallService],
  templateUrl: './chat.component.html',
  styleUrls: ['./chat.component.scss'],
  imports: [CommonModule, FormsModule, FontAwesomeModule],
})
export class ChatComponent implements OnInit, OnDestroy {
  @ViewChild('videoElement', { static: false }) videoElement!: ElementRef;
  @ViewChild('camera') cameraElement!: ElementRef;
  @ViewChild('canvasElement', { static: false }) canvasElement!: ElementRef;
  capturedImage: string | null = null;
  showPreview: boolean = false;
  IsEngaged: boolean = false;

  private _apiCall = inject(ApiCallService);

  isCameraOpen = false;
  videoStream: MediaStream | null = null;
  @ViewChild('imageModal') imageModal!: ElementRef;
  selectedImageUrl: string | null = null;

  constructor(
    private _websocketService: WebSocketService,
    private toastr: ToastrService,
    private elRef: ElementRef,
    private loaderService: LoaderService,
    private gameService: GameService,
    private musicService: MusicService,
    private _utilsService: UtilsService,
  ) {}

  Download = faDownload;
  Minimize = faMinus;
  Maximize = faExpand;
  Close = faTimes;
  Plus = faPlus;
  PaperPlane = faPaperPlane;
  CheckDouble = faCheckDouble;
  Check = faCheck;
  messages: UserReceive[] = [];
  private destroy$ = new Subject<void>();
  loading: boolean = false;

  ngOnInit(): void {
    this.handleIncomingMsg();
    this.MessageHistory();
    this.sendSeenMessage();
    this._websocketService
      .getTriggerChatHistoryObservable()
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.MessageHistory();
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  getAllChat() {
    const payload = {
      pageNumber: 1,
      pageSize: 10,
    };
    this._apiCall
      .PostCallWithToken(payload, 'messages/GetSupportChatApp')
      .subscribe((response) => {
        if (response.responseCode === 200) {
          this._utilsService.triggerChatReadFunction();
          this.messages = response.data;
          this.getCustomerEngagement();
        } else {
          this._apiCall.handleError(response);
        }
      });
  }

  newMessage: string = '';
  stream: MediaStream | null = null;

  openCamera() {
    this.isCameraOpen = true;
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: true })
        .then((stream) => {
          this.videoStream = stream;
          this.isCameraOpen = true;
          this.videoElement.nativeElement.srcObject = stream;
        })
        .catch((error) => {
          // console.error('Error opening camera', error);
        });
    }
  }

  closeCamera() {
    if (this.videoStream) {
      this.videoStream.getTracks().forEach((track) => track.stop());
    }
    this.isCameraOpen = false;
  }

  capturePicture() {
    const video = this.videoElement.nativeElement;
    const canvas = this.canvasElement.nativeElement;
    const context = canvas.getContext('2d');

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    this.capturedImage = canvas.toDataURL('image/png');
    this.showPreview = true;
    this.base64 = this.capturedImage || undefined;
  }

  retakePhoto() {
    this.capturedImage = null;
    this.showPreview = false;
  }

  showOptionsMenu = false;

  toggleOptionsMenu() {
    this.showOptionsMenu = !this.showOptionsMenu;
  }

  triggerFileInput(fileInput: HTMLInputElement) {
    fileInput.click();
  }

  clearSelection() {
    this.imageURL = '';
    this.base64 = '';
  }

  base64?: string | null;
  imageURL?: string;

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;

    if (input?.files?.length) {
      const selectedFile = input.files[0];

      const reader = new FileReader();
      reader.onload = () => {
        this.base64 = reader.result as string;
      };
      reader.readAsDataURL(selectedFile);

      this.imageURL = URL.createObjectURL(selectedFile);
    }
    if (this.imageURL) {
      this.showOptionsMenu = false;
    }
  }

  getBase64(): string | undefined {
    return this.base64 ?? undefined;
  }

  imageurl: any;

  UploadMessageImage() {
    this.loading = true;
    const payload = { base64: this.getBase64() };

    this._apiCall.PostCallWithToken(payload, 'messages/uploadImage').subscribe(
      (response: any) => {
        this.imageurl = response.data;
        this.sendMessagePayload.Message = this.newMessage;
        this.sendMessagePayload.ImageUrl = this.imageurl;
        this.sendMessagePayload.Time = new Date().toISOString();
        const msgToSend = { ...this.sendMessagePayload };
        this.sendWithEngagementCheck(msgToSend);
        this.newMessage = '';
        this.imageurl = '';
        this.loading = false;
      },
      (error: any) => {
        this.loading = false;
      },
    );
  }

  sendMessage(event: Event | null): void {
    if (
      this.sendMessagePayload.SenderName &&
      this.sendMessagePayload.SenderName != ''
    ) {
      if (event) {
        event.preventDefault();
      }
      const base64Value = this.getBase64();
      this.sendMessagePayload.Time = new Date().toISOString();
      this.sendMessagePayload.message_id = Math.floor(
        100000000 + Math.random() * 900000000,
      );
      if (base64Value) {
        this.UploadMessageImage();
      } else if (
        this.newMessage &&
        this.newMessage.trim() &&
        this.newMessage != ''
      ) {
        const cleanMsg = this.newMessage.replace(/\n*$/, '');
        if (this.replyingTo) {
          const refParsed = this.parseMsg(this.replyingTo.Message || '');
          this.sendMessagePayload.Message = JSON.stringify({
            msg: cleanMsg,
            rId: this.replyingTo.Id || this.replyingTo.id || 0,
            rMsg: (refParsed.text || '').substring(0, 80),
            rFrom: this.replyingTo.SenderName || this.replyingTo.MessageFrom || ''
          });
          this.replyingTo = null;
        } else {
          this.sendMessagePayload.Message = cleanMsg;
        }

        if (this.sendMessagePayload.MessageType == 'peer_to_peer') {
          this.sendMessagePayload.IsSeen = true;
        }
        this.sendMessagePayload.ImageUrl = '';
        const msgToSend = { ...this.sendMessagePayload };
        this.newMessage = '';
        this.scrollToBottom();
        this.sendWithEngagementCheck(msgToSend);
      }

      const textarea = document.querySelector(
        'textarea',
      ) as HTMLTextAreaElement;
      if (textarea) {
        textarea.style.height = 'auto';
        textarea.style.height = '44px';
      }
      this._utilsService.triggerChatReadFunction();
      this.clearSelection();
    } else {
      this.toastr.info(
        'Error while sending message. Try refresh or re-login the app',
        'Message',
      );
    }
  }

  onTextareaKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage(event);
    }
  }

  messageSeenPayload: any = {
    UserId: this.swapSendingId || '',
    SenderId: this.getUserId(),
    SenderName: this.getUserName(),
    AddedBy: localStorage.getItem('email'),
    Token: localStorage.getItem('token'),
    IsSeen: true,
    Message: null,
    MessageFrom: 'Customer',
    MessageType: this.IsMessageType ? 'peer_to_peer' : 'Agent',
  };

  sendSeenMessage() {
    this._websocketService.sendMessage(this.messageSeenPayload);
  }

  getUserRole(): string | null {
    return localStorage.getItem('userType');
  }

  getUserId(): string | null {
    return localStorage.getItem('userId');
  }

  getUserName(): string | null {
    return localStorage.getItem('userName');
  }

  sendMessagePayload: any = {
    UserId: this.swapSendingId || '',
    SenderId: this.getUserId(),
    SenderName: this.getUserName(),
    Message: '',
    MessageType: this.IsMessageType === true ? 'peer_to_peer' : 'Agent',
    IsEngaged: this.IsEngaged,
    MessageFrom: 'Customer',
    ImageUrl: '',
    AddedBy: localStorage.getItem('email'),
    Token: localStorage.getItem('token'),
    IsSeen: false,
    message_id: 0,
    Time: new Date().toISOString(),
  };

  IsMessageType?: boolean = false;
  swapSendingId?: string = '';

  replyingTo: any = null;

  parseMsg(raw: string): { text: string; rId?: number; rMsg?: string; rFrom?: string } {
    if (!raw) return { text: '' };
    try {
      if (raw.startsWith('{')) {
        const p = JSON.parse(raw);
        if (typeof p.msg === 'string') return { text: p.msg, rId: p.rId, rMsg: p.rMsg, rFrom: p.rFrom };
      }
    } catch {}
    return { text: raw };
  }

  isReplyLoading: boolean = false;

  startReply(message: any): void {
    this.replyingTo = message;
    if (message.Id || message.id) return;
    this.isReplyLoading = true;
    const payload = { pageNumber: 1, pageSize: 20 };
    this._apiCall.PostCallWithToken(payload, 'messages/GetSupportChatApp').subscribe(
      (response: any) => {
        this.isReplyLoading = false;
        if (response?.responseCode === 200 && response.data) {
          const history: any[] = response.data;
          const matched = history.find((h: any) =>
            (message.message_id && h.message_id && h.message_id === message.message_id) ||
            (h.Id && h.Message === message.Message && h.MessageFrom === message.MessageFrom)
          );
          if (matched?.Id) {
            const idx = this.messages.findIndex(
              (m: any) => m === message || (message.message_id && m.message_id === message.message_id)
            );
            if (idx !== -1) {
              (this.messages[idx] as any).Id = matched.Id;
              this.replyingTo = this.messages[idx];
            } else {
              message.Id = matched.Id;
            }
          }
        }
      },
      () => { this.isReplyLoading = false; }
    );
  }

  cancelReply(): void {
    this.replyingTo = null;
    this.isReplyLoading = false;
  }

  handleIncomingMsg() {
    this._websocketService.invokeMessages.subscribe((message: any) => {
      if (message) {
        message.Time =
          message.Time ??
          message.time ??
          message.Timestamp ??
          message.timestamp ??
          new Date().toISOString();
      }

      // Handle edited message from agent
      if (message.MessageType === 'EditedMessage') {
        const idx = this.messages.findIndex(
          (m: any) =>
            (message.message_id && m.message_id === message.message_id) ||
            (message.Id && m.Id === message.Id)
        );
        if (idx !== -1) {
          this.messages[idx].Message = message.Message;
          (this.messages[idx] as any).IsEdited = true;
        }
        return;
      }

      if (message.MessageFrom != 'Customer') {
        if (message.Message && message.Message.toString() !== '7808') {
          this.musicService.playBell();
          // this.toastr.info(message.Message, 'New Message');
        }
      }

      if (message && message.Message != null) {
        if (message.Message.toString() !== '7808') {
          const existingMessageIndex = message.message_id
            ? this.messages.findIndex(
                (msg) =>
                  msg.message_id === message.message_id &&
                  msg.Message === message.Message,
              )
            : -1;

          if (existingMessageIndex !== -1) {
            this.messages[existingMessageIndex].IsSeen = message.IsSeen;
            this.messages[existingMessageIndex].IsDelivered =
              message.IsDelivered;
          } else {
            this.messages.push(message);
          }
        }

        this.scrollToBottom();
        if (message.ImageUrl) {
          this.getMesggImage(message.ImageUrl);
        }

        if (
           message.MessageFrom != 'Customer' &&
         message.MessageFrom != 'System' &&
        message.MessageType != 'UnEngaged'
        ) {
          if (message.AgentId != '00000000-0000-0000-0000-000000000000') {
            this.swapSendingId = message.AgentId;
          } else {
            this.swapSendingId = message.SenderId;
          }
          this.IsMessageType = true;
          this.sendMessagePayload.UserId = this.swapSendingId;
          this.sendMessagePayload.MessageType = 'peer_to_peer';
        }
      } else if (
        message &&
        message.Message == null &&
        message.IsSeen &&
        message.IsDelivered
      ) {
        this.messages.forEach((data) => {
          data.IsSeen = true;
        });
      }

      if (
        message.MessageType == 'UnEngaged' ||
        message.MessageType == 'Agent_UnEngaged'
      ) {
        this.swapSendingId = '';
        this.IsMessageType = false;
        this.sendMessagePayload.UserId = this.swapSendingId;
        this.sendMessagePayload.MessageType = 'Agent';
      }
    });
  }

  Image64: any;
  getMesggImage(imageUrl: string) {
    const payload = 'messages/DownloadImage?filename=' + imageUrl;
    this._apiCall.GetCallWithToken(payload).subscribe((response) => {
      if (response && response.responseCode === 200) {
        const imageBase64 = response.data.base64String;
        this.messages.forEach((message) => {
          if (message.ImageUrl === imageUrl) {
            message.ImageUrl = imageBase64;
          }
        });
      } else if (response && response.responseCode === 400) {
        // console.log('Data fetch failed', response);
      }
    });
  }

  onPaste(event: ClipboardEvent): void {
    const clipboardData = event.clipboardData;

    if (clipboardData) {
      const items = clipboardData.items;

      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const reader = new FileReader();

            reader.onload = (e: any) => {
              this.base64 = reader.result as string;
              const base64Image = e.target.result;
            };

            reader.readAsDataURL(file);
            this.imageURL = URL.createObjectURL(file);
          }
        }
      }

      if (this.imageURL) {
        this.showOptionsMenu = false;
      }
    }
  }

  pageNumber: number = 1;

  MessageHistoryPayload: any = {
    pageNumber: this.pageNumber || 1,
    pageSize: 10,
    searchText: '',
    startDate: '',
    serialNumber: 1,
    isExport: false,
    endDate: '',
    orderBy: '',
  };

  MessageHistory() {
    this.loading = true;
    const payload = this.MessageHistoryPayload;
    this._apiCall
      .PostCallWithToken(payload, 'messages/GetSupportChatApp')
      .subscribe(
        (response: any) => {
          this._utilsService.triggerChatReadFunction();
          this.getCustomerEngagement();
          if (this.messages.length > 0) {
            if (response.data.length > 0) {
              this.messages = [...response.data.reverse(), ...this.messages];
              response.data.forEach((message: any) => {
                if (message.ImageUrl !== '' && message.ImageUrl !== null) {
                  this.getMesggImage(message.ImageUrl);
                }
              });
            } else {
              this.toastr.info('No more conversation history found', 'Info');
              this.loading = false;
              return;
            }
          } else {
            this.messages = response.data.reverse();
            this.scrollToBottom();
            response.data.forEach((message: any) => {
              if (message.ImageUrl !== '' && message.ImageUrl !== null) {
                this.getMesggImage(message.ImageUrl);
              }
            });
          }
          this.MessageHistoryPayload.pageNumber++;
        },
        (error: any) => {
          // console.log(' failed:', error);
        },
      )
      .add(() => {
        this.loading = false;
      });
  }

  isUserScrolledUp: boolean = false;

  onScroll(event: any): void {
    const chatListElement =
      this.elRef.nativeElement.querySelector('.chat-body');
    if (chatListElement && chatListElement.scrollTop === 0) {
      this.onScrollUp(this.messages[0].SenderId);
    } else if (chatListElement) {
      const isAtBottom =
        chatListElement.scrollHeight - chatListElement.scrollTop ===
        chatListElement.clientHeight;
      const isLastCustomerMsg = this.messages[this.messages.length - 1];
      if (isAtBottom && isLastCustomerMsg.SenderId != this.getUserId()) {
        this.sendSeenMessage();
      }
    }
  }

  onScrollUp(customerId: string): void {
    this.MessageHistory();
  }

  scrollToBottom(): void {
    try {
      setTimeout(() => {
        this.chatBody.nativeElement.scrollTop =
          this.chatBody?.nativeElement?.scrollHeight;
      }, 100);
    } catch (err) {
      // console.error('Scroll to bottom failed:', err);
    }
  }

  @ViewChild('chatBody') chatBody!: ElementRef;

  showHideChat() {
    this._utilsService.toggleComponentVisibility(false);
    this._utilsService.triggerChatReadFunction();
  }

  adjustHeight(event: Event) {
    const textarea = event.target as HTMLTextAreaElement;

    textarea.style.height = 'auto';

    const lineHeight = 24;
    const padding = 24;
    const minHeight = 48;

    const contentHeight = textarea.scrollHeight - padding;
    const lines = Math.ceil(contentHeight / lineHeight);

    if (lines <= 1) {
      textarea.style.height = `${minHeight}px`;
      textarea.style.overflowY = 'hidden';
    } else if (lines === 2) {
      textarea.style.height = `${minHeight + lineHeight}px`;
      textarea.style.overflowY = 'hidden';
    } else if (lines === 3) {
      textarea.style.height = `${minHeight + lineHeight * 2}px`;
      textarea.style.overflowY = 'hidden';
    } else {
      textarea.style.height = `${minHeight + lineHeight * 2}px`;
      textarea.style.overflowY = 'auto';
    }
  }

  openImageModal(imageUrl: string): void {
    this.selectedImageUrl = imageUrl;
    this.imageModal.nativeElement.style.display = 'flex';
  }

  closeImageModal(): void {
    this.selectedImageUrl = null;
    this.imageModal.nativeElement.style.display = 'none';
  }

  isInputFocused = false;

  onInputFocus() {
    if (window.innerWidth <= 768) {
      this.isInputFocused = true;
      this.scrollToBottom();
    }
  }

  onInputBlur() {
    this.isInputFocused = false;
  }

  getCustomerEngagement(): void {
    const customerId = localStorage.getItem('customerId');

    if (!customerId) {
      console.warn('Local storage mein customerId nahi mili.');
      return;
    }

    const payload = `Customer/GetCustomerEngage?Customerid=${customerId}`;

    this._apiCall.PostCallWithToken(null, payload).subscribe({
      next: (response) => {
        if (response && response.responseCode === 200) {
          if (response.data) {
            this.IsMessageType = true;
            this.swapSendingId = response.data.UserId;

            this.sendMessagePayload.UserId = this.swapSendingId;
            this.sendMessagePayload.MessageType = 'peer_to_peer';
          } else {
            this.IsMessageType = false;
            this.swapSendingId = '';

            this.sendMessagePayload.UserId = '';
            this.sendMessagePayload.MessageType = 'Agent';
          }
        } else if (response && response.responseCode === 400) {
          console.log('Data fetch failed', response);
        }
      },
      error: (error) => {
        console.error('API call error:', error);
      },
    });
  }

  sendWithEngagementCheck(payload: any): void {
    const customerId = localStorage.getItem('customerId');
    if (!customerId) {
      this._websocketService.sendMessage(payload);
      return;
    }
    this._apiCall.PostCallWithToken(null, `Customer/GetCustomerEngage?Customerid=${customerId}`).subscribe({
      next: (response) => {
        if (response?.responseCode === 200) {
          if (response.data) {
            this.IsMessageType = true;
            this.swapSendingId = response.data.UserId;
            payload.UserId = this.swapSendingId;
            payload.MessageType = 'peer_to_peer';
            payload.IsSeen = true;
            this.sendMessagePayload.UserId = this.swapSendingId;
            this.sendMessagePayload.MessageType = 'peer_to_peer';
            this.sendMessagePayload.IsSeen = true;
          } else {
            this.IsMessageType = false;
            this.swapSendingId = '';
            payload.UserId = '';
            payload.MessageType = 'Agent';
            payload.IsSeen = false;
            this.sendMessagePayload.UserId = '';
            this.sendMessagePayload.MessageType = 'Agent';
            this.sendMessagePayload.IsSeen = false;
          }
        }
        payload.Token = localStorage.getItem('token');
        this._websocketService.sendMessage(payload);
      },
      error: () => {
        this._websocketService.sendMessage(payload);
      },
    });
  }

  trackByMessageId(index: number, message: UserReceive): number {
    return message.message_id;
  }
}
