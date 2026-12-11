import { Box, Chip } from '@mui/material';
import type { PaymentWorkflowStep } from './paymentTypes';

const steps: Array<{ key: PaymentWorkflowStep; label: string }> = [
  { key: 'confirmed', label: '1. Confirmed' },
  { key: 'payment', label: '2. Payment' },
  { key: 'result', label: '3. Result' },
  { key: 'receipt', label: '4. Receipt' },
  { key: 'complete', label: '5. Complete' },
];

export function PaymentStepIndicator({ currentStep }: { currentStep: PaymentWorkflowStep }) {
  const currentIndex = steps.findIndex((step) => step.key === currentStep);
  return (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }} aria-label="Payment progress">
      {steps.map((step, index) => (
        <Chip
          key={step.key}
          size="small"
          label={step.label}
          color={index === currentIndex ? 'primary' : index < currentIndex ? 'success' : 'default'}
          variant={index === currentIndex ? 'filled' : 'outlined'}
          sx={{ borderRadius: 1, height: 26, fontWeight: 700 }}
        />
      ))}
    </Box>
  );
}
