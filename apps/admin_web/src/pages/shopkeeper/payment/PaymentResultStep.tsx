import { Alert, Box, Button, Chip, Paper, Typography } from '@mui/material';
import type { PaymentSummary } from './paymentTypes';
import { formatCurrency, formatPaymentMethod, formatPaymentStatus } from './paymentUtils';

export function PaymentResultStep({
  summary,
  onAddAnotherPayment,
  onReceipt,
}: {
  summary: PaymentSummary;
  onAddAnotherPayment: () => void;
  onReceipt: () => void;
}) {
  const unpaid = summary.amountPaidNow === 0;
  return (
    <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.25 }}>
      <Alert severity={summary.paymentStatus === 'paid' ? 'success' : 'info'} aria-live="polite">
        {unpaid ? 'No payment collected' : 'Payment recorded successfully'}
      </Alert>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(5, minmax(0, 1fr))' }, gap: 1, mt: 1.25 }}>
        <Typography variant="body2">Paid now<br /><strong>{formatCurrency(summary.amountPaidNow)}</strong></Typography>
        <Typography variant="body2">Total paid<br /><strong>{formatCurrency(summary.totalPaid)}</strong></Typography>
        <Typography variant="body2">Remaining<br /><strong>{formatCurrency(summary.balanceAmount)}</strong></Typography>
        <Typography variant="body2">Method<br /><strong>{formatPaymentMethod(summary.method)}</strong></Typography>
        <Box>
          <Typography variant="body2">Status</Typography>
          <Chip size="small" label={formatPaymentStatus(summary.paymentStatus)} color={summary.paymentStatus === 'paid' ? 'success' : 'warning'} />
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'auto auto' }, gap: 1, mt: 1.5 }}>
        {summary.balanceAmount > 0 && (
          <Button variant="outlined" onClick={onAddAnotherPayment}>
            Add Another Payment
          </Button>
        )}
        <Button variant="contained" onClick={onReceipt}>
          Continue to Receipt
        </Button>
      </Box>
    </Paper>
  );
}
