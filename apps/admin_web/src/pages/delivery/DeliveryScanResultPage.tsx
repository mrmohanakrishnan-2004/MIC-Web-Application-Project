import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { deliveryTaskByOrderId } from './data/deliveryPreviewData';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryCustomerCard } from './components/DeliveryCustomerCard';
import { DeliveryOrderSummary } from './components/DeliveryOrderSummary';
import { DeliveryLocationCard } from './components/DeliveryLocationCard';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';
import { DeliveryConfirmationDialog } from './components/DeliveryConfirmationDialog';

export default function DeliveryScanResultPage() {
  const { orderId = '' } = useParams();
  const task = useMemo(() => deliveryTaskByOrderId(orderId), [orderId]);
  const { employee } = useAuth();
  const navigate = useNavigate();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  const title = task?.status === 'not_ready' ? 'Order Not Ready for Delivery' : task ? 'Order Verified' : 'Order Not Assigned to You';
  const message = task?.status === 'not_ready'
    ? 'This order has not reached the delivery stage.'
    : task
      ? 'This order is ready for your assigned task.'
      : 'This order belongs to another employee or task.';

  return (
    <DeliveryMobileShell
      employeeName={employee?.employee_name ?? 'Delivery Partner'}
      branchName={employee?.branch_name ?? 'T-Nagar'}
      activeTab="scan"
      onTabChange={onTabChange}
      showBottomNavigation={false}
    >
      <Stack spacing={1.25}>
        <Box sx={{ textAlign: 'center', py: 1 }}>
          <CheckCircleRoundedIcon sx={{ fontSize: 74, color: 'success.main' }} />
          <Typography sx={{ fontSize: 23, fontWeight: 900, lineHeight: 1.15, mt: 0.5 }}>{title}</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 0.5 }}>{message}</Typography>
        </Box>

        {task ? (
          <>
            <DeliveryOrderSummary task={task} />
            <DeliveryCustomerCard name={task.customerName ?? task.branchName} mobile={task.customerMobile} area={task.area} />
            {task.pickupLocation && (
              <DeliveryLocationCard title="Pickup Location" location={task.pickupLocation} />
            )}
            {task.deliveryLocation && (
              <DeliveryLocationCard title="Delivery Location" location={task.deliveryLocation} />
            )}
            <Alert severity="info">This order is ready for your assigned task.</Alert>
          </>
        ) : (
          <Alert severity="warning">{message}</Alert>
        )}

        {task && task.taskType === 'pickup_delivery' ? (
          <>
            <Button variant="contained" sx={{ minHeight: 48 }} onClick={() => setConfirmOpen(true)}>
              Confirm Pickup
            </Button>
            <Button variant="outlined" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, `/problem/${orderId}`), { state: { taskId: task.id } })} startIcon={<ReportProblemOutlinedIcon />}>
              Report a Problem
            </Button>
          </>
        ) : task?.taskType === 'branch_transfer' ? (
          <Button variant="contained" sx={{ minHeight: 48 }} onClick={() => setConfirmOpen(true)}>
            Start Transfer
          </Button>
        ) : (
          <Button variant="contained" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))}>
            Back to My Tasks
          </Button>
        )}

        <Button variant="outlined" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))} startIcon={<CancelRoundedIcon />}>
          Cancel
        </Button>
      </Stack>

      <DeliveryConfirmationDialog
        open={confirmOpen}
        title="Confirm Pickup?"
        confirmationText={`You are collecting ${task?.dressCount ?? 0} dresses for Order ${task?.displayOrderId ?? orderId}.`}
        highlightText={`${task?.dressCount ?? 0} Dresses`}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => navigate(deliveryRoute(routeBase, `/pickup-confirmed/${orderId}`), { state: { taskId: task?.id } })}
      />
    </DeliveryMobileShell>
  );
}
