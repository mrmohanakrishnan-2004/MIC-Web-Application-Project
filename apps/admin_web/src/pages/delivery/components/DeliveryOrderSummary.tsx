import { Card, CardContent, Divider, Stack, Typography } from '@mui/material';
import type { DeliveryTask } from '../types/deliveryUiTypes';
import { DeliveryTaskTypeChip } from './DeliveryTaskTypeChip';
import { DeliveryStatusChip } from './DeliveryStatusChip';

type Props = {
  task: DeliveryTask;
};

export function DeliveryOrderSummary({ task }: Props) {
  return (
    <Card sx={{ mb: 1.25 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.secondary' }}>Order Summary</Typography>
            <DeliveryStatusChip status={task.status} />
          </Stack>
          <DeliveryTaskTypeChip taskType={task.taskType} />
          <Typography sx={{ fontSize: 18, fontWeight: 900, lineHeight: 1.1 }}>{task.displayOrderId}</Typography>
          <Divider />
          <Stack spacing={0.5}>
            <Line label="Dress Count" value={String(task.dressCount)} />
            <Line label="Area" value={task.area} />
            <Line label="Current Stage" value={task.currentStage} />
            <Line label="Assigned To" value={task.assignedEmployeeName} />
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
      <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{label}</Typography>
      <Typography sx={{ fontSize: 14, fontWeight: 700, textAlign: 'right' }}>{value}</Typography>
    </Stack>
  );
}
