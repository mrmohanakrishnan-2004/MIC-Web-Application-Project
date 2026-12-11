import { Alert, Button, Paper, Typography } from '@mui/material';

export function PaymentCompletionStep({ finishing, onFinish }: { finishing: boolean; onFinish: () => void }) {
  return (
    <Paper variant="outlined" sx={{ p: { xs: 1.25, sm: 2 }, borderRadius: 1.25, textAlign: 'center' }}>
      <Alert severity="success" sx={{ mb: 1.5 }}>
        Order payment workflow complete.
      </Alert>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Finish to clear this counter screen for the next customer.
      </Typography>
      <Button variant="contained" color="success" onClick={onFinish} disabled={finishing}>
        {finishing ? 'Finishing…' : 'Finish Order'}
      </Button>
    </Paper>
  );
}
