import { useMemo } from 'react';
import { Alert, Box, Button, Divider, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import QrCodeScannerOutlinedIcon from '@mui/icons-material/QrCodeScannerOutlined';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryOrderSummary } from './components/DeliveryOrderSummary';
import { DeliveryCustomerCard } from './components/DeliveryCustomerCard';
import { DeliveryLocationCard } from './components/DeliveryLocationCard';
import { deliveryTaskById } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

export default function DeliveryTaskDetailsPage() {
  const { taskId } = useParams();
  const task = useMemo(() => deliveryTaskById(taskId), [taskId]);
  const navigate = useNavigate();
  const { employee } = useAuth();
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  if (!task) {
    return (
      <DeliveryMobileShell
        employeeName={employee?.employee_name ?? 'Delivery Partner'}
        branchName={employee?.branch_name ?? 'T-Nagar'}
        activeTab="tasks"
        onTabChange={onTabChange}
        showBottomNavigation={false}
      >
        <Alert severity="info">Task not found.</Alert>
      </DeliveryMobileShell>
    );
  }

  const openMaps = (url?: string, address?: string, area?: string) => {
    const fallback = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address ?? ''}, ${area ?? ''}`)}`;
    window.open(url ?? fallback, '_blank', 'noopener,noreferrer');
  };

  return (
    <DeliveryMobileShell
      employeeName={employee?.employee_name ?? 'Delivery Partner'}
      branchName={employee?.branch_name ?? 'T-Nagar'}
      activeTab="tasks"
      onTabChange={onTabChange}
      showBottomNavigation={false}
    >
      <Stack spacing={1.25}>
        <Button startIcon={<ArrowBackRoundedIcon />} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))} sx={{ alignSelf: 'flex-start' }}>
          Back
        </Button>

        <Box>
          <Typography sx={{ fontSize: 23, fontWeight: 900, lineHeight: 1.15 }}>Task Details</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 0.25 }}>{task.displayOrderId}</Typography>
        </Box>

        <DeliveryOrderSummary task={task} />

        <DeliveryCustomerCard
          name={task.customerName ?? task.branchName}
          mobile={task.customerMobile}
          area={task.area}
        />

        {task.pickupLocation && (
          <DeliveryLocationCard
            title={task.taskType === 'branch_transfer' ? 'PICKUP FROM' : 'PICKUP LOCATION'}
            location={task.pickupLocation}
            mobile={task.customerMobile}
            onCall={() => task.customerMobile && window.open(`tel:${task.customerMobile}`)}
            onNavigate={() => openMaps(task.pickupLocation?.mapUrl, task.pickupLocation?.address, task.pickupLocation?.area)}
            navigateDisabledMessage="Navigation is not available for this location yet."
          />
        )}

        {task.deliveryLocation && (
          <DeliveryLocationCard
            title={task.taskType === 'branch_transfer' ? 'DELIVER TO' : 'DELIVERY LOCATION'}
            location={task.deliveryLocation}
            onNavigate={() => openMaps(task.deliveryLocation?.mapUrl, task.deliveryLocation?.address, task.deliveryLocation?.area)}
            navigateDisabledMessage="Navigation is not available for this location yet."
          />
        )}

        <Divider />

        <Button
          variant="contained"
          startIcon={<QrCodeScannerOutlinedIcon />}
          onClick={() => navigate(deliveryRoute(routeBase, `/scan?taskId=${task.id}`))}
          sx={{ minHeight: 48 }}
        >
          {task.taskType === 'branch_transfer' ? 'Scan Order QR' : 'Scan Order QR'}
        </Button>

        <Button
          variant="outlined"
          color="error"
          startIcon={<ReportProblemOutlinedIcon />}
          onClick={() => navigate(deliveryRoute(routeBase, `/problem/${task.orderId}`), { state: { taskId: task.id } })}
          sx={{ minHeight: 48 }}
        >
          Report a Problem
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}
