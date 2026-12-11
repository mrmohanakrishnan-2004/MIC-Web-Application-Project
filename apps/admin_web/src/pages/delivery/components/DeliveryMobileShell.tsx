import type { ReactNode } from 'react';
import { Box, Button, Paper } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import { useLocation, useNavigate } from 'react-router-dom';
import type { DeliveryBottomTab } from '../types/deliveryUiTypes';
import { DeliveryAppHeader } from './DeliveryAppHeader';
import { DeliveryBottomNavigation } from './DeliveryBottomNavigation';
import { deliveryRoute, useDeliveryRouteBase } from '../utils/deliveryRouteBase';

type Props = {
  employeeName: string;
  branchName: string;
  activeTab: DeliveryBottomTab;
  onTabChange: (tab: DeliveryBottomTab) => void;
  children: ReactNode;
  showBottomNavigation?: boolean;
};

export function DeliveryMobileShell({
  employeeName,
  branchName,
  activeTab,
  onTabChange,
  children,
  showBottomNavigation = true,
}: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const routeBase = useDeliveryRouteBase();
  const dashboardPath = deliveryRoute(routeBase, '/tasks');
  const showBackToDashboard = location.pathname !== dashboardPath;

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: '#F8F9FF',
        px: { xs: 1.5, sm: 2 },
        py: { xs: 1.25, sm: 2 },
      }}
    >
      <Box
        sx={{
          maxWidth: 430,
          mx: 'auto',
          minHeight: 'calc(100vh - 24px)',
          display: 'flex',
          flexDirection: 'column',
          gap: 1.25,
        }}
      >
        <Paper
          elevation={0}
          sx={{
            borderRadius: 4,
            border: '1px solid',
            borderColor: 'divider',
            overflow: 'hidden',
            bgcolor: 'background.paper',
          }}
        >
          <DeliveryAppHeader employeeName={employeeName} branchName={branchName} />
          <Box sx={{ px: 1.5, pb: 1.5 }}>
            {showBackToDashboard ? (
              <Button
                variant="text"
                size="small"
                startIcon={<ArrowBackRoundedIcon />}
                onClick={() => navigate(dashboardPath)}
                sx={{ mb: 1, fontWeight: 800, textTransform: 'none' }}
              >
                Back to Dashboard
              </Button>
            ) : null}
            {children}
          </Box>
        </Paper>

        {showBottomNavigation && <DeliveryBottomNavigation value={activeTab} onChange={onTabChange} />}
      </Box>
    </Box>
  );
}
