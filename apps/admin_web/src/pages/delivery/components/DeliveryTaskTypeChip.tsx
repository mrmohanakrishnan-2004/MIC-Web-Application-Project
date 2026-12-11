import { Chip } from '@mui/material';
import HomeRoundedIcon from '@mui/icons-material/HomeRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import AutorenewRoundedIcon from '@mui/icons-material/AutorenewRounded';
import type { ReactElement } from 'react';
import type { DeliveryTaskType } from '../types/deliveryUiTypes';

const config: Record<DeliveryTaskType, { label: string; color: string; bg: string; icon: ReactElement }> = {
  pickup_delivery: {
    label: 'PICKUP + DELIVERY',
    color: '#B85F00',
    bg: '#FFF1E6',
    icon: <LocalShippingRoundedIcon sx={{ fontSize: 16 }} />,
  },
  home_delivery: {
    label: 'HOME DELIVERY',
    color: '#257A3D',
    bg: '#E8F6EC',
    icon: <HomeRoundedIcon sx={{ fontSize: 16 }} />,
  },
  branch_transfer: {
    label: 'BRANCH TRANSFER',
    color: '#6A36B9',
    bg: '#F0E9FF',
    icon: <AutorenewRoundedIcon sx={{ fontSize: 16 }} />,
  },
};

type Props = {
  taskType: DeliveryTaskType;
};

export function DeliveryTaskTypeChip({ taskType }: Props) {
  const item = config[taskType];
  return (
    <Chip
      icon={item.icon}
      label={item.label}
      sx={{
        bgcolor: item.bg,
        color: item.color,
        fontWeight: 800,
        letterSpacing: 0.4,
        '& .MuiChip-icon': { color: item.color },
      }}
      size="small"
    />
  );
}
