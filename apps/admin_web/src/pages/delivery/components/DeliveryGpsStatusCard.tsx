import { Alert, Button, Card, CardContent, Stack, Typography } from '@mui/material';

type Props = {
  state: 'idle' | 'loading' | 'success' | 'error';
  summary?: string;
  onRetry?: () => void;
  onReportProblem?: () => void;
};

export function DeliveryGpsStatusCard({ state, summary, onRetry, onReportProblem }: Props) {
  return (
    <Card sx={{ mb: 1.25 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={1}>
          <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.secondary' }}>Location</Typography>
          {state === 'loading' && <Alert severity="info">Getting Current Location...</Alert>}
          {state === 'success' && <Alert severity="success">{summary ?? 'Location Recorded'}</Alert>}
          {state === 'error' && <Alert severity="warning">Location Not Available. Turn on Location and try again.</Alert>}
          {state === 'idle' && <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Location will be captured at delivery.</Typography>}
          {state === 'error' && (
            <Stack direction="row" spacing={1}>
              <Button fullWidth variant="outlined" onClick={onRetry} sx={{ minHeight: 44 }}>
                Try Again
              </Button>
              <Button fullWidth variant="outlined" color="error" onClick={onReportProblem} sx={{ minHeight: 44 }}>
                Report a Problem
              </Button>
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
