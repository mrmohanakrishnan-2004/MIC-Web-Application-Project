import { Avatar, Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

export default function DeliveryProfilePage() {
  const { employee, signOut } = useAuth();
  const navigate = useNavigate();
  const routeBase = useDeliveryRouteBase();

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
      activeTab="profile"
      onTabChange={onTabChange}
    >
      <Stack spacing={1.25}>
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>Profile</Typography>
        <Card>
          <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Stack spacing={1} sx={{ alignItems: 'center', textAlign: 'center' }}>
              <Avatar sx={{ bgcolor: 'primary.main', width: 64, height: 64, fontWeight: 900 }}>
                {employee?.employee_name?.slice(0, 1) ?? 'D'}
              </Avatar>
              <Typography sx={{ fontSize: 18, fontWeight: 900 }}>{employee?.employee_name ?? 'Delivery Partner'}</Typography>
              <Typography sx={{ color: 'text.secondary' }}>{employee?.employee_code ?? 'Employee ID unavailable'}</Typography>
              <Typography sx={{ color: 'text.secondary' }}>{employee?.branch_name ?? 'Branch unavailable'}</Typography>
            </Stack>
          </CardContent>
        </Card>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
          <Stat label="Today" value="08" />
          <Stat label="Pending" value="03" />
        </Box>
        <Button variant="contained" startIcon={<LogoutRoundedIcon />} sx={{ minHeight: 48 }} onClick={async () => {
          await signOut();
          navigate('/login', { replace: true });
        }}>
          Logout
        </Button>
      </Stack>
    </DeliveryMobileShell>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card variant="outlined" sx={{ borderRadius: 3 }}>
      <CardContent sx={{ p: 1.25, '&:last-child': { pb: 1.25 } }}>
        <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }}>{label}</Typography>
        <Typography sx={{ fontSize: 22, fontWeight: 900 }}>{value}</Typography>
      </CardContent>
    </Card>
  );
}
