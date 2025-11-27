import {
  ChangeDetectionStrategy,
  Component,
  inject,
  OnInit,
  OnDestroy,
  AfterViewInit,
  ViewChild,
  ElementRef,
  ChangeDetectorRef,
} from '@angular/core';
import {
  FormBuilder,
  FormGroup,
  Validators,
  ReactiveFormsModule,
} from '@angular/forms';
import {
  MatDialogRef,
  MAT_DIALOG_DATA,
  MatDialogModule,
} from '@angular/material/dialog';
import { CommonModule } from '@angular/common';
import { Communication } from '../../../domain';
import { NotificationService } from '../../../presentation/services/notification.service';
import { SocketService } from '../../../../layout/presentation/services/socket.service';
import { MatIconModule } from '@angular/material/icon';
import { Subscription } from 'rxjs';

interface ChatMessage {
  text: string;
  success: boolean;
  timestamp: string;
  senderName?: string;
  senderRole?: string;
}

@Component({
  selector: 'app-notify-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatDialogModule, MatIconModule],
  templateUrl: './notify-dialog.component.html',
  styleUrls: ['./notify-dialog.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotifyDialogComponent implements OnInit, OnDestroy, AfterViewInit {
  private readonly fb = inject(FormBuilder);
  private readonly dialogRef = inject(MatDialogRef<NotifyDialogComponent>);
  private readonly notificationService = inject(NotificationService);
  private readonly socketService = inject(SocketService);
  private readonly cdr = inject(ChangeDetectorRef);

  data: Communication[] = inject(MAT_DIALOG_DATA);
  notifyForm: FormGroup;
  messages: ChatMessage[] = [];
  socketSub?: Subscription;

  @ViewChild('chatContainer') chatContainer!: ElementRef<HTMLDivElement>;
  @ViewChild('chatInput') chatInput!: ElementRef<HTMLTextAreaElement>;

  private initialDataLoaded = false;
  private scrollTimeout: any;

  applicantName: string = '';
  procedureCode: string = '';

  constructor() {
    this.notifyForm = this.fb.group({
      observation: ['', [Validators.required, Validators.minLength(4)]],
    });
  }

  ngOnInit(): void {
    const firstItem = this.data[0];
    this.procedureCode = firstItem?.procedure?.code ?? '---';

    const procedureCodes = this.data
      .map((item) => item.procedure?.code)
      .filter(Boolean);

    if (!procedureCodes.length) return;

    procedureCodes.forEach((code) => this.loadAllHistory(code));
    this.listenSocketMessages();

    this.notifyForm.get('observation')?.valueChanges.subscribe(() => {
      this.adjustTextareaHeight();
    });
  }

  ngAfterViewInit(): void {
    this.scheduleInitialScroll();
  }

  ngOnDestroy(): void {
    this.socketSub?.unsubscribe();
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout);
  }

  get observation() {
    return this.notifyForm.get('observation');
  }

 send(): void {
  if (this.notifyForm.invalid) return;

  const observation = this.notifyForm.value.observation;
  const ids = this.data.map((item) => item.procedure.code);
  const timestamp = new Date().toLocaleString();

  // Mostrar el mensaje que envió el usuario
  this.messages.push({
    text: observation,
    success: false,
    timestamp,
    senderName: 'Tú',
  });

  this.cdr.detectChanges();
  this.scrollToBottom();

  // Enviar al backend, pero ya no mostrar mensaje de éxito/error aquí
  this.notificationService.sendObservation(ids, observation).subscribe({
    next: () => {},
    error: () => {},
  });

  this.notifyForm.reset();
  this.resetTextareaHeight();
}

  private listenSocketMessages(): void {
  this.socketSub = this.socketService
    .listen('whatsappNotification')
    .subscribe((data: any) => {
      const messageText = data.success
        ? 'Mensaje enviado exitosamente'
        : 'Error en el envío del mensaje';

      const newMessage: ChatMessage = {
        text: messageText,
        success: data.success,
        timestamp: new Date().toLocaleString(),
        senderName: 'Sistema',
      };

      this.messages.push(newMessage);
      this.cdr.detectChanges();
      this.scrollToBottom();
    });
}


  close(): void {
    this.dialogRef.close();
  }

  private loadAllHistory(code: string) {
    this.notificationService.getHistory(code).subscribe({
      next: (res) => {
        const items = Array.isArray(res.items) ? res.items : res.items ?? [];
        if (!items.length) {
          this.initialDataLoaded = true;
          return;
        }

        const newMessages = items
          .map((item: any) => ({
            text: item.observation ?? item.message ?? '(sin texto)',
            success: true,
            timestamp: new Date(item.createdAt).toLocaleString(),
            senderName: item.senderName ?? 'Desconocido',
            senderRole: item.senderRole ?? '',
          }))
          .sort(
            (a, b) =>
              new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
          );

        this.messages = [...this.messages, ...newMessages];
        this.initialDataLoaded = true;
        this.cdr.detectChanges();
        this.scheduleInitialScroll();
      },
      error: () => {
        this.initialDataLoaded = true;
      },
    });
  }

  private scheduleInitialScroll() {
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout);
    this.scrollTimeout = setTimeout(() => this.scrollToBottomInstant(), 100);
  }

  private scrollToBottomInstant() {
    if (this.chatContainer?.nativeElement) {
      const container = this.chatContainer.nativeElement;
      container.scrollTop = container.scrollHeight;
    }
  }

  private scrollToBottom() {
    if (this.chatContainer?.nativeElement) {
      const container = this.chatContainer.nativeElement;
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }

  private adjustTextareaHeight() {
    setTimeout(() => {
      if (this.chatInput?.nativeElement) {
        const textarea = this.chatInput.nativeElement;
        textarea.style.height = 'auto';
        const lineHeight = 20;
        const minHeight = 44;
        const maxHeight = 4 * lineHeight + 24;
        textarea.style.height =
          Math.min(Math.max(textarea.scrollHeight, minHeight), maxHeight) + 'px';
      }
    });
  }

  private resetTextareaHeight() {
    setTimeout(() => {
      if (this.chatInput?.nativeElement) {
        this.chatInput.nativeElement.style.height = 'auto';
      }
    });
  }
}