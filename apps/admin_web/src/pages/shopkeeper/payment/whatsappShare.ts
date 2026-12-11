import { normalizeMobile } from '../../../services/customerService';
import type { PaymentStatus } from './paymentTypes';

const COMPANY_SUPPORT_PHONE = '97886 87886';

export type WhatsAppReceiptShareInput = {
  customerName: string;
  customerMobile: string;
  orderReference: string;
  totalPieces: number;
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  paymentStatus: PaymentStatus;
  orderStatus?: string | null;
  expectedDeliveryAt?: string | null;
  expectedDeliveryTime?: string | null;
  branchName: string;
  branchPhone?: string | null;
  receiptUrl?: string | null;
  services?: Array<{
    serviceName: string;
    items?: Array<{
      garmentName: string;
      quantity: number;
    }>;
  }>;
};

export const normalizeWhatsAppMobile = (value: string): string | null => {
  const normalized = normalizeMobile(value);
  if (!normalized) return null;
  if (normalized.length === 10) return `91${normalized}`;
  if (normalized.length === 12 && normalized.startsWith('91')) return normalized;
  if (normalized.length === 11 && normalized.startsWith('0')) return `91${normalized.slice(1)}`;
  return normalized.length >= 10 ? normalized : null;
};

const formatLegacyStatus = (value: string | null | undefined) => {
  const normalized = (value || '').toLowerCase();
  if (normalized === 'created' || normalized === 'draft') return 'Created';
  if (normalized === 'in_process') return 'In Process';
  if (normalized === 'ready') return 'Ready';
  if (normalized === 'delivered') return 'Delivered';
  return value ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Created';
};

const formatLegacyAmount = (value: number) =>
  Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatExpectedDelivery = (dateValue: string | null | undefined, timeValue: string | null | undefined) => {
  if (!dateValue) return 'Not available';
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return 'Not available';
  const formattedDate = date.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return timeValue ? `${formattedDate} ${timeValue}` : formattedDate;
};

export const buildWhatsAppReceiptMessage = (input: WhatsAppReceiptShareInput) => {
  return [
    `Dear ${input.customerName} :`,
    '',
    ' Thank you for placing the order.',
    ` Your Order ID #${input.orderReference}  is ${formatLegacyStatus(input.orderStatus)} with amount of  INR ${formatLegacyAmount(input.totalAmount)} . `,
    ` Expected Delivery Date: ${formatExpectedDelivery(input.expectedDeliveryAt, input.expectedDeliveryTime)}.`,
    ` If you need any help call us at  ${COMPANY_SUPPORT_PHONE}.`,
    ' Thanks ',
    ' Madras Ironing Company ',
    '',
    ` Invoice ${input.receiptUrl ?? ''}`,
  ].join('\n');
};

export const buildWhatsAppUrl = (mobile: string, message: string) =>
  `https://wa.me/${mobile}?text=${encodeURIComponent(message)}`;
