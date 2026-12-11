import { Alert, Button, Stack, Typography } from '@mui/material';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import { useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { deliveryTaskByOrderId } from './data/deliveryPreviewData';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

export default function DeliveryBlockedPage() {
  const { orderId = '' } = useParams();
  const [params] = useSearchParams();
  const reason = params.get('reason') === 'not-ready' ? 'not_ready' : 'not_assigned';
  const task = useMemo(() => deliveryTaskByOrderId(orderId), [orderId]);
  const { employee } = useAuth();
  const navigate = useNavigate();
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  const title = reason === 'not_ready' ? 'Order Not Ready for Delivery' : 'Order Not Assigned to You';
  const message = reason === 'not_ready'
    ? 'This order has not reached the delivery stage.'
    : 'This order belongs to another employee or task.';

  return (
    <DeliveryMobileShell employeeName={employee?.employee_name ?? 'Delivery Partner'} branchName={employee?.branch_name ?? 'T-Nagar'} activeTab="tasks" onTabChange={onTabChange} showBottomNavigation={false}>
      <Stack spacing={1.25} sx={{ alignItems: 'center', textAlign: 'center' }}>
        <BlockRoundedIcon sx={{ fontSize: 76, color: 'warning.main' }} />
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>{title}</Typography>
        <Typography sx={{ fontSize: 18, fontWeight: 900 }}>{orderId}</Typography>
        {task && <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Current Stage: {task.currentStage}</Typography>}
        <Alert severity="warning">{message}</Alert>
        <Button variant="contained" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))}>
          Back to My Tasks
        </Button>
        <Button variant="outlined" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, '/scan'))}>
          Scan Another QR
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}
