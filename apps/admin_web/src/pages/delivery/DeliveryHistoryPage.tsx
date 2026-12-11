import { useMemo, useState, type ReactNode } from 'react';
import { Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { DeliveryMobileShell } from './components/DeliveryMobileShell';
import { DeliveryTaskTypeChip } from './components/DeliveryTaskTypeChip';
import { deliveryPreviewHistory } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';
import type { DeliveryBottomTab, DeliveryHistoryActivity } from './types/deliveryUiTypes';

type HistoryTab = 'today' | 'completed' | 'created' | 'problems';

export default function DeliveryHistoryPage() {
  const { employee } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<HistoryTab>('today');
  const routeBase = useDeliveryRouteBase();

  const counts = useMemo(
    () => ({
      created: deliveryPreviewHistory.filter((item) => item.activityType === 'created_order').length,
      completed: deliveryPreviewHistory.filter((item) => item.activityType === 'completed_order').length,
      problems: deliveryPreviewHistory.filter((item) => item.activityType === 'problem').length,
    }),
    [],
  );

  const visibleActivities = useMemo(() => {
    if (tab === 'completed') return deliveryPreviewHistory.filter((item) => item.activityType === 'completed_order');
    if (tab === 'created') return deliveryPreviewHistory.filter((item) => item.activityType === 'created_order');
    if (tab === 'problems') return deliveryPreviewHistory.filter((item) => item.activityType === 'problem');
    return deliveryPreviewHistory;
  }, [tab]);

  const onTabChange = (value: DeliveryBottomTab) => {
    if (value === 'tasks') navigate(deliveryRoute(routeBase, '/tasks'));
    if (value === 'scan') navigate(deliveryRoute(routeBase, '/scan'));
    if (value === 'history') navigate(deliveryRoute(routeBase, '/history'));
    if (value === 'profile') navigate(deliveryRoute(routeBase, '/profile'));
  };

  return (
    <DeliveryMobileShell employeeName={employee?.employee_name ?? 'Delivery Partner'} branchName={employee?.branch_name ?? 'T-Nagar'} activeTab="history" onTabChange={onTabChange}>
      <Stack spacing={1.25}>
        <Typography sx={{ fontSize: 23, fontWeight: 900 }}>History</Typography>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <HistorySummary label="Created Orders" value={counts.created} accent="#B85F00" icon={<LocalShippingRoundedIcon />} />
          <HistorySummary label="Completed Orders" value={counts.completed} accent="#257A3D" icon={<CheckCircleRoundedIcon />} />
          <HistorySummary label="Problems" value={counts.problems} accent="#BA1A1A" icon={<ErrorOutlineRoundedIcon />} />
        </Stack>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' },
            gap: 1,
          }}
        >
          <Button fullWidth variant={tab === 'today' ? 'contained' : 'outlined'} onClick={() => setTab('today')} sx={{ minHeight: 44, fontWeight: 800, textTransform: 'none' }}>
            Today
          </Button>
          <Button fullWidth variant={tab === 'completed' ? 'contained' : 'outlined'} onClick={() => setTab('completed')} sx={{ minHeight: 44, fontWeight: 800, textTransform: 'none' }}>
            Completed
          </Button>
          <Button fullWidth variant={tab === 'created' ? 'contained' : 'outlined'} onClick={() => setTab('created')} sx={{ minHeight: 44, fontWeight: 800, textTransform: 'none' }}>
            Created Orders
          </Button>
          <Button fullWidth variant={tab === 'problems' ? 'contained' : 'outlined'} onClick={() => setTab('problems')} sx={{ minHeight: 44, fontWeight: 800, textTransform: 'none' }}>
            Problems
          </Button>
        </Box>

        <Stack spacing={1}>
          {visibleActivities.map((activity) => (
            <HistoryActivityCard key={activity.id} activity={activity} />
          ))}
        </Stack>
      </Stack>
    </DeliveryMobileShell>
  );
}

function HistorySummary({
  label,
  value,
  accent,
  icon,
}: {
  label: string;
  value: number;
  accent: string;
  icon: ReactNode;
}) {
  return (
    <Box
      sx={{
        flex: 1,
        borderRadius: 2.5,
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        px: 1.25,
        py: 1,
      }}
    >
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5 }}>
        <Box sx={{ color: accent, display: 'flex', alignItems: 'center' }}>{icon}</Box>
        <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.secondary' }}>{label}</Typography>
      </Stack>
      <Typography sx={{ fontSize: 24, fontWeight: 900, color: '#0B1C30' }}>{value}</Typography>
    </Box>
  );
}

function HistoryActivityCard({ activity }: { activity: DeliveryHistoryActivity }) {
  const isCreated = activity.activityType === 'created_order';
  const isProblem = activity.activityType === 'problem';
  const isCompleted = activity.activityType === 'completed_order';

  return (
    <Card variant="outlined" sx={{ borderRadius: 3, borderColor: 'divider', boxShadow: '0 4px 12px rgba(15, 23, 42, 0.05)' }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={1}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
            {activity.taskType ? <DeliveryTaskTypeChip taskType={activity.taskType} /> : <Box />}
            <StatusBadge activity={activity} />
          </Stack>

          <Typography sx={{ fontSize: 18, fontWeight: 900, lineHeight: 1.15 }}>{activity.orderId}</Typography>

          <Typography sx={{ fontSize: 16, fontWeight: 800, lineHeight: 1.2 }}>{activity.customerName}</Typography>

          {activity.customerMobile && (
            <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{activity.customerMobile}</Typography>
          )}

          {activity.area && <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{activity.area}</Typography>}

          {(activity.dressCount !== undefined || activity.bagCount !== undefined) && (
            <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
              {activity.dressCount !== undefined && <MiniStat label="Dresses" value={activity.dressCount} />}
              {activity.bagCount !== undefined && <MiniStat label="Bags" value={activity.bagCount} />}
            </Stack>
          )}

          {isCreated && (
            <Stack spacing={0.25}>
              <RowItem label="Created" value={activity.createdAt ?? 'Today'} />
              <RowItem label="Created By" value={activity.createdBy ?? 'Delivery Partner'} />
            </Stack>
          )}

          {isCompleted && (
            <Stack spacing={0.25}>
              <RowItem label="Completed" value={activity.completedAt ?? 'Today'} />
              <RowItem label="Status" value="Completed" />
            </Stack>
          )}

          {isProblem && (
            <Stack spacing={0.25}>
              <RowItem label="Problem Type" value={activity.problemType ?? 'Problem Reported'} />
              <RowItem label="Reported" value={activity.reportedAt ?? 'Today'} />
              <RowItem label="Status" value="Reported" />
            </Stack>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ activity }: { activity: DeliveryHistoryActivity }) {
  if (activity.activityType === 'created_order') {
    return <Chip label={activity.status} size="small" sx={{ bgcolor: '#FFF1E6', color: '#B85F00', fontWeight: 800 }} />;
  }
  if (activity.activityType === 'problem') {
    return <Chip label={activity.status} size="small" sx={{ bgcolor: '#FDECEC', color: '#BA1A1A', fontWeight: 800 }} />;
  }
  return <Chip label={activity.status} size="small" sx={{ bgcolor: '#E8F6EC', color: '#257A3D', fontWeight: 800 }} />;
}

function RowItem({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1 }}>
      <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{label}</Typography>
      <Typography sx={{ fontSize: 14, fontWeight: 800, textAlign: 'right', color: '#0B1C30' }}>{value}</Typography>
    </Stack>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <Box
      sx={{
        minWidth: 108,
        borderRadius: 2,
        bgcolor: '#F8F9FF',
        border: '1px solid',
        borderColor: 'divider',
        px: 1,
        py: 0.75,
      }}
    >
      <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 800 }}>{label}</Typography>
      <Typography sx={{ fontSize: 16, fontWeight: 900, color: '#0B1C30' }}>{value}</Typography>
    </Box>
  );
}
