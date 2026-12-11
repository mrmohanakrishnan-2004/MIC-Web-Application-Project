import { Button, Stack, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import DirectionsRoundedIcon from '@mui/icons-material/DirectionsRounded';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { deliveryTaskByOrderId } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

export default function DeliveryPickupConfirmedPage() {
  const { orderId = '' } = useParams();
  const task = deliveryTaskByOrderId(orderId);
  const navigate = useNavigate();
  const { employee } = useAuth();
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  return (
    <DeliveryMobileShell employeeName={employee?.employee_name ?? 'Delivery Partner'} branchName={employee?.branch_name ?? 'T-Nagar'} activeTab="tasks" onTabChange={onTabChange} showBottomNavigation={false}>
      <Stack spacing={1.25} sx={{ textAlign: 'center' }}>
        <CheckCircleRoundedIcon sx={{ fontSize: 78, color: 'success.main', mx: 'auto' }} />
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>Pickup Confirmed</Typography>
        <Typography sx={{ fontSize: 18, fontWeight: 900 }}>{task?.displayOrderId ?? orderId}</Typography>
        <Typography sx={{ fontSize: 16, fontWeight: 800 }}>{task?.dressCount ?? 0} Dresses</Typography>
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Order is now with you.</Typography>
        <Typography sx={{ fontSize: 14, color: 'text.secondary', fontWeight: 700 }}>Status: In Transit</Typography>
        <Button variant="outlined" startIcon={<DirectionsRoundedIcon />} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))} sx={{ minHeight: 48 }}>
          Navigate
        </Button>
        <Button variant="outlined" onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))} sx={{ minHeight: 48 }}>
          Back to Tasks
        </Button>
        <Button variant="contained" onClick={() => navigate(deliveryRoute(routeBase, `/in-transit/${orderId}`))} sx={{ minHeight: 48 }}>
          Continue Task
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}
