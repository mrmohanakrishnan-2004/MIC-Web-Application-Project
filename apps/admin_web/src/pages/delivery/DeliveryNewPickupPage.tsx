import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryQuantityControl } from './components/DeliveryQuantityControl';
import type { DeliveryPickupDraft } from './types/deliveryUiTypes';
import { createPreviewPickupRecord } from './utils/deliveryPickupPreview';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';

type PickupErrors = Partial<Record<'customerName' | 'mobile' | 'dressCount' | 'bagCount', string>>;

const mobilePattern = /^[6-9]\d{9}$/;

const createEmptyDraft = (): DeliveryPickupDraft => ({
  customerName: '',
  mobile: '',
  address: '',
  area: '',
  mapLink: '',
  dressCount: 12,
  bagCount: 2,
  notes: '',
});

export default function DeliveryNewPickupPage() {
  const navigate = useNavigate();
  const { employee } = useAuth();
  const routeBase = useDeliveryRouteBase();
  const [attempted, setAttempted] = useState(false);
  const [draft, setDraft] = useState<DeliveryPickupDraft>(createEmptyDraft);

  const errors = useMemo<PickupErrors>(() => {
    if (!attempted) return {};

    return {
      customerName: draft.customerName.trim() ? undefined : 'Customer name is required',
      mobile: mobilePattern.test(draft.mobile.trim()) ? undefined : 'Enter a valid 10-digit mobile number',
      dressCount: draft.dressCount >= 1 ? undefined : 'Dress count must be at least 1',
      bagCount: draft.bagCount >= 1 ? undefined : 'Bag count must be at least 1',
    };
  }, [attempted, draft.bagCount, draft.customerName, draft.dressCount, draft.mobile]);

  const canGenerate =
    Boolean(draft.customerName.trim() && mobilePattern.test(draft.mobile.trim()) && draft.dressCount >= 1 && draft.bagCount >= 1);

  const update = (patch: Partial<DeliveryPickupDraft>) => setDraft((current) => ({ ...current, ...patch }));

  const generate = () => {
    setAttempted(true);
    if (!canGenerate) return;

    navigate(deliveryRoute(routeBase, '/new-pickup/success'), {
      state: { pickup: createPreviewPickupRecord(draft) },
    });
  };

  return (
    <DeliveryMobileShell
      employeeName={employee?.employee_name ?? 'Delivery Partner'}
      branchName={employee?.branch_name ?? 'T-Nagar'}
      activeTab="tasks"
      onTabChange={(tab) => navigate(deliveryRoute(routeBase, `/${tab}`))}
      showBottomNavigation={false}
    >
      <Stack spacing={1.5}>
        <Button
          startIcon={<ArrowBackRoundedIcon />}
          onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))}
          sx={{ alignSelf: 'flex-start', minHeight: 44, fontWeight: 800 }}
        >
          Back
        </Button>

        <Box>
          <Typography sx={{ fontSize: 23, fontWeight: 900, lineHeight: 1.15 }}>New Pickup Order</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary', mt: 0.5 }}>
            Create pickup order at customer location
          </Typography>
        </Box>

        <Card variant="outlined" sx={{ borderRadius: 3, borderColor: 'divider' }}>
          <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Stack spacing={1.25}>
              <TextField
                label="Customer Name *"
                placeholder="Enter customer name"
                value={draft.customerName}
                onChange={(event) => update({ customerName: event.target.value })}
                error={Boolean(errors.customerName)}
                helperText={errors.customerName ?? ' '}
                fullWidth
                sx={{ '& .MuiInputBase-root': { minHeight: 56 } }}
              />

              <TextField
                label="Mobile Number *"
                placeholder="Enter 10-digit mobile number"
                value={draft.mobile}
                onChange={(event) => update({ mobile: event.target.value.replace(/\D/g, '').slice(0, 10) })}
                error={Boolean(errors.mobile)}
                helperText={errors.mobile ?? 'Use a 10-digit mobile number'}
                fullWidth
                type="tel"
                sx={{ '& .MuiInputBase-root': { minHeight: 56 } }}
              />

              <TextField
                label="Home Address"
                placeholder="House / Flat, Street, Landmark"
                value={draft.address}
                onChange={(event) => update({ address: event.target.value })}
                fullWidth
                multiline
                minRows={2}
                sx={{ '& .MuiInputBase-root': { minHeight: 56 } }}
              />

              <TextField
                label="Area"
                placeholder="T. Nagar"
                value={draft.area}
                onChange={(event) => update({ area: event.target.value })}
                fullWidth
                sx={{ '& .MuiInputBase-root': { minHeight: 56 } }}
              />

              <TextField
                label="Google Maps Location"
                placeholder="Paste Google Maps link"
                value={draft.mapLink}
                onChange={(event) => update({ mapLink: event.target.value })}
                helperText="Optional - helps with navigation"
                fullWidth
                sx={{ '& .MuiInputBase-root': { minHeight: 56 } }}
              />

              <Box>
                <Typography sx={{ fontSize: 14, fontWeight: 800, color: 'text.secondary', mb: 0.75 }}>QUANTITY</Typography>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                    gap: 2,
                  }}
                >
                  <DeliveryQuantityControl
                    label="Dress Count"
                    value={draft.dressCount}
                    error={errors.dressCount}
                    onChange={(nextValue) => update({ dressCount: nextValue })}
                  />
                  <DeliveryQuantityControl
                    label="Bag Count"
                    value={draft.bagCount}
                    error={errors.bagCount}
                    onChange={(nextValue) => update({ bagCount: nextValue })}
                  />
                </Box>
              </Box>

              <TextField
                label="Notes"
                placeholder="Add pickup note"
                value={draft.notes}
                onChange={(event) => update({ notes: event.target.value })}
                fullWidth
                multiline
                minRows={3}
                sx={{ '& .MuiInputBase-root': { minHeight: 56 } }}
              />

              {!canGenerate && attempted && (
                <Alert severity="warning">Please complete the mandatory fields before generating the Order ID.</Alert>
              )}
            </Stack>
          </CardContent>
        </Card>

        <Box
          sx={{
            position: 'sticky',
            bottom: 0,
            mt: 'auto',
            pt: 1,
            pb: 1.5,
            bgcolor: 'background.paper',
          }}
        >
          <Button
            variant="contained"
            fullWidth
            onClick={generate}
            disabled={!canGenerate}
            sx={{ minHeight: 56, fontWeight: 800 }}
            startIcon={<LocalShippingRoundedIcon />}
          >
            Generate Order ID
          </Button>
        </Box>
      </Stack>
    </DeliveryMobileShell>
  );
}
