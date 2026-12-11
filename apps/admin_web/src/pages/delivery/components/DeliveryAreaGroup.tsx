import { useMemo, useState, type ReactNode } from 'react';
import { Box, Button, Card, CardContent, Collapse, Stack, Typography } from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import type { DeliveryTask } from '../types/deliveryUiTypes';
import { DeliveryTaskCard } from './DeliveryTaskCard';

type Props = {
  area: string;
  tasks: DeliveryTask[];
  onStartTask: (task: DeliveryTask) => void;
  onViewDetails: (task: DeliveryTask) => void;
  onCallTask?: (task: DeliveryTask) => void;
  onNavigateTask?: (task: DeliveryTask) => void;
  footer?: ReactNode;
};

export function DeliveryAreaGroup({ area, tasks, onStartTask, onViewDetails, onCallTask, onNavigateTask, footer }: Props) {
  const [expanded, setExpanded] = useState(true);
  const counts = useMemo(
    () => ({
      pickupDelivery: tasks.filter((task) => task.taskType === 'pickup_delivery').length,
      homeDelivery: tasks.filter((task) => task.taskType === 'home_delivery').length,
      branchTransfer: tasks.filter((task) => task.taskType === 'branch_transfer').length,
    }),
    [tasks],
  );

  return (
    <Card sx={{ mb: 1.25, borderRadius: 3 }}>
      <CardContent sx={{ p: 1.25, '&:last-child': { pb: 1.25 } }}>
        <Button
          fullWidth
          onClick={() => setExpanded((previous) => !previous)}
          endIcon={expanded ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
          sx={{ justifyContent: 'space-between', color: 'text.primary', px: 0, minHeight: 44 }}
        >
          <Box sx={{ textAlign: 'left' }}>
            <Typography sx={{ fontSize: 15, fontWeight: 900, lineHeight: 1.1 }}>{area}</Typography>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>{tasks.length} Orders</Typography>
          </Box>
        </Button>

        <Collapse in={expanded}>
          <Stack spacing={0.75} sx={{ pt: 1 }}>
            <Typography sx={{ fontSize: 12.5, color: 'text.secondary' }}>
              Pickup + Delivery {counts.pickupDelivery} • Home Delivery {counts.homeDelivery} • Branch Transfer {counts.branchTransfer}
            </Typography>
            {tasks.map((task) => (
              <DeliveryTaskCard
                key={task.id}
                task={task}
                onStartTask={() => onStartTask(task)}
                onViewDetails={() => onViewDetails(task)}
                onCall={onCallTask ? () => onCallTask(task) : undefined}
                onNavigate={onNavigateTask ? () => onNavigateTask(task) : undefined}
              />
            ))}
            {footer}
          </Stack>
        </Collapse>
      </CardContent>
    </Card>
  );
}
