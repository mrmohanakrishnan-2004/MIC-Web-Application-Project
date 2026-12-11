import { Button, Card, CardContent, Stack, Typography } from '@mui/material';
import InboxRoundedIcon from '@mui/icons-material/InboxRounded';

type Props = {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function DeliveryEmptyState({
  title = 'No Tasks Assigned',
  description = 'You have no pending delivery tasks.',
  actionLabel = 'Refresh',
  onAction,
}: Props) {
  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent sx={{ p: 2, textAlign: 'center' }}>
        <Stack spacing={1.25} sx={{ alignItems: 'center' }}>
          <InboxRoundedIcon sx={{ fontSize: 42, color: 'primary.main' }} />
          <Typography sx={{ fontSize: 18, fontWeight: 900 }}>{title}</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{description}</Typography>
          <Button variant="contained" onClick={onAction} sx={{ minHeight: 44, minWidth: 140 }}>
            {actionLabel}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
