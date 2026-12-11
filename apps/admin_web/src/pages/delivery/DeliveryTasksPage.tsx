import { useMemo, useState } from 'react';
import { Box, Button, ButtonGroup, Stack, TextField, Typography } from '@mui/material';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import { useAuth } from '../../auth/AuthProvider';
import { useNavigate } from 'react-router-dom';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryAreaGroup } from './components/DeliveryAreaGroup';
import { DeliveryEmptyState } from './components/DeliveryEmptyState';
import { DeliveryTaskCard } from './components/DeliveryTaskCard';
import { deliveryAreas, deliveryPreviewTasks } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab, DeliveryTask } from './types/deliveryUiTypes';

export default function DeliveryTasksPage() {
  const { employee } = useAuth();
  const navigate = useNavigate();
  const routeBase = useDeliveryRouteBase();
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'area' | 'all'>('area');

  const branchName = employee?.branch_name ?? 'T-Nagar';
  const employeeName = employee?.employee_name ?? 'Delivery Partner';

  const tasks = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return deliveryPreviewTasks;
    return deliveryPreviewTasks.filter((task) =>
      [task.area, task.orderId, task.displayOrderId, task.customerName ?? '']
        .join(' ')
        .toLowerCase()
        .includes(term),
    );
  }, [search]);

  const summary = useMemo(
    () => ({
      assigned: tasks.filter((task) => task.status === 'assigned' || task.status === 'ready_for_pickup').length,
      pending: tasks.filter((task) => task.status !== 'completed').length,
      completed: tasks.filter((task) => task.status === 'completed').length,
    }),
    [tasks],
  );

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  const openTask = (task: DeliveryTask) => navigate(deliveryRoute(routeBase, `/tasks/${task.id}`));
  const scanTask = (task: DeliveryTask) => navigate(deliveryRoute(routeBase, '/scan'), { state: { taskId: task.id } });

  return (
    <DeliveryMobileShell employeeName={employeeName} branchName={branchName} activeTab="tasks" onTabChange={onTabChange}>
      <Stack spacing={1.25}>
        <Box>
          <Typography sx={{ fontSize: 23, fontWeight: 900, lineHeight: 1.15 }}>Today's Tasks</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 0.5 }}>
            Assigned work for {branchName}. Choose an area or open all tasks.
          </Typography>
        </Box>

        <Button
          variant="contained"
          startIcon={<LocalShippingRoundedIcon />}
          onClick={() => navigate(deliveryRoute(routeBase, '/new-pickup'))}
          sx={{
            minHeight: 56,
            fontWeight: 900,
            bgcolor: '#0B4AA2',
            '&:hover': { bgcolor: '#083B82' },
          }}
        >
          New Pickup Order
        </Button>

        <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between' }}>
          <Metric label="Assigned" value={summary.assigned} />
          <Metric label="Pending" value={summary.pending} />
          <Metric label="Completed" value={summary.completed} />
        </Stack>

        <ButtonGroup fullWidth size="small" sx={{ '& .MuiButton-root': { minHeight: 44, fontWeight: 800 } }}>
          <Button variant={view === 'area' ? 'contained' : 'outlined'} onClick={() => setView('area')}>
            Area Wise
          </Button>
          <Button variant={view === 'all' ? 'contained' : 'outlined'} onClick={() => setView('all')}>
            All Orders
          </Button>
        </ButtonGroup>

        <TextField
          label="Search area, order or customer"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search area, order or customer"
        />

        {tasks.length === 0 ? (
          <DeliveryEmptyState onAction={() => setSearch('')} />
        ) : view === 'area' ? (
          deliveryAreas
            .filter((group) => group.tasks.some((task) => tasks.includes(task)))
            .map((group) => (
              <DeliveryAreaGroup
                key={group.area}
                area={group.area}
                tasks={group.tasks.filter((task) => tasks.includes(task))}
                onStartTask={scanTask}
                onViewDetails={openTask}
                onCallTask={(task) => {
                  if (task.customerMobile) window.open(`tel:${task.customerMobile}`);
                }}
                onNavigateTask={(task) => {
                  const location = task.pickupLocation ?? task.deliveryLocation;
                  if (!location) return;
                  const url = location.mapUrl ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.address}, ${location.area}`)}`;
                  window.open(url, '_blank', 'noopener,noreferrer');
                }}
              />
            ))
        ) : (
          tasks.map((task) => (
            <DeliveryTaskCard
              key={task.id}
              task={task}
              onStartTask={() => scanTask(task)}
              onViewDetails={() => openTask(task)}
              onCall={() => task.customerMobile && window.open(`tel:${task.customerMobile}`)}
              onNavigate={() => {
                const location = task.pickupLocation ?? task.deliveryLocation;
                if (!location) return;
                const url = location.mapUrl ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.address}, ${location.area}`)}`;
                window.open(url, '_blank', 'noopener,noreferrer');
              }}
            />
          ))
        )}
      </Stack>
    </DeliveryMobileShell>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <Box
      sx={{
        flex: 1,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        px: 1,
        py: 1,
        bgcolor: 'background.paper',
      }}
    >
      <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }}>{label}</Typography>
      <Typography sx={{ fontSize: 18, fontWeight: 900 }}>{value}</Typography>
    </Box>
  );
}
