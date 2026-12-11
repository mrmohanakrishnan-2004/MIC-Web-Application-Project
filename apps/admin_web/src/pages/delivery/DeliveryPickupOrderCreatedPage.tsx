import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Snackbar,
  Stack,
  Typography,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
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

export default function DeliveryPickupOrderCreatedPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { employee } = useAuth();
  const routeBase = useDeliveryRouteBase();
  const [copied, setCopied] = useState(false);
  const pickup = useMemo(() => ((location.state as LocationState | null)?.pickup ?? fallbackPickup), [location.state]);

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  const copyOrderId = async () => {
    await navigator.clipboard.writeText(pickup.previewOrderId);
    setCopied(true);
  };

  return (
    <DeliveryMobileShell
      employeeName={employee?.employee_name ?? 'Delivery Partner'}
      branchName={employee?.branch_name ?? 'T-Nagar'}
      activeTab="tasks"
      onTabChange={onTabChange}
      showBottomNavigation={false}
    >
      <Stack spacing={1.5} sx={{ textAlign: 'center' }}>
        <CheckCircleRoundedIcon sx={{ fontSize: 82, color: 'success.main', mx: 'auto' }} />
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>Pickup Order Created</Typography>
        <Typography sx={{ fontSize: 18, fontWeight: 900, letterSpacing: 0.4 }}>{pickup.previewOrderId}</Typography>
        <DeliveryTaskTypeChip taskType="pickup_delivery" />

        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: 'divider', textAlign: 'left' }}>
          <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Stack spacing={1.25}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <BadgeRoundedIcon sx={{ color: 'primary.main' }} />
                <Box>
                  <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }}>BAG ID</Typography>
                  <Typography sx={{ fontSize: 17, fontWeight: 900 }}>{pickup.previewOrderId}</Typography>
                </Box>
              </Stack>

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
                <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontSize: 11, color: 'text.secondary', fontWeight: 800, letterSpacing: 0.4 }}>DRESSES</Typography>
                    <Typography sx={{ fontSize: 30, fontWeight: 900, lineHeight: 1 }}>{pickup.dressCount}</Typography>
                  </Box>
                  <Box sx={{ flex: 1 }}>
                    <Typography sx={{ fontSize: 11, color: 'text.secondary', fontWeight: 800, letterSpacing: 0.4 }}>BAGS</Typography>
                    <Typography sx={{ fontSize: 30, fontWeight: 900, lineHeight: 1 }}>{pickup.bagCount}</Typography>
                  </Box>
                </Stack>
                <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 1.25 }}>{pickup.customerName}</Typography>
                <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{pickup.mobile}</Typography>
                {(pickup.area || pickup.address) && (
                  <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>
                    {pickup.area ?? ''}
                    {pickup.area && pickup.address ? ' • ' : ''}
                    {pickup.address ?? ''}
                  </Typography>
                )}
              </Box>

              <Alert severity="info" icon={<LocalShippingRoundedIcon />} sx={{ alignItems: 'center' }}>
                Write or attach this Order ID to the laundry bag.
              </Alert>
            </Stack>
          </CardContent>
        </Card>

        <Stack spacing={1}>
          <Button variant="contained" fullWidth sx={{ minHeight: 56, fontWeight: 800 }} onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))}>
            Done - Back to Tasks
          </Button>
          <Button variant="outlined" fullWidth sx={{ minHeight: 52, fontWeight: 800 }} onClick={copyOrderId} startIcon={<ContentCopyRoundedIcon />}>
            Copy Order ID
          </Button>
          <Button variant="text" fullWidth sx={{ minHeight: 44, fontWeight: 800 }} onClick={() => navigate(deliveryRoute(routeBase, '/new-pickup/bag-id'))}>
            Show Bag ID
          </Button>
        </Stack>
      </Stack>

      <Snackbar open={copied} autoHideDuration={2200} onClose={() => setCopied(false)} message="Order ID copied" />
    </DeliveryMobileShell>
  );
}
