import { Alert, Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryTaskTypeChip } from './components/DeliveryTaskTypeChip';
import type { DeliveryBottomTab, DeliveryPickupCreated } from './types/deliveryUiTypes';
import { createPreviewPickupRecord } from './utils/deliveryPickupPreview';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';

type LocationState = {
  pickup?: DeliveryPickupCreated;
};

const fallbackPickup = createPreviewPickupRecord({
  customerName: 'Preview Customer',
  mobile: '9876543210',
  address: 'Preview address',
  area: 'T. Nagar',
  mapLink: 'https://maps.google.com/?q=T.Nagar',
  dressCount: 12,
  bagCount: 2,
  notes: 'Preview home pickup order',
});

export default function DeliveryBagIdPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { employee } = useAuth();
  const routeBase = useDeliveryRouteBase();
  const pickup = (location.state as LocationState | null)?.pickup ?? fallbackPickup;

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  return (
    <DeliveryMobileShell
      employeeName={employee?.employee_name ?? 'Delivery Partner'}
      branchName={employee?.branch_name ?? 'T-Nagar'}
      activeTab="tasks"
      onTabChange={onTabChange}
      showBottomNavigation={false}
    >
      <Stack spacing={1.5}>
        <Button startIcon={<ArrowBackRoundedIcon />} onClick={() => navigate(-1)} sx={{ alignSelf: 'flex-start', minHeight: 44, fontWeight: 800 }}>
          Back
        </Button>

        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: 'divider' }}>
          <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Stack spacing={1.25} sx={{ textAlign: 'center' }}>
              <BadgeRoundedIcon sx={{ fontSize: 68, color: 'primary.main', mx: 'auto' }} />
              <Typography sx={{ fontSize: 24, fontWeight: 900 }}>MIC Laundry</Typography>
              <Typography sx={{ fontSize: 18, fontWeight: 900 }}>{pickup.previewOrderId}</Typography>
              <DeliveryTaskTypeChip taskType="pickup_delivery" />

              <Box
                sx={{
                  borderRadius: 2.5,
                  px: 1.5,
                  py: 1.25,
                  bgcolor: '#F8F9FF',
                  border: '1px solid',
                  borderColor: 'divider',
                }}
              >
                <Typography sx={{ fontSize: 11, color: 'text.secondary', fontWeight: 800, letterSpacing: 0.4 }}>DRESSES</Typography>
                <Typography sx={{ fontSize: 30, fontWeight: 900, lineHeight: 1 }}>{pickup.dressCount}</Typography>
                <Typography sx={{ fontSize: 11, color: 'text.secondary', fontWeight: 800, letterSpacing: 0.4, mt: 1.25 }}>BAGS</Typography>
                <Typography sx={{ fontSize: 30, fontWeight: 900, lineHeight: 1 }}>{pickup.bagCount}</Typography>
                <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 1.25 }}>{pickup.customerName}</Typography>
              </Box>

              <Alert severity="info" icon={<BadgeRoundedIcon />} sx={{ alignItems: 'center', textAlign: 'left' }}>
                Write or attach this Order ID to the laundry bag(s).
              </Alert>
            </Stack>
          </CardContent>
        </Card>

        <Stack spacing={1}>
          <Button variant="contained" fullWidth sx={{ minHeight: 56, fontWeight: 800 }} onClick={() => navigate(deliveryRoute(routeBase, '/new-pickup/success'))}>
            Done
          </Button>
          <Button variant="outlined" fullWidth sx={{ minHeight: 52, fontWeight: 800 }} onClick={() => navigate(deliveryRoute(routeBase, '/new-pickup/success'))}>
            Return to Pickup Order
          </Button>
        </Stack>
      </Stack>
    </DeliveryMobileShell>
  );
}
