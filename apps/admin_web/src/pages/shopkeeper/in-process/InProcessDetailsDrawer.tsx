import { describeReview, reviewTime } from '../payment/paymentReview';
import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Divider,
  Drawer,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  Alert,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import type { InProcessBatch } from './inProcessTypes';
import { formatCurrency, formatDate, formatLabel, formatServiceStage, formatTime, formatTimeFromTimeValue } from './formatters';
import { OrderEditHistorySection } from '../order-history/OrderEditHistorySection';
import { getOrderDetailsPaymentReview } from '../payment/paymentApi';
import type { PaymentEntry } from '../payment/paymentTypes';
import { formatPaymentMethod } from '../payment/paymentUtils';

type Props = {
  batch: InProcessBatch | null;
  open: boolean;
  onClose: () => void;
  paymentSummaryOrderId?: string | null;
};

export default function InProcessDetailsDrawer({ batch, open, onClose, paymentSummaryOrderId = null }: Props) {
  const [payments, setPayments] = useState<PaymentEntry[]>([]);
  const [paymentSummary, setPaymentSummary] = useState<Awaited<ReturnType<typeof getOrderDetailsPaymentReview>> | null>(null);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsError, setPaymentsError] = useState('');

  useEffect(() => {
    if (!open || !batch?.orderBatchId) {
      setPayments([]);
      setPaymentSummary(null);
      setPaymentsError('');
      setPaymentsLoading(false);
      return;
    }

    let mounted = true;
    setPaymentsLoading(true);
    setPaymentsError('');
    void getOrderDetailsPaymentReview(paymentSummaryOrderId ?? batch.orderBatchId, !!paymentSummaryOrderId)
      .then((summary) => {
        if (!mounted) return;
        setPaymentSummary(summary);
        setPayments(summary.payments);
      })
      .catch((error) => {
        if (!mounted) return;
        setPayments([]);
        setPaymentSummary(null);
        setPaymentsError(error instanceof Error ? error.message : 'Unable to load payment method.');
      })
      .finally(() => {
        if (mounted) setPaymentsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [open, batch?.orderBatchId, paymentSummaryOrderId]);

  const displayedGrandTotal = paymentSummaryOrderId && paymentSummary ? paymentSummary.grandTotal : batch?.grandTotal ?? 0;
  const displayedTotalPaid = paymentSummaryOrderId && paymentSummary ? paymentSummary.totalPaid : batch?.totalPaid ?? 0;
  const displayedBalanceAmount = paymentSummaryOrderId && paymentSummary ? paymentSummary.balanceAmount : batch?.balanceAmount ?? 0;
  const displayedPaymentStatus = paymentSummaryOrderId && paymentSummary ? paymentSummary.paymentStatus : batch?.paymentStatus ?? '';

  const paymentMethodDisplay = useMemo(() => {
    if (paymentsLoading) return 'Loading…';
    if (paymentsError) return 'Unavailable';

    const activePayments = payments.filter((payment) => !payment.isVoided && payment.amountPaidNow > 0);
    if (activePayments.length === 0) return '—';
    if (activePayments.length === 1) return formatPaymentMethod(activePayments[0]?.method);

    return activePayments
      .map((payment) => `${formatPaymentMethod(payment.method)} ${formatCurrency(payment.amountPaidNow)}`)
      .join(' + ');
  }, [payments, paymentsError, paymentsLoading]);

  return (
    <Drawer anchor="right" open={open} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: '100%', md: 620 } } } }}>
      <Box sx={{ p: 2.5 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 900 }}>
              Order Details
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {batch?.orderIds.join(', ') || '—'}
            </Typography>
          </Box>
          <IconButton onClick={onClose}>
            <CloseRoundedIcon />
          </IconButton>
        </Stack>

        {batch && (
          <Stack spacing={2}>
            {batch.detailsLoadError && (
              <Alert severity="warning">
                {batch.detailsLoadError}
              </Alert>
            )}

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                Customer
              </Typography>
              <Typography>{batch.customerName}</Typography>
              <Typography color="text.secondary">{batch.customerMobile}</Typography>
              <Typography color="text.secondary">{batch.customerAddress || '—'}</Typography>
            </Box>

            <Divider />

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 1.25,
              }}
            >
              <Info label="Branch" value={batch.branchName} />
              <Info
                label="Created By"
                value={
                  batch.createdByEmployeeName
                    ? `${batch.createdByEmployeeName}\n${batch.createdByEmployeeCode ?? '—'} · ${batch.createdByEmployeeRole ?? '—'}`
                    : '—'
                }
              />
              <Info label="Bag Count" value={String(batch.bagCount)} />
              <Info label="Placed" value={`${formatDate(batch.placedAt)} ${formatTime(batch.placedAt)}`} />
              <Info
                label="Expected Delivery"
                value={`${formatDate(batch.expectedDeliveryAt)} ${formatTimeFromTimeValue(batch.expectedDeliveryTime)}`}
              />
              <Info label="Actual delivery date" value={formatDate(batch.actualDeliveryDate ?? batch.deliveredAt)} />
              <Info label="Delivery Type" value={formatLabel(batch.deliveryType)} />
              <Info label="Batch Total" value={formatCurrency(displayedGrandTotal)} />
              <Info label="Paid" value={formatCurrency(displayedTotalPaid)} />
              <Info label="Pending" value={formatCurrency(displayedBalanceAmount)} />
              <Info label="Payment" value={formatLabel(displayedPaymentStatus)} />
              <Info label="Payment Method" value={paymentMethodDisplay} />
              {!paymentsLoading && payments.filter(p => !p.isVoided).map(p => (
                <Box key={p.id}>
                  <Info label={formatPaymentMethod(p.method) + ' · ' + formatCurrency(p.amountPaidNow)}
                    value={'Paid ' + formatDate(p.actualPaymentDate ?? p.paidAt)} />
                  <Typography variant="body2" sx={{fontWeight:700}}>
                    {p.verifiedAt ? '✔ Verified by ' + (p.verifierName ?? 'Operations Manager') : '◷ Not verified'}
                  </Typography>
                </Box>
              ))}
            </Box>

            {paymentsError && <Alert severity="error">{paymentsError}</Alert>}
            {!paymentsLoading && !!paymentSummary?.history.length && <Stack spacing={1}>
              <Typography variant="subtitle2" sx={{fontWeight:800}}>Payment history</Typography>
              {paymentSummary.history.map(event => <Box key={event.id}>
                <Typography variant="body2" sx={{fontWeight:700}}>{event.actor} · {reviewTime(event.recorded_at)}</Typography>
                <Typography variant="body2">{event.order_number} · {describeReview(event)}</Typography>
              </Box>)}
            </Stack>}

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                Notes
              </Typography>
              <Typography color="text.secondary">{batch.notes || '—'}</Typography>
            </Box>

            <Divider />

            {batch.serviceOrders.map((order) => (
              <Box key={order.orderId}>
                <Typography variant="subtitle1" sx={{ fontWeight: 900 }}>
                  {order.orderNumber} · {order.serviceName}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {formatServiceStage(order.currentStage ?? order.status, batch.overallStage, `${order.serviceCode ?? ''} ${order.serviceName ?? ''}`)} · {order.pieceCount} pcs · {formatCurrency(order.subtotal)}
                </Typography>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Garment</TableCell>
                      <TableCell align="right">Qty</TableCell>
                      <TableCell align="right">Unit</TableCell>
                      <TableCell align="right">Amount</TableCell>
                      <TableCell align="right">Stains</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(order.items ?? []).map((item) => (
                      <TableRow key={item.itemId}>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {item.garmentName}
                          </Typography>
                          {item.notes && (
                            <Typography variant="caption" color="text.secondary">
                              {item.notes}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">{item.quantity}</TableCell>
                        <TableCell align="right">{formatCurrency(item.unitPrice)}</TableCell>
                        <TableCell align="right">{formatCurrency(item.amount)}</TableCell>
                        <TableCell align="right">{item.stainCount || '—'}</TableCell>
                      </TableRow>
                    ))}
                    {!order.items?.length && (
                      <TableRow>
                        <TableCell colSpan={5} align="center">
                          No items found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </Box>
            ))}

            <Divider />

            <OrderEditHistorySection orderBatchId={batch.orderBatchId} />
          </Stack>
        )}
      </Box>
    </Drawer>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: 'pre-line' }}>
        {value || '—'}
      </Typography>
    </Box>
  );
}
