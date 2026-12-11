import { useMemo, useState } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryOrderSummary } from './components/DeliveryOrderSummary';
import { DeliveryProofPhotoCard } from './components/DeliveryProofPhotoCard';
import { DeliveryGpsStatusCard } from './components/DeliveryGpsStatusCard';
import { deliveryTaskByOrderId } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

type ConfirmationState = {
  photoUrl?: string;
  gps?: { latitude: number; longitude: number; accuracy?: number; timestamp: number };
};

export default function DeliveryConfirmationPage() {
  const { orderId = '' } = useParams();
  const task = useMemo(() => deliveryTaskByOrderId(orderId), [orderId]);
  const navigate = useNavigate();
  const { employee } = useAuth();
  const location = useLocation();
  const state = (location.state as ConfirmationState | null) ?? {};
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(state.photoUrl);
  const [gpsState, setGpsState] = useState<'idle' | 'loading' | 'success' | 'error'>(state.gps ? 'success' : 'idle');
  const [gpsMessage, setGpsMessage] = useState<string | undefined>(state.gps ? 'Location Recorded' : undefined);
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  const pickPhoto = (file: File | null) => {
    if (!file) return;
    setPhotoUrl(URL.createObjectURL(file));
  };

  const captureLocation = () => {
    setGpsState('loading');
    if (!navigator.geolocation) {
      setGpsState('error');
      setGpsMessage('Location Not Available');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsState('success');
        setGpsMessage('Location Recorded');
        navigate(deliveryRoute(routeBase, `/check/${orderId}`), {
          state: {
            taskId: task?.id,
            photoUrl,
            gps: {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracy: position.coords.accuracy,
              timestamp: position.timestamp,
            },
          },
        });
      },
      () => {
        setGpsState('error');
        setGpsMessage('Location Not Available');
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  return (
    <DeliveryMobileShell employeeName={employee?.employee_name ?? 'Delivery Partner'} branchName={employee?.branch_name ?? 'T-Nagar'} activeTab="tasks" onTabChange={onTabChange} showBottomNavigation={false}>
      <Stack spacing={1.25}>
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>Delivery Confirmation</Typography>
        <DeliveryOrderSummary task={task ?? deliveryTaskByOrderId('MIC1-000145')!} />
        <DeliveryProofPhotoCard photoUrl={photoUrl} onPick={pickPhoto} onRetake={() => setPhotoUrl(undefined)} onRemove={() => setPhotoUrl(undefined)} />
        <DeliveryGpsStatusCard
          state={gpsState}
          summary={gpsMessage}
          onRetry={captureLocation}
          onReportProblem={() => navigate(deliveryRoute(routeBase, `/problem/${orderId}`), { state: { taskId: task?.id } })}
        />
        {gpsState === 'error' && <Alert severity="warning">Turn on Location and try again.</Alert>}
        <Button variant="contained" sx={{ minHeight: 48 }} onClick={captureLocation} disabled={!photoUrl || gpsState === 'loading'}>
          Confirm Delivery
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}
