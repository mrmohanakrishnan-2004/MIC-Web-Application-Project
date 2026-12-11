import { useState } from 'react';
import { Snackbar, Typography } from '@mui/material';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryProblemCard, type DeliveryProblemReason } from './components/DeliveryProblemCard';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab } from './types/deliveryUiTypes';

export default function DeliveryProblemPage() {
  const { orderId = '' } = useParams();
  const { employee } = useAuth();
  const navigate = useNavigate();
  const [reason, setReason] = useState<DeliveryProblemReason | ''>('');
  const [note, setNote] = useState('');
  const [snack, setSnack] = useState('');
  const routeBase = useDeliveryRouteBase();

  const onTabChange = (tab: DeliveryBottomTab) => {
    if (tab === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (tab === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (tab === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (tab === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  return (
    <DeliveryMobileShell employeeName={employee?.employee_name ?? 'Delivery Partner'} branchName={employee?.branch_name ?? 'T-Nagar'} activeTab="tasks" onTabChange={onTabChange} showBottomNavigation={false}>
      <Typography sx={{ fontSize: 18, fontWeight: 900 }}>Order {orderId}</Typography>
      <DeliveryProblemCard
        reason={reason}
        note={note}
        onReasonChange={setReason}
        onNoteChange={setNote}
        onSubmit={() => {
          setSnack('Problem Reported. The Operations Manager has been notified.');
        }}
      />
      <Snackbar
        open={Boolean(snack)}
        message={snack}
        autoHideDuration={4000}
        onClose={() => setSnack('')}
      />
    </DeliveryMobileShell>
  );
}
