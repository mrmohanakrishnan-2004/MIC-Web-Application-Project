import { useMemo } from 'react';
import { Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { deliveryTaskByOrderId } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

type CheckState = {
  taskId?: string;
  photoUrl?: string;
  gps?: { latitude: number; longitude: number; accuracy?: number; timestamp: number };
};

export default function DeliveryCheckPage() {
  const { orderId = '' } = useParams();
  const task = useMemo(() => deliveryTaskByOrderId(orderId), [orderId]);
  const { employee } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as CheckState | null) ?? {};
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  const canConfirm = Boolean(state.photoUrl && state.gps);

  return (
    <DeliveryMobileShell employeeName={employee?.employee_name ?? 'Delivery Partner'} branchName={employee?.branch_name ?? 'T-Nagar'} activeTab="tasks" onTabChange={onTabChange} showBottomNavigation={false}>
      <Stack spacing={1.25}>
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>Delivery Check</Typography>
        <Card>
          <CardContent>
            <Stack spacing={1}>
              <CheckLine text="Order Verified" checked />
              <CheckLine text="Delivery Photo Added" checked={Boolean(state.photoUrl)} />
              <CheckLine text="Location Recorded" checked={Boolean(state.gps)} />
              <CheckLine text={`Dress Count: ${task?.dressCount ?? 0}`} checked />
            </Stack>
          </CardContent>
        </Card>
        <Button variant="contained" disabled={!canConfirm} sx={{ minHeight: 48 }} onClick={() => navigate(deliveryRoute(routeBase, `/completed/${orderId}`), { state })}>
          Confirm Delivery
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}

function CheckLine({ text, checked }: { text: string; checked: boolean }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <CheckCircleRoundedIcon sx={{ color: checked ? 'success.main' : 'text.disabled' }} />
      <Typography sx={{ fontWeight: 700 }}>{text}</Typography>
    </Box>
  );
}
