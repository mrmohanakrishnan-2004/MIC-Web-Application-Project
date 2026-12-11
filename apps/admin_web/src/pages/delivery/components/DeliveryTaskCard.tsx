import { Button, Card, CardActions, CardContent, IconButton, Stack, Typography } from '@mui/material';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import NavigationRoundedIcon from '@mui/icons-material/NavigationRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import type { DeliveryTask } from '../types/deliveryUiTypes';
import { DeliveryStatusChip } from './DeliveryStatusChip';
import { DeliveryTaskTypeChip } from './DeliveryTaskTypeChip';

type Props = {
  task: DeliveryTask;
  onStartTask: () => void;
  onViewDetails: () => void;
  onCall?: () => void;
  onNavigate?: () => void;
};

export function DeliveryTaskCard({ task, onStartTask, onViewDetails, onCall, onNavigate }: Props) {
  return (
    <Card
      variant="outlined"
      sx={{
        borderColor: 'divider',
        borderRadius: 3,
        mb: 1,
        overflow: 'hidden',
        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
      }}
    >
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={1}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
            <DeliveryTaskTypeChip taskType={task.taskType} />
            <DeliveryStatusChip status={task.status} />
          </Stack>

          <Typography sx={{ fontSize: 18, fontWeight: 900, lineHeight: 1.1 }}>{task.displayOrderId}</Typography>
          <Typography sx={{ fontSize: 16, fontWeight: 800, lineHeight: 1.15 }}>{task.customerName ?? task.branchName}</Typography>

          <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Dress Count</Typography>
            <Typography sx={{ fontSize: 14, fontWeight: 700 }}>{task.dressCount}</Typography>
          </Stack>
          <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Area</Typography>
            <Typography sx={{ fontSize: 14, fontWeight: 700, textAlign: 'right' }}>{task.area}</Typography>
          </Stack>
          <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Assigned To</Typography>
            <Typography sx={{ fontSize: 14, fontWeight: 700, textAlign: 'right' }}>{task.assignedEmployeeName}</Typography>
          </Stack>
        </Stack>
      </CardContent>

      <CardActions sx={{ px: 1.5, pb: 1.5, pt: 0, display: 'flex', gap: 1 }}>
        <Button fullWidth variant="contained" onClick={onStartTask} sx={{ minHeight: 44 }}>
          Start Task
        </Button>
        <IconButton aria-label="Call" onClick={onCall} disabled={!task.customerMobile} sx={{ border: '1px solid', borderColor: 'divider' }}>
          <CallRoundedIcon />
        </IconButton>
        <IconButton aria-label="Navigate" onClick={onNavigate} disabled={!task.pickupLocation && !task.deliveryLocation} sx={{ border: '1px solid', borderColor: 'divider' }}>
          <NavigationRoundedIcon />
        </IconButton>
        <IconButton aria-label="View Details" onClick={onViewDetails} sx={{ border: '1px solid', borderColor: 'divider' }}>
          <VisibilityRoundedIcon />
        </IconButton>
      </CardActions>
    </Card>
  );
}
