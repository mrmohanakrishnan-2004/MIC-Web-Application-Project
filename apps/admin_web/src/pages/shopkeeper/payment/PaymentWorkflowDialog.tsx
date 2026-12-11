import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Snackbar, TextField, Typography, useMediaQuery, useTheme } from '@mui/material';
import { useAuth } from '../../../auth/AuthProvider';
import { supabase } from '../../../lib/supabase';
import type {
  ConfirmedOrderBatchResult,
  PaymentBatchSummary,
  PaymentChoice,
  PaymentEntry,
  PaymentMethod,
  PaymentSummary,
  PaymentWorkflowStep,
  ReceiptModel,
} from './paymentTypes';
import {
  createPaymentClientRequestId,
  getOrderBatchPaymentSummary,
  getServiceOrderPaymentSummary,
  getServiceOrderPaymentSummaryExact,
  recordOrderBatchPayment,
  recordServiceOrderPayment,
  voidOrderBatchPayment,
  voidServiceOrderPayment,
} from './paymentApi';
import { getPaymentErrorMessage, logPaymentError } from './paymentErrors';
import { clampMoney, formatCurrency, paymentStatusFor, toNumber } from './paymentUtils';
import { buildWhatsAppReceiptMessage, buildWhatsAppUrl } from './whatsappShare';
import { PaymentStepIndicator } from './PaymentStepIndicator';
import { PaymentSummaryCards } from './PaymentSummaryCards';
import { PaymentCollectionStep } from './PaymentCollectionStep';
import { PaymentResultStep } from './PaymentResultStep';
import { PaymentReceiptStep } from './PaymentReceiptStep';
import { PaymentCompletionStep } from './PaymentCompletionStep';
import { PaymentHistoryList } from './PaymentHistoryList';
import { ensureCustomerReceiptLink, fetchCustomerReceiptByToken } from './customerReceiptService';

export type PaymentWorkflowDialogProps = {
  open: boolean;
  confirmedBatch: ConfirmedOrderBatchResult | null;
  customerName: string;
  customerMobile: string;
  customerAlternateMobile?: string | null;
  branchName: string;
  branchId?: string | null;
  branchCode?: string | null;
  orderDate: string;
  serviceOrderId?: string | null;
  exactOrderNumber?: string | null;
  onFinish: () => void;
};

const methodDefault: PaymentMethod = 'cash';

const toLastPaymentSummary = (summary: PaymentBatchSummary, amountPaidNow = 0, method: PaymentMethod | null = null, transactionReference: string | null = null): PaymentSummary => ({
  batchId: summary.orderBatchId,
  grandTotal: summary.grandTotal,
  amountPaidNow,
  totalPaid: summary.totalPaid,
  balanceAmount: summary.balanceAmount,
  paymentStatus: summary.paymentStatus,
  method,
  transactionReference,
  paidAt: new Date().toISOString(),
});

export function PaymentWorkflowDialog({
  open,
  confirmedBatch,
  customerName,
  customerMobile,
  customerAlternateMobile,
  branchName,
  branchId,
  branchCode,
  orderDate,
  serviceOrderId,
  exactOrderNumber,
  onFinish,
}: PaymentWorkflowDialogProps) {
  const { employee } = useAuth();
  const theme = useTheme();
  const isPhoneViewport = useMediaQuery(theme.breakpoints.down('sm'));
  const [step, setStep] = useState<PaymentWorkflowStep>('payment');
  const [choice, setChoice] = useState<PaymentChoice>('full');
  const [method, setMethod] = useState<PaymentMethod>(methodDefault);
  const [amount, setAmount] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [summary, setSummary] = useState<PaymentBatchSummary | null>(null);
  const [lastSummary, setLastSummary] = useState<PaymentSummary | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryRefreshing, setSummaryRefreshing] = useState(false);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [voidSubmittingPaymentId, setVoidSubmittingPaymentId] = useState<string | null>(null);
  const [sharingReceipt, setSharingReceipt] = useState(false);
  const [receiptAlternate, setReceiptAlternate] = useState<{ batchId: string; mobile: string | null } | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [voidTarget, setVoidTarget] = useState<PaymentEntry | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidError, setVoidError] = useState('');
  const [branchPhone, setBranchPhone] = useState<string | null>(null);
  const requestIdRef = useRef<string | null>(null);
  const choiceTouchedRef = useRef(false);
  const whatsappOpenInFlightRef = useRef(false);

  const canVoidPayments = employee?.role === 'owner' || employee?.role === 'admin';
  const grandTotal = summary?.grandTotal ?? toNumber(confirmedBatch?.grand_total ?? null);
  const totalPaid = summary?.totalPaid ?? 0;
  const balanceDue = summary?.balanceAmount ?? clampMoney(grandTotal - totalPaid);
  const history = summary?.payments ?? [];
  const amountNow = choice === 'later' ? 0 : Number(amount || 0);
  const newTotalPaid = clampMoney(totalPaid + (Number.isFinite(amountNow) ? amountNow : 0));
  const remainingBalance = clampMoney(grandTotal - newTotalPaid);
  const orderReference = summary?.batchNumber ?? confirmedBatch?.child_orders[0]?.order_number ?? confirmedBatch?.orderBatchNumber ?? confirmedBatch?.orderBatchId ?? 'Order';
  const mutating = paymentSubmitting || Boolean(voidSubmittingPaymentId);
  const isServiceScopedPayment = Boolean(serviceOrderId);

  const receipt = useMemo<ReceiptModel | null>(() => {
    if (!confirmedBatch || !lastSummary) return null;
    return {
      companyName: 'Madras Ironing Company',
      branchName,
      branchCode,
      orderReference,
      orderDate,
      customerName,
      customerMobile,
      confirmedBatch,
      paymentSummary: lastSummary,
      paymentHistory: history,
    };
  }, [branchCode, branchName, confirmedBatch, customerMobile, customerName, history, lastSummary, orderDate, orderReference]);

  const receiptBatchId = step === 'receipt' ? receipt?.paymentSummary.batchId : undefined;
  useEffect(() => {
    if (!open || !receiptBatchId || customerAlternateMobile !== undefined) return;
    let active = true;
    void (async () => {
      const { data } = await supabase.from('order_batches')
        .select('customers(alternate_mobile)')
        .eq('id', receiptBatchId)
        .maybeSingle();
      if (!active) return;
      const customer = Array.isArray(data?.customers) ? data.customers[0] : data?.customers;
      setReceiptAlternate({ batchId: receiptBatchId, mobile: customer?.alternate_mobile ?? null });
    })();
    return () => { active = false; };
  }, [open, receiptBatchId, customerAlternateMobile]);

  useEffect(() => {
    if (!open || !branchId) {
      setBranchPhone(null);
      return;
    }

    let active = true;
    void (async () => {
      const { data, error } = await supabase.from('branches').select('phone').eq('id', branchId).maybeSingle();
      if (!active) return;
      if (error) {
        setBranchPhone(null);
        return;
      }
      setBranchPhone(typeof data?.phone === 'string' && data.phone.trim() ? data.phone.trim() : null);
    })();

    return () => {
      active = false;
    };
  }, [branchId, open]);

  const refreshSummary = async (mode: 'load' | 'refresh' = 'refresh'): Promise<PaymentBatchSummary | null> => {
    if (!confirmedBatch?.orderBatchId) return null;
    if (mode === 'load') setSummaryLoading(true);
    else setSummaryRefreshing(true);
    setError('');
    try {
      const nextSummary = serviceOrderId
        ? exactOrderNumber
          ? await getServiceOrderPaymentSummaryExact(serviceOrderId, exactOrderNumber)
          : await getServiceOrderPaymentSummary(serviceOrderId)
        : await getOrderBatchPaymentSummary(confirmedBatch.orderBatchId);
      setSummary(nextSummary);
      if (choice === 'full') setAmount(nextSummary.balanceAmount > 0 ? nextSummary.balanceAmount.toFixed(2) : '');
      return nextSummary;
    } catch (err) {
      logPaymentError('load payment summary', err);
      setError(getPaymentErrorMessage(err));
      return null;
    } finally {
      setSummaryLoading(false);
      setSummaryRefreshing(false);
    }
  };

  const openWhatsApp = async (mobile: string) => {
    if (!receipt) {
      setNotice('Receipt data is not ready yet.');
      return;
    }

    if (whatsappOpenInFlightRef.current) return;
    // Open during the click so the browser permits the tab. Load the receipt before navigating it.
    const win = window.open('about:blank', '_blank');
    if (!win) {
      setNotice('Unable to open WhatsApp. Allow pop-ups and try again.');
      return;
    }
    win.opener = null;

    whatsappOpenInFlightRef.current = true;
    setSharingReceipt(true);
    try {
      const receiptLink = await ensureCustomerReceiptLink(receipt.paymentSummary.batchId);
      const customerReceipt = await fetchCustomerReceiptByToken(receiptLink.token);
      const message = buildWhatsAppReceiptMessage({
        customerName: receipt.customerName,
        customerMobile: mobile,
        orderReference: receipt.orderReference,
        totalPieces: toNumber(receipt.confirmedBatch.total_pieces),
        totalAmount: toNumber(receipt.confirmedBatch.grand_total),
        paidAmount: receipt.paymentSummary.totalPaid,
        pendingAmount: receipt.paymentSummary.balanceAmount,
        paymentStatus: receipt.paymentSummary.paymentStatus,
        orderStatus: customerReceipt?.orderStatus,
        expectedDeliveryAt: customerReceipt?.expectedDeliveryAt,
        expectedDeliveryTime: customerReceipt?.expectedDeliveryTime,
        branchName,
        branchPhone: customerReceipt?.branchPhone ?? branchPhone,
        receiptUrl: receiptLink.url,
        services: customerReceipt?.services.map((service) => ({
          serviceName: service.serviceName,
          items: service.items.map((item) => ({
            garmentName: item.garmentName,
            quantity: item.quantity,
          })),
        })),
      });
      win.location.replace(buildWhatsAppUrl(mobile, message));
      setNotice('WhatsApp opened in a new tab.');
    } catch {
      win.close();
      setNotice('Unable to prepare the WhatsApp receipt. Please try again.');
    } finally {
      whatsappOpenInFlightRef.current = false;
      setSharingReceipt(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setStep('payment');
    setChoice('later');
    setMethod(methodDefault);
    setAmount('');
    setReference('');
    setNotes('');
    setSummary(null);
    setLastSummary(null);
    setError('');
    setNotice('');
    setVoidTarget(null);
    setVoidReason('');
    setVoidError('');
    requestIdRef.current = null;
    void refreshSummary('load');
    choiceTouchedRef.current = false;
  }, [open, confirmedBatch?.orderBatchId, serviceOrderId, exactOrderNumber]);

  useEffect(() => {
    if (!open) return;
    if (choiceTouchedRef.current) return;
    if (!summary) return;
    if (summary.paymentStatus === 'paid') setChoice('full');
    else if (summary.paymentStatus === 'partially_paid') setChoice('partial');
    else setChoice('later');
  }, [open, summary?.paymentStatus]);

  const resetPaymentEntry = (nextChoice: PaymentChoice, currentBalance: number) => {
    choiceTouchedRef.current = true;
    setChoice(nextChoice);
    setError('');
    setReference('');
    setNotes('');
    requestIdRef.current = null;
    if (nextChoice === 'full') setAmount(currentBalance > 0 ? currentBalance.toFixed(2) : '');
    if (nextChoice === 'partial') setAmount('');
    if (nextChoice === 'later') setAmount('');
  };

  const validate = (): string => {
    if (!confirmedBatch?.orderBatchId) return 'Payment details are missing. Please confirm the order again.';
    if (choice === 'later') return '';
    if (!Number.isFinite(amountNow)) return 'Enter a valid payment amount.';
    if (amountNow <= 0) return 'Payment amount must be greater than zero.';
    if (amountNow > balanceDue) return 'Payment amount cannot exceed the balance due.';
    if (amountNow < 0) return 'Payment amount cannot be negative.';
    return '';
  };

  const savePayment = async () => {
    if (paymentSubmitting) return;
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!confirmedBatch) {
      setError('Confirmation data missing.');
      return;
    }

    if (choice === 'later') {
      const currentSummary = summary ?? (await refreshSummary('refresh'));
      if (currentSummary) {
        setLastSummary(toLastPaymentSummary(currentSummary));
        setStep('result');
      }
      return;
    }

    setPaymentSubmitting(true);
    setError('');
    requestIdRef.current = requestIdRef.current ?? createPaymentClientRequestId();

    try {
      if (serviceOrderId) {
        await recordServiceOrderPayment({
          orderId: serviceOrderId,
          exactOrderNumber,
          amount: Number(amount),
          paymentMethod: method,
          transactionReference: reference.trim() || null,
          notes: notes.trim() || null,
          clientRequestId: requestIdRef.current,
        });
      } else {
        await recordOrderBatchPayment({
          orderBatchId: confirmedBatch.orderBatchId,
          amount: Number(amount),
          paymentMethod: method,
          transactionReference: reference.trim() || null,
          notes: notes.trim() || null,
          clientRequestId: requestIdRef.current,
        });
      }
      const refreshed = await refreshSummary('refresh');
      if (refreshed) {
        setLastSummary(toLastPaymentSummary(refreshed, Number(amount), method, reference.trim() || null));
        setStep('result');
        setReference('');
        setNotes('');
        setAmount(refreshed.balanceAmount > 0 ? refreshed.balanceAmount.toFixed(2) : '');
        setNotice('Payment recorded successfully');
      }
      requestIdRef.current = null;
    } catch (err) {
      logPaymentError('record payment', err);
      setError(getPaymentErrorMessage(err));
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const submitVoid = async () => {
    if (!voidTarget || voidSubmittingPaymentId) return;
    const reason = voidReason.trim();
    if (!reason) {
      setVoidError('Void reason is required.');
      return;
    }

    setVoidSubmittingPaymentId(voidTarget.id);
    setVoidError('');
    try {
      if (isServiceScopedPayment) {
        await voidServiceOrderPayment({ paymentId: voidTarget.id, voidReason: reason });
      } else {
        await voidOrderBatchPayment({ paymentId: voidTarget.id, voidReason: reason });
      }
      const refreshed = await refreshSummary('refresh');
      if (refreshed) setLastSummary(toLastPaymentSummary(refreshed));
      setVoidTarget(null);
      setVoidReason('');
      setNotice('Payment voided successfully');
    } catch (err) {
      logPaymentError('void payment', err);
      setVoidError(getPaymentErrorMessage(err));
    } finally {
      setVoidSubmittingPaymentId(null);
    }
  };

  const openReceipt = () => setStep('receipt');

  const printReceipt = () => {
    if (!receipt) {
      setError('Receipt data unavailable.');
      return;
    }
    const printable = document.getElementById('mic-payment-receipt-printable');
    if (!printable) {
      setError('Receipt data unavailable.');
      return;
    }
    const win = window.open('', '_blank', 'width=460,height=720');
    if (!win) {
      setError('Unable to open print window.');
      return;
    }
    win.document.write(`<html><head><title>${receipt.orderReference}</title></head><body>${printable.outerHTML}</body></html>`);
    win.document.close();
    win.focus();
    win.print();
  };

  const finish = () => {
    setFinishing(true);
    window.setTimeout(() => {
      closeWorkflow();
      setFinishing(false);
    }, 180);
  };

  const closeWorkflow = () => {
    setStep('payment');
    setChoice('later');
    setMethod(methodDefault);
    setAmount('');
    setReference('');
    setNotes('');
    setSummary(null);
    setLastSummary(null);
    setError('');
    setNotice('');
    setVoidTarget(null);
    setVoidReason('');
    setVoidError('');
    choiceTouchedRef.current = false;
    requestIdRef.current = null;
    onFinish();
  };

  if (!confirmedBatch) {
    return (
      <Dialog open={open} fullWidth maxWidth="sm" aria-labelledby="payment-dialog-title">
        <DialogTitle id="payment-dialog-title">Payment</DialogTitle>
        <DialogContent>
          <Alert severity="error">Confirmation data missing. Payment cannot be opened.</Alert>
        </DialogContent>
        <DialogActions>
          <Button type="button" onClick={closeWorkflow}>Close</Button>
        </DialogActions>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog
        open={open}
        fullWidth
        maxWidth="lg"
        fullScreen={isPhoneViewport}
        aria-labelledby="payment-dialog-title"
        aria-describedby="payment-dialog-description"
        onClose={mutating ? undefined : closeWorkflow}
      >
        <DialogTitle id="payment-dialog-title" sx={{ pb: 1, bgcolor: isPhoneViewport ? '#087a98' : undefined, color: isPhoneViewport ? '#fff' : undefined }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 1 }}>
            <Box>
              <Typography sx={{ fontWeight: 900, fontSize: 22 }}>Payment</Typography>
              <Typography id="payment-dialog-description" variant="body2" color={isPhoneViewport ? 'inherit' : 'text.secondary'} sx={{ opacity: isPhoneViewport ? 0.92 : 1 }}>
                {customerName} · {customerMobile} · {orderReference} · {branchName}
              </Typography>
            </Box>
            <Chip label={summary?.batchStatus ?? confirmedBatch.batch_status} color="success" sx={{ alignSelf: 'center', fontWeight: 800 }} />
          </Box>
        </DialogTitle>
        <DialogContent dividers sx={{ bgcolor: '#f7f8fb', p: { xs: 0.75, sm: 1.25 }, overflowY: 'auto' }}>
          <Box sx={{ display: 'grid', gap: 1.25 }}>
            <PaymentStepIndicator currentStep={step} />
            {summaryLoading ? (
              <Alert severity="info">Loading payment summary…</Alert>
            ) : (
              <PaymentSummaryCards totalPieces={toNumber(confirmedBatch.total_pieces)} grandTotal={grandTotal} totalPaid={totalPaid} balanceDue={balanceDue} />
            )}
            {summaryRefreshing && <Alert severity="info">Refreshing payment summary…</Alert>}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) 300px' }, gap: 1.25 }}>
              <Box>
                {step === 'payment' && (
                  <PaymentCollectionStep
                    choice={choice}
                    method={method}
                    amount={amount}
                    reference={reference}
                    notes={notes}
                    balanceDue={balanceDue}
                    grandTotal={grandTotal}
                    newTotalPaid={newTotalPaid}
                    remainingBalance={remainingBalance}
                    error={error}
                    saving={paymentSubmitting}
                    onChoiceChange={(nextChoice) => resetPaymentEntry(nextChoice, balanceDue)}
                    onMethodChange={setMethod}
                    onAmountChange={setAmount}
                    onReferenceChange={setReference}
                    onNotesChange={setNotes}
                    onSave={() => void savePayment()}
                  />
                )}
                {step === 'result' && lastSummary && (
                  <PaymentResultStep
                    summary={lastSummary}
                    onAddAnotherPayment={() => {
                      resetPaymentEntry('partial', lastSummary.balanceAmount);
                      setStep('payment');
                    }}
                    onReceipt={openReceipt}
                  />
                )}
                {step === 'receipt' && (
                  <PaymentReceiptStep
                    receipt={receipt}
                    alternateMobile={customerAlternateMobile ?? (receiptAlternate?.batchId === receiptBatchId ? receiptAlternate?.mobile : null)}
                    sharing={sharingReceipt}
                    onPrint={printReceipt}
                    onWhatsApp={(mobile) => void openWhatsApp(mobile)}
                    onFinish={finish}
                  />
                )}
                {step === 'complete' && <PaymentCompletionStep finishing={finishing} onFinish={finish} />}
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 900, mb: 0.75 }}>Payment history</Typography>
                <PaymentHistoryList
                  entries={history}
                  canVoid={canVoidPayments}
                  voidSubmittingPaymentId={voidSubmittingPaymentId}
                  onVoid={(entry) => {
                    setVoidTarget(entry);
                    setVoidReason('');
                    setVoidError('');
                  }}
                />
                <Divider sx={{ my: 1 }} />
                <Typography variant="body2">Grand total: <strong>{formatCurrency(grandTotal)}</strong></Typography>
                <Typography variant="body2">Total paid: <strong>{formatCurrency(totalPaid)}</strong></Typography>
                <Typography variant="body2">Balance: <strong>{formatCurrency(balanceDue)}</strong></Typography>
                <Typography variant="body2">Status: <strong>{summary?.paymentStatus ?? paymentStatusFor(grandTotal, totalPaid)}</strong></Typography>
              </Box>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 1.25 }}>
          <Button type="button" onClick={closeWorkflow} disabled={mutating || finishing}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(voidTarget)} fullWidth maxWidth="sm" onClose={voidSubmittingPaymentId ? undefined : () => setVoidTarget(null)}>
        <DialogTitle>Void payment</DialogTitle>
        <DialogContent dividers>
          {voidTarget && (
            <Box sx={{ display: 'grid', gap: 1 }}>
              <Alert severity="warning">
                The original payment will remain in history, stop counting toward paid total, and any corrected payment must be recorded separately.
              </Alert>
              <Typography>
                Void {formatCurrency(voidTarget.amountPaidNow)} paid by {voidTarget.method ?? 'unknown method'}?
              </Typography>
              <TextField
                label="Void reason"
                required
                value={voidReason}
                onChange={(event) => setVoidReason(event.target.value)}
                multiline
                minRows={3}
                error={Boolean(voidError)}
                helperText={voidError || 'Required for audit history'}
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setVoidTarget(null)} disabled={Boolean(voidSubmittingPaymentId)}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={() => void submitVoid()} disabled={Boolean(voidSubmittingPaymentId)}>
            {voidSubmittingPaymentId ? 'Voiding…' : 'Void Payment'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={Boolean(notice)} autoHideDuration={3000} onClose={() => setNotice('')} message={notice} />
    </>
  );
}
