import { Chip } from '@mui/material';
import type { DeliveryTaskStatus } from '../types/deliveryUiTypes';

const statusConfig: Record<DeliveryTaskStatus, { label: string; color: string; bg: string }> = {
  assigned: { label: 'Assigned', color: '#0F4C5C', bg: '#EAF4F6' },
  ready_for_pickup: { label: 'Ready for Pickup', color: '#B85F00', bg: '#FFF1E6' },
  in_transit: { label: 'In Transit', color: '#176B87', bg: '#EAF4FB' },
  completed: { label: 'Completed', color: '#257A3D', bg: '#E8F6EC' },
  problem_reported: { label: 'Problem Reported', color: '#BA1A1A', bg: '#FDECEC' },
  not_assigned: { label: 'Not Assigned', color: '#7A4A00', bg: '#FFF6E5' },
  not_ready: { label: 'Not Ready', color: '#7A4A00', bg: '#FFF6E5' },
};

type Props = {
  status: DeliveryTaskStatus;
};

export function DeliveryStatusChip({ status }: Props) {
  const item = statusConfig[status];
  return (
    <Chip
      label={item.label}
      size="small"
      sx={{
        bgcolor: item.bg,
        color: item.color,
        fontWeight: 800,
        '& .MuiChip-label': { px: 1 },
      }}
    />
  );
}
