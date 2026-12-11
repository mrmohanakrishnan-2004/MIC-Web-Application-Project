import type { ElementType } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Box,
  Badge,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import AddCircleOutlineRoundedIcon from '@mui/icons-material/AddCircleOutlineRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import HourglassTopRoundedIcon from '@mui/icons-material/HourglassTopRounded';
import LocalLaundryServiceRoundedIcon from '@mui/icons-material/LocalLaundryServiceRounded';
import IronRoundedIcon from '@mui/icons-material/IronRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import TwoWheelerRoundedIcon from '@mui/icons-material/TwoWheelerRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import RequestQuoteRoundedIcon from '@mui/icons-material/RequestQuoteRounded';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded';
import { useAuth } from '../../../auth/AuthProvider';
import { useIncomingBranchTransferCount } from '../useIncomingBranchTransferCount';

type MenuItem = {
  label: string;
  icon: ElementType;
  disabled?: boolean;
  description?: string;
  to?: string;
};

type Props = {
  employeeName: string;
  employeeRole: string;
  employeeBranchName?: string | null;
};

const menuItems: MenuItem[] = [
  { label: 'Dashboard', icon: DashboardRoundedIcon, to: '/' },
  { label: 'New Order', icon: AddCircleOutlineRoundedIcon, to: '/operations/orders/new' },
  { label: 'My Draft Orders', icon: EditNoteRoundedIcon, to: '/operations/drafts' },
  { label: 'Received', icon: ReceiptLongRoundedIcon, to: '/operations/queue/received' },
  { label: 'In Process', icon: HourglassTopRoundedIcon, to: '/operations/queue/in-process' },
  { label: 'Washing Queue', icon: LocalLaundryServiceRoundedIcon, to: '/operations/queue/waiting-washing' },
  { label: 'Ironing Queue', icon: IronRoundedIcon, to: '/operations/queue/waiting-ironing' },
  { label: 'Ready for Delivery', icon: LocalShippingRoundedIcon, to: '/operations/queue/ready' },
  { label: 'Delivery Person Orders', icon: TwoWheelerRoundedIcon, to: '/operations/delivery-person-orders' },
  { label: 'Transfers', icon: SwapHorizRoundedIcon, to: '/operations/branch-transfers' },
  { label: 'Payment Reports', icon: PaymentsRoundedIcon, to: '/operations/payment-reports' },
  { label: 'Expense', icon: RequestQuoteRoundedIcon, to: '/expenses' },
  { label: 'Staff Management', icon: GroupsRoundedIcon, disabled: true, description: 'Coming soon: staff management screen is not yet available.' },
  { label: 'Reports', icon: AssessmentRoundedIcon, disabled: true, description: 'Coming soon: reports route is not yet available for this dashboard shell.' },
  { label: 'Notifications', icon: NotificationsNoneRoundedIcon, disabled: true, description: 'Coming soon: notification center is not yet available.' },
  { label: 'Settings', icon: SettingsRoundedIcon, disabled: true, description: 'Coming soon: settings route is not yet exposed here.' },
  { label: 'Support', icon: HelpOutlineRoundedIcon, disabled: true, description: 'Coming soon: support channel is not yet available.' },
];

export default function OperationsSidebar({
  employeeName,
  employeeRole,
  employeeBranchName,
}: Props) {
  const location = useLocation();
  const { employee } = useAuth();
  const incomingTransferCount = useIncomingBranchTransferCount(
    employee?.role === 'operations_manager' ? employee.branch_id : null,
  );
  const displayName = employeeName || 'Priya Sharma';
  const roleLabel = employeeRole.replaceAll('_', ' ');
  const isSelected = (item: MenuItem) => {
    if (!item.to) return false;
    if (item.to === '/') return location.pathname === '/';
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
  };

  return (
    <Box
      sx={{
        width: 248,
        minHeight: '100vh',
        maxHeight: '100vh',
        bgcolor: 'background.paper',
        borderRight: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        py: 2,
        px: 1.5,
        boxSizing: 'border-box',
      }}
    >
      <Stack spacing={2} sx={{ height: '100%', minHeight: 0 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 900, lineHeight: 1.05 }}>
            <Box component="span" sx={{ color: 'primary.main' }}>
              MIC Laundry
            </Box>{' '}
            <Box component="span" sx={{ color: 'text.primary' }}>
              Management System
            </Box>
          </Typography>

          <Box
            sx={{
              mt: 1.5,
              p: 1.25,
              borderRadius: 2,
              bgcolor: 'rgba(23, 107, 135, 0.08)',
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 800, lineHeight: 1.1 }}>
              {displayName}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.25 }}>
              {roleLabel}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              {employeeBranchName || 'Branch not assigned'}
            </Typography>
          </Box>

          <Box
            sx={{
              mt: 1.5,
              mb: 2,
              minHeight: 42,
              borderRadius: 2,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 800,
              opacity: 0.88,
            }}
          >
            Assign Washing
          </Box>
        </Box>

        <List sx={{ px: 0, py: 0, flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>
          {menuItems.map((item) => {
            const Icon = item.icon;
            const queueSearch = item.to && (item.to.startsWith('/operations/queue/') || item.to === '/') ? location.search : '';
            const destination = item.to ? `${item.to}${queueSearch}` : undefined;
            const navLinkProps = destination ? { component: NavLink, to: destination, end: item.to === '/' } : {};
            const selected = isSelected(item);
            const content = (
              <ListItemButton
                key={item.label}
                {...navLinkProps}
                selected={selected}
                disabled={item.disabled}
                sx={{
                  mb: 0.5,
                  minHeight: 42,
                  borderRadius: 2,
                  px: 1.25,
                  color: selected ? 'primary.main' : 'text.secondary',
                  borderLeft: '3px solid transparent',
                  borderLeftColor: selected ? 'primary.main' : 'transparent',
                  bgcolor: selected ? 'rgba(23, 107, 135, 0.08)' : 'transparent',
                  '&.Mui-selected': {
                    bgcolor: 'rgba(23, 107, 135, 0.08)',
                    color: 'primary.main',
                  },
                  '&.Mui-disabled': {
                    opacity: 0.78,
                  },
                }}
              >
                <ListItemIcon sx={{ minWidth: 34, color: 'inherit' }}>
                  <Icon fontSize="small" />
                </ListItemIcon>

                <ListItemText
                  primary={item.label === 'Transfers' ? (
                    <Badge color="primary" badgeContent={incomingTransferCount} invisible={incomingTransferCount === 0} max={99}>
                      <Box component="span">{item.label}</Box>
                    </Badge>
                  ) : item.label}
                  secondary={item.description}
                  slotProps={{
                    primary: {
                      sx: {
                        fontSize: 13.5,
                        fontWeight: selected ? 800 : 600,
                      },
                    },
                    secondary: {
                      sx: {
                        display: 'none',
                      },
                    },
                  }}
                />
              </ListItemButton>
            );

            return item.disabled && item.description ? (
              <Tooltip key={item.label} title={item.description} placement="right" arrow>
                <span>{content}</span>
              </Tooltip>
            ) : (
              content
            );
          })}
        </List>
      </Stack>
    </Box>
  );
}
