import { Box, Button, Chip, Paper, Typography } from '@mui/material';
import type { PaymentEntry } from './paymentTypes';
import { formatCurrency, formatPaymentMethod, formatPaymentStatus } from './paymentUtils';

export function PaymentHistoryList({
  entries,
  canVoid,
  voidSubmittingPaymentId,
  onVoid,
}: {
  entries: PaymentEntry[];
  canVoid: boolean;
  voidSubmittingPaymentId?: string | null;
  onVoid?: (entry: PaymentEntry) => void;
}) {
  if (entries.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        No payment collected yet.
      </Typography>
    );
  }

  return (
    <Box sx={{ display: 'grid', gap: 0.75 }}>
      {entries.map((entry) => (
        <Paper
          key={entry.id}
          variant="outlined"
          sx={{
            p: 0.85,
            borderRadius: 1,
            bgcolor: entry.isVoided ? '#fff7f7' : 'background.paper',
            borderColor: entry.isVoided ? 'error.light' : 'divider',
          }}
        >
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 1 }}>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: 13 }}>
                {formatPaymentMethod(entry.method)} · {formatCurrency(entry.amountPaidNow)}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {entry.transactionReference ? `Ref: ${entry.transactionReference} · ` : ''}
                {entry.paidAt ? new Date(entry.paidAt).toLocaleString() : 'Not collected'}
                {entry.receivedByEmployeeName ? ` · ${entry.receivedByEmployeeName}` : ''}
              </Typography>
              {entry.isVoided && (
                <Typography variant="caption" color="error.main" sx={{ display: 'block' }}>
                  Voided {entry.voidedAt ? new Date(entry.voidedAt).toLocaleString() : ''}
                  {entry.voidedByEmployeeName ? ` by ${entry.voidedByEmployeeName}` : ''}
                  {entry.voidReason ? ` · ${entry.voidReason}` : ''}
                </Typography>
              )}
            </Box>
            <Box sx={{ display: 'grid', justifyItems: 'end', gap: 0.5 }}>
              <Chip
                size="small"
                label={entry.isVoided ? 'Voided' : formatPaymentStatus(entry.paymentStatus)}
                color={entry.isVoided ? 'error' : entry.paymentStatus === 'paid' ? 'success' : 'warning'}
              />
              {canVoid && !entry.isVoided && onVoid && (
                <Button
                  size="small"
                  color="error"
                  variant="text"
                  disabled={voidSubmittingPaymentId === entry.id}
                  onClick={() => onVoid(entry)}
                >
                  {voidSubmittingPaymentId === entry.id ? 'Voiding…' : 'Void'}
                </Button>
              )}
            </Box>
          </Box>
        </Paper>
      ))}
    </Box>
  );
}
