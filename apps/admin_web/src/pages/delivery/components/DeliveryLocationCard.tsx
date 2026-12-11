import { Alert, Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import NavigationRoundedIcon from '@mui/icons-material/NavigationRounded';
import type { DeliveryLocation } from '../types/deliveryUiTypes';

type Props = {
  title: string;
  location?: DeliveryLocation;
  mobile?: string;
  navigateDisabledMessage?: string;
  onCall?: () => void;
  onNavigate?: () => void;
};

export function DeliveryLocationCard({
  title,
  location,
  mobile,
  navigateDisabledMessage,
  onCall,
  onNavigate,
}: Props) {
  const canNavigate = Boolean(location?.latitude && location?.longitude || location?.mapUrl || location?.address);

  return (
    <Card sx={{ mb: 1.25 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={1}>
          <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.secondary' }}>{title}</Typography>
          {location ? (
            <Box>
              <Typography sx={{ fontSize: 16, fontWeight: 800, lineHeight: 1.2 }}>{location.label}</Typography>
              <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 0.5 }}>{location.address}</Typography>
              <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{location.area}</Typography>
            </Box>
          ) : (
            <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Location will be captured at delivery.</Typography>
          )}

          {navigateDisabledMessage && !canNavigate && (
            <Alert severity="info" sx={{ py: 0.25 }}>
              {navigateDisabledMessage}
            </Alert>
          )}

          <Stack direction="row" spacing={1}>
            <Button
              fullWidth
              variant="outlined"
              startIcon={<CallRoundedIcon />}
              onClick={onCall}
              disabled={!mobile}
              sx={{ minHeight: 44 }}
            >
              Call
            </Button>
            <Button
              fullWidth
              variant="contained"
              startIcon={<NavigationRoundedIcon />}
              onClick={onNavigate}
              disabled={!canNavigate}
              sx={{ minHeight: 44 }}
            >
              Navigate
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}
