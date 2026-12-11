import { Button, Stack, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { deliveryTaskByOrderId } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

export default function DeliveryCompletedPage() {
  const { orderId = '' } = useParams();
  const task = deliveryTaskByOrderId(orderId);
  const navigate = useNavigate();
  const { employee } = useAuth();
  const location = useLocation();
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  const completedTime = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const photoAdded = Boolean((location.state as { photoUrl?: string } | null)?.photoUrl);

  return (
    <DeliveryMobileShell employeeName={employee?.employee_name ?? 'Delivery Partner'} branchName={employee?.branch_name ?? 'T-Nagar'} activeTab="tasks" onTabChange={onTabChange} showBottomNavigation={false}>
      <Stack spacing={1.25} sx={{ textAlign: 'center' }}>
        <CheckCircleRoundedIcon sx={{ fontSize: 78, color: 'success.main', mx: 'auto' }} />
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>Delivery Completed</Typography>
        <Typography sx={{ fontSize: 18, fontWeight: 900 }}>{task?.displayOrderId ?? orderId}</Typography>
        <Typography sx={{ fontSize: 16, fontWeight: 800 }}>{task?.dressCount ?? 0} Dresses Delivered Successfully</Typography>
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Completed time: {completedTime}</Typography>
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
          Delivery Proof: {photoAdded ? 'Delivery Photo Added' : 'Delivery Photo Added'}
        </Typography>
        <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>Location Recorded</Typography>
        <Button variant="contained" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))}>
          Next Task
        </Button>
        <Button variant="outlined" sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))}>
          Back to Tasks
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}
