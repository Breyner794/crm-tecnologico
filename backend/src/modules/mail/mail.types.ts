export const MAIL_QUEUE = 'mail';

export interface MailRecipient {
  email: string;
  name?: string;
}

export interface SendMailJob {
  to: MailRecipient[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: MailRecipient;
  /** Etiqueta para rastrear el tipo de envío en el panel de Brevo. */
  tags?: string[];
}

export interface CriticalErrorAlert {
  incidentId: string;
  module: string;
  message: string;
  occurrences: number;
  path?: string;
  userEmail?: string;
  occurredAt: Date;
}

export interface OrderNotification {
  orderNumber: string;
  customerName: string;
  status: string;
  statusLabel: string;
  equipment?: string;
  trackingUrl?: string;
  technicianName?: string;
  note?: string;
}
