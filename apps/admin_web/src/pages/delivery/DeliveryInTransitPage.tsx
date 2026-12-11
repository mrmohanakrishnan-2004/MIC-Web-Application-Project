import { Button, Stack, Typography } from '@mui/material';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import NavigationRoundedIcon from '@mui/icons-material/NavigationRounded';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { deliveryTaskByOrderId } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryOrderSummary } from './components/DeliveryOrderSummary';
import { DeliveryLocationCard } from './components/DeliveryLocationCard';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

export default function DeliveryInTransitPage() {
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
      <Stack spacing={1.25}>
        <DeliveryOrderSummary task={task ?? deliveryTaskByOrderId('MIC1-000145')!} />
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>In Transit</Typography>
        {task?.pickupLocation && <DeliveryLocationCard title="Pickup Location" location={task.pickupLocation} />}
        {task?.deliveryLocation && <DeliveryLocationCard title="Delivery Location" location={task.deliveryLocation} />}
        <Button variant="outlined" startIcon={<NavigationRoundedIcon />} sx={{ minHeight: 48 }} onClick={() => task?.deliveryLocation?.mapUrl && window.open(task.deliveryLocation.mapUrl, '_blank', 'noopener,noreferrer')}>
          Navigate
        </Button>
        <Button variant="outlined" startIcon={<CallRoundedIcon />} sx={{ minHeight: 48 }} onClick={() => task?.customerMobile && window.open(`tel:${task.customerMobile}`)} disabled={!task?.customerMobile}>
          Call Customer
        </Button>
        <Button variant="contained" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, `/confirm/${orderId}`))}>
          Continue Delivery
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}
