
import { Alert, Box, Button, FormControl, FormControlLabel, FormLabel, MenuItem, Paper, Radio, RadioGroup, TextField, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import type { PaymentChoice, PaymentMethod } from './paymentTypes';
import { formatCurrency, formatPaymentMethod } from './paymentUtils';

const methods: PaymentMethod[] = ['cash', 'upi', 'card', 'bank_transfer', 'other'];

export function PaymentCollectionStep({
  choice,
  method,
  amount,
  reference,
  notes,
  balanceDue,
  grandTotal,
  newTotalPaid,
  remainingBalance,
  error,
  saving,
  onChoiceChange,
  onMethodChange,
  onAmountChange,
  onReferenceChange,
  onNotesChange,
  onSave,
}: {
  choice: PaymentChoice;
  method: PaymentMethod;
  amount: string;
  reference: string;
  notes: string;
  balanceDue: number;
  grandTotal: number;
  newTotalPaid: number;
  remainingBalance: number;
  error: string;
  saving: boolean;
  onChoiceChange: (choice: PaymentChoice) => void;
  onMethodChange: (method: PaymentMethod) => void;
  onAmountChange: (amount: string) => void;
  onReferenceChange: (reference: string) => void;
  onNotesChange: (notes: string) => void;
  onSave: () => void;
}) {
  const collecting = choice !== 'later';
  const showReference = collecting && method !== 'cash' && method !== 'other';
  const showNotes = method === 'other' || choice === 'later';
  const amountNumber = Number(amount || 0);
  const invalidCollectionAmount =
    collecting &&
    (!Number.isFinite(amountNumber) || amountNumber <= 0 || amountNumber > balanceDue || balanceDue <= 0);
  const saveDisabled = saving || invalidCollectionAmount;
  const optionLabel = (value: PaymentChoice, text: string) => (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.4, fontWeight: choice === value ? 800 : 400, flexWrap: 'wrap' }}>
      {choice === value ? <CheckCircleRoundedIcon color="primary" sx={{ fontSize: 17 }} /> : null}
      <span>{text}</span>
      {choice === value ? <Typography component="span" variant="caption" color="primary.main" sx={{ fontWeight: 800 }}>(Selected)</Typography> : null}
      {choice === value && value !== 'later' ? <Typography component="span" variant="caption" color="text.secondary" sx={{ width: '100%', pl: 2.5 }}>{value === 'full' ? `Full ${formatCurrency(balanceDue)} selected` : `Partial ${formatCurrency(amountNumber)} selected`}</Typography> : null}
    </Box>
  );
  const collectionValidationMessage = (() => {
    if (!collecting) return '';
    if (balanceDue <= 0) return 'This order has already been fully paid.';
    if (!Number.isFinite(amountNumber)) return 'Enter a valid payment amount.';
    if (amountNumber <= 0) return 'Payment amount must be greater than zero.';
    if (amountNumber > balanceDue) return 'Payment amount cannot exceed the remaining balance.';
    return '';
  })();

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.1fr 0.9fr' }, gap: 1.25 }}>
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 1.25 }}>
        <FormControl component="fieldset" fullWidth>
          <FormLabel component="legend">Payment option</FormLabel>
          <RadioGroup row sx={{ flexWrap: 'wrap' }} value={choice} onChange={(e) => onChoiceChange(e.target.value as PaymentChoice)}>
            <FormControlLabel value="later" control={<Radio size="small" />} label={optionLabel('later', 'Unpaid')} sx={{ px: 0.6, borderRadius: 1, bgcolor: choice === 'later' ? 'action.selected' : 'transparent' }} />
            <FormControlLabel value="partial" control={<Radio size="small" />} label={optionLabel('partial', 'Partially Paid')} sx={{ px: 0.6, borderRadius: 1, bgcolor: choice === 'partial' ? 'action.selected' : 'transparent' }} />
            <FormControlLabel value="full" control={<Radio size="small" />} label={optionLabel('full', 'Paid')} sx={{ px: 0.6, borderRadius: 1, bgcolor: choice === 'full' ? 'action.selected' : 'transparent' }} />
          </RadioGroup>
        </FormControl>

        {collecting ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1, mt: 1 }}>
            <TextField
              select
              size="small"
              label="Payment method"
              value={method}
              onChange={(e) => onMethodChange(e.target.value as PaymentMethod)}
            >
              {methods.map((item) => (
                <MenuItem key={item} value={item}>
                  {item === 'upi' ? 'Manual UPI' : formatPaymentMethod(item)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              label="Amount paying now"
              type="number"
              value={amount}
              onChange={(e) => onAmountChange(e.target.value)}
              slotProps={{ htmlInput: { min: 0, max: balanceDue, step: '0.01' } }}
            />
            <Button type="button" variant="outlined" onClick={() => onAmountChange(balanceDue.toFixed(2))} disabled={balanceDue <= 0} sx={{ minHeight: 40 }}>
              Full Pay
            </Button>
            {showReference && (
              <TextField
                size="small"
                label="Transaction reference"
                value={reference}
                onChange={(e) => onReferenceChange(e.target.value)}
                helperText={method === 'upi' ? 'Manual entry only — not automatically verified' : 'Optional for this UI phase'}
              />
            )}
            {showNotes && (
              <TextField
                size="small"
                label={method === 'other' ? 'Other payment notes' : 'Pay later notes'}
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                multiline
                minRows={2}
              />
            )}
          </Box>
        ) : (
          <Alert severity="info" sx={{ mt: 1 }}>
            No payment transaction will be created. Full balance remains unpaid.
          </Alert>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 1.25 }}>
        <Typography sx={{ fontWeight: 900, mb: 1 }}>Live totals</Typography>
        <Box sx={{ display: 'grid', gap: 0.65 }}>
          <Typography variant="body2">Confirmed grand total: <strong>{formatCurrency(grandTotal)}</strong></Typography>
          <Typography variant="body2">Current balance: <strong>{formatCurrency(balanceDue)}</strong></Typography>
          <Typography variant="body2">Amount paying now: <strong>{formatCurrency(amountNumber)}</strong></Typography>
          <Typography variant="body2">New total paid: <strong>{formatCurrency(newTotalPaid)}</strong></Typography>
          <Typography variant="body2">Remaining balance: <strong>{formatCurrency(remainingBalance)}</strong></Typography>
        </Box>
        {error && (
          <Alert severity="error" sx={{ mt: 1 }} aria-live="polite">
            {error}
          </Alert>
        )}
        {!error && collectionValidationMessage && (
          <Alert severity="warning" sx={{ mt: 1 }} aria-live="polite">
            {collectionValidationMessage}
          </Alert>
        )}
        <Button type="button" fullWidth variant="contained" sx={{ mt: 1.25, height: 44 }} disabled={saveDisabled} onClick={onSave}>
          {saving ? 'Saving Payment…' : choice === 'later' ? 'Continue Without Payment' : `Confirm ${formatCurrency(amountNumber)} Payment`}
        </Button>
      </Paper>
    </Box>
  );
}
