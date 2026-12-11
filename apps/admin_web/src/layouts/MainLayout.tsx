import { useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';

import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Button,
  CssBaseline,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
} from '@mui/material';

import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ManageAccountsRoundedIcon from '@mui/icons-material/ManageAccountsRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import LocalLaundryServiceRoundedIcon from '@mui/icons-material/LocalLaundryServiceRounded';
import IronRoundedIcon from '@mui/icons-material/IronRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import RequestQuoteRoundedIcon from '@mui/icons-material/RequestQuoteRounded';
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import HourglassTopRoundedIcon from '@mui/icons-material/HourglassTopRounded';
import SyncAltRoundedIcon from '@mui/icons-material/SyncAltRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import TwoWheelerRoundedIcon from '@mui/icons-material/TwoWheelerRounded';

import { useAuth } from '../auth/AuthProvider';
import HeaderUserMenu from '../components/HeaderUserMenu';
import { useIncomingBranchTransferCount } from '../pages/operations/useIncomingBranchTransferCount';

const COLLAPSED_DRAWER_WIDTH = 72;
const EXPANDED_DRAWER_WIDTH = 240;
const MOBILE_DRAWER_WIDTH = 260;
const TOP_BAR_HEIGHT = 72;

type AppRole =
  | 'owner'
  | 'admin'
  | 'operations_manager'
  | 'shopkeeper'
  | 'delivery_person'
  | 'washing_staff'
  | 'ironing_staff';

type MenuItem = {
  label: string;
  path: string;
  icon: ReactNode;
  shopkeeperPath?: string;
  shopkeeperOnly?: boolean;
  hiddenForRoles?: AppRole[];
  roles?: AppRole[];
};

const menuItems: MenuItem[] = [
  {
    label: 'Dashboard',
    path: '/',
    icon: <DashboardRoundedIcon />,
  },
  {
    label: 'Profit & Loss',
    path: '/owner/pnl',
    icon: <AssessmentRoundedIcon />,
    roles: ['owner'],
  },
  {
    label: 'Expense',
    path: '/expenses',
    icon: <RequestQuoteRoundedIcon />,
  },
  {
    label: 'Customers',
    path: '/customers',
    icon: <PeopleAltRoundedIcon />,
    hiddenForRoles: ['shopkeeper'],
  },
  {
    label: 'Employees',
    path: '/employees',
    icon: <ManageAccountsRoundedIcon />,
    roles: ['owner', 'admin'],
  },
  {
    label: 'Orders',
    path: '/orders',
    icon: <ReceiptLongRoundedIcon />,
    shopkeeperPath: '/shopkeeper/orders/new',
  },
  {
    label: 'In Process',
    path: '/shopkeeper/in-process',
    icon: <HourglassTopRoundedIcon />,
    shopkeeperOnly: true,
  },
  {
    label: 'Ready Orders',
    path: '/shopkeeper/ready-orders',
    icon: <CheckCircleRoundedIcon />,
    shopkeeperOnly: true,
  },
  {
    label: 'Delivery Orders',
    path: '/shopkeeper/delivery-orders',
    icon: <LocalShippingRoundedIcon />,
    shopkeeperOnly: true,
  },
  {
    label: 'Delivery Person Orders',
    path: '/operations/delivery-person-orders',
    icon: <TwoWheelerRoundedIcon />,
    roles: ['owner'],
  },
  {
    label: 'Branch Transfer',
    path: '/shopkeeper/branch-transfers',
    icon: <SyncAltRoundedIcon />,
    shopkeeperOnly: true,
  },
  {
    label: 'Services',
    path: '/services',
    icon: <LocalLaundryServiceRoundedIcon />,
  },
  {
    label: 'Garments',
    path: '/garments',
    icon: <IronRoundedIcon />,
    hiddenForRoles: ['shopkeeper', 'owner'],
  },
  {
    label: 'Payments',
    path: '/payments',
    icon: <PaymentsRoundedIcon />,
  },
  {
    label: 'Delivery',
    path: '/delivery/tasks',
    icon: <LocalShippingRoundedIcon />,
    roles: ['delivery_person'],
  },
  {
    label: 'Reports',
    path: '/reports',
    icon: <AssessmentRoundedIcon />,
  },
  {
    label: 'Settings',
    path: '/settings',
    icon: <SettingsRoundedIcon />,
  },
];

const dashboardPathForRole = (role: string | undefined) => {
  if (role === 'operations_manager') return '/operations';
  if (role === 'delivery_person') return '/delivery/tasks';
  return '/';
};

export default function MainLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopExpanded, setDesktopExpanded] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { employee, signOut } = useAuth();

  const isOperationsManager = employee?.role === 'operations_manager';
  const currentRole = (employee?.role ?? '') as AppRole | '';

  const isOperationsNewOrderRoute = location.pathname === '/operations/orders/new';
  const isOperationsEditOrderRoute = /^\/operations\/orders\/[^/]+\/edit$/.test(location.pathname);
  const isOperationsPhoneOrderRoute =
    isOperationsManager && (isOperationsNewOrderRoute || isOperationsEditOrderRoute);

  const isFullWidthShopkeeperRoute =
    location.pathname === '/shopkeeper/orders/new' ||
    /^\/shopkeeper\/orders\/[^/]+\/edit$/.test(location.pathname) ||
    isOperationsNewOrderRoute ||
    isOperationsEditOrderRoute ||
    location.pathname === '/shopkeeper/new-order-fab-preview' ||
    location.pathname === '/shopkeeper/branch-transfers';

  const isInProcessRoute =
    location.pathname.startsWith('/shopkeeper/in-process') ||
    location.pathname.startsWith('/shopkeeper/ready-orders') ||
    location.pathname.startsWith('/shopkeeper/delivery-orders');

  const isWideShopkeeperRoute =
    isFullWidthShopkeeperRoute ||
    isInProcessRoute;

  const hideGlobalSidebar = isOperationsManager;

  const handleDrawerToggle = () => {
    setMobileOpen((previousValue) => !previousValue);
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const identityName = employee?.employee_name ?? 'Signed in user';
  const identityRole = employee?.role
    ? employee.role.replaceAll('_', ' ')
    : 'Authenticated';
  const identityBranch = employee?.branch_name ?? 'T-Nagar';

  const navigateTo = (path: string) => {
    navigate(path);
    setMobileOpen(false);
  };

  const isShopkeeper = employee?.role === 'shopkeeper';
  const dashboardPath = dashboardPathForRole(employee?.role);
  const dashboardHomePaths = new Set([dashboardPath, '/']);
  if (employee?.role === 'shopkeeper') dashboardHomePaths.add('/customers');
  const showBackToDashboard =
    Boolean(employee) &&
    !dashboardHomePaths.has(location.pathname) &&
    !isOperationsNewOrderRoute;

  const incomingTransferCount = useIncomingBranchTransferCount(
    isShopkeeper ? employee?.branch_id : null,
  );

  const renderDrawerContent = (
    expanded: boolean,
    isMobile = false,
  ) => (
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflowX: 'hidden',
      }}
    >
      <Toolbar
        sx={{
          minHeight: `${TOP_BAR_HEIGHT}px !important`,
          px: expanded || isMobile ? 2.25 : 0,
          justifyContent:
            expanded || isMobile ? 'flex-start' : 'center',
          overflow: 'hidden',
        }}
      >
        {expanded || isMobile ? (
          <Box sx={{ whiteSpace: 'nowrap' }}>
            <Typography
              variant="h6"
              color="primary.main"
              sx={{
                fontWeight: 800,
                lineHeight: 1.15,
              }}
            >
              MIC Laundry
            </Typography>

            <Typography
              variant="caption"
              color="text.secondary"
            >
              Management System
            </Typography>
          </Box>
        ) : (
          <Avatar
            sx={{
              width: 40,
              height: 40,
              bgcolor: 'primary.main',
              fontWeight: 800,
              fontSize: 17,
            }}
          >
            MIC
          </Avatar>
        )}
      </Toolbar>

      <Divider />

      <List
        sx={{
          px: expanded || isMobile ? 1.25 : 0.75,
          py: 1.5,
        }}
      >
        {menuItems
          .filter(
            (item) =>
              (!item.shopkeeperOnly || isShopkeeper) &&
              (!item.hiddenForRoles ||
                !item.hiddenForRoles.includes(
                  currentRole as AppRole,
                )) &&
              (!item.roles ||
                item.roles.includes(currentRole as AppRole)),
          )
          .map((item) => {
            const itemPath =
              isShopkeeper && item.shopkeeperPath
                ? item.shopkeeperPath
                : item.path;

            const selected =
              location.pathname === itemPath ||
              (itemPath !== '/' &&
                location.pathname.startsWith(`${itemPath}/`));

            const menuButton = (
              <ListItemButton
                key={item.label}
                selected={selected}
                onClick={() => navigateTo(itemPath)}
                sx={{
                  mb: 0.5,
                  minHeight: 48,
                  px: expanded || isMobile ? 1.25 : 0,
                  justifyContent:
                    expanded || isMobile
                      ? 'flex-start'
                      : 'center',
                  borderRadius: 2,
                  color: 'text.secondary',
                  whiteSpace: 'nowrap',

                  '&.Mui-selected': {
                    bgcolor: 'primary.main',
                    color: 'primary.contrastText',

                    '& .MuiListItemIcon-root': {
                      color: 'primary.contrastText',
                    },

                    '&:hover': {
                      bgcolor: 'primary.dark',
                    },
                  },

                  '&:hover': {
                    bgcolor: 'action.hover',
                    color: 'primary.main',

                    '& .MuiListItemIcon-root': {
                      color: 'primary.main',
                    },
                  },
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth:
                      expanded || isMobile ? 42 : 0,
                    width:
                      expanded || isMobile ? 'auto' : 48,
                    justifyContent: 'center',
                    color: 'inherit',
                    transition: 'all 200ms ease-in-out',
                  }}
                >
                  {item.label === 'Branch Transfer' ? (
                    <Badge
                      color="primary"
                      badgeContent={incomingTransferCount}
                      invisible={
                        incomingTransferCount === 0
                      }
                      max={99}
                    >
                      {item.icon}
                    </Badge>
                  ) : (
                    item.icon
                  )}
                </ListItemIcon>

                <ListItemText
                  primary={item.label}
                  sx={{
                    ml: 0.25,
                    opacity:
                      expanded || isMobile ? 1 : 0,
                    width:
                      expanded || isMobile ? 'auto' : 0,
                    overflow: 'hidden',
                    transition:
                      'opacity 150ms ease-in-out',
                    pr:
                      item.label === 'Branch Transfer'
                        ? 1
                        : 0,
                  }}
                  slotProps={{
                    primary: {
                      sx: {
                        fontSize: 14,
                        fontWeight: 600,
                      },
                    },
                  }}
                />

                {item.label === 'Branch Transfer' &&
                (expanded || isMobile) ? (
                  <Badge
                    color="primary"
                    badgeContent={incomingTransferCount}
                    invisible={
                      incomingTransferCount === 0
                    }
                    max={99}
                    sx={{
                      ml: 'auto',
                      mr: 0.75,
                      '& .MuiBadge-badge': {
                        position: 'static',
                        transform: 'none',
                      },
                    }}
                  />
                ) : null}
              </ListItemButton>
            );

            if (expanded || isMobile) {
              return menuButton;
            }

            return (
              <Tooltip
                key={item.label}
                title={item.label}
                placement="right"
                arrow
              >
                {menuButton}
              </Tooltip>
            );
          })}
      </List>

      <Box sx={{ flexGrow: 1 }} />

      <Divider />

      <Box
        sx={{
          minHeight: 58,
          px: expanded || isMobile ? 2 : 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            expanded || isMobile
              ? 'flex-start'
              : 'center',
          overflow: 'hidden',
        }}
      >
        {expanded || isMobile ? (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ whiteSpace: 'nowrap' }}
          >
            MIC Software Development
          </Typography>
        ) : (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ fontWeight: 800 }}
          >
            MIC
          </Typography>
        )}
      </Box>
    </Box>
  );

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        overflowX: 'hidden',
      }}
    >
      <CssBaseline />

      {!isOperationsManager ? (
        <AppBar
          position="fixed"
          elevation={0}
          sx={{
            left: {
              xs: 0,
              md: `${COLLAPSED_DRAWER_WIDTH}px`,
            },
            width: {
              xs: '100%',
              md: `calc(100% - ${COLLAPSED_DRAWER_WIDTH}px)`,
            },
            height: TOP_BAR_HEIGHT,
            bgcolor: 'background.paper',
            color: 'text.primary',
            borderBottom: '1px solid',
            borderColor: 'divider',
            zIndex: (theme) => theme.zIndex.drawer - 1,
          }}
        >
          <Toolbar
            sx={{
              minHeight: `${TOP_BAR_HEIGHT}px !important`,
              px: {
                xs: 1.5,
                md: 2,
              },
            }}
          >
            <IconButton
              edge="start"
              onClick={handleDrawerToggle}
              sx={{
                mr: 1.5,
                display: {
                  xs: 'inline-flex',
                  md: 'none',
                },
              }}
            >
              <MenuRoundedIcon />
            </IconButton>

            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 700,
                  lineHeight: 1.2,
                }}
              >
                Dashboard
              </Typography>

              <Typography
                variant="body2"
                color="text.secondary"
                noWrap
              >
                Welcome to MIC Laundry Management System
              </Typography>
            </Box>

            <HeaderUserMenu
              displayName={identityName}
              roleLabel={identityRole}
              branchLabel={identityBranch}
              onLogout={handleLogout}
            />
          </Toolbar>
        </AppBar>
      ) : null}

      {/* Mobile sidebar */}
      {!hideGlobalSidebar ? (
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={handleDrawerToggle}
          ModalProps={{ keepMounted: true }}
          sx={{
            display: {
              xs: 'block',
              md: 'none',
            },

            '& .MuiDrawer-paper': {
              width: MOBILE_DRAWER_WIDTH,
              boxSizing: 'border-box',
            },
          }}
        >
          {renderDrawerContent(true, true)}
        </Drawer>
      ) : null}

      {/* Desktop hover sidebar */}
      {!hideGlobalSidebar ? (
        <Drawer
          variant="permanent"
          open
          onMouseEnter={() => setDesktopExpanded(true)}
          onMouseLeave={() => setDesktopExpanded(false)}
          sx={{
            display: {
              xs: 'none',
              md: 'block',
            },

            width: COLLAPSED_DRAWER_WIDTH,
            flexShrink: 0,

            '& .MuiDrawer-paper': {
              width: desktopExpanded
                ? EXPANDED_DRAWER_WIDTH
                : COLLAPSED_DRAWER_WIDTH,

              boxSizing: 'border-box',
              overflowX: 'hidden',
              borderRight: '1px solid',
              borderColor: 'divider',
              bgcolor: 'background.paper',
              transition: 'width 200ms ease-in-out',
              zIndex: (theme) => theme.zIndex.drawer + 1,
            },
          }}
        >
          {renderDrawerContent(desktopExpanded)}
        </Drawer>
      ) : null}

      <Box
        component="main"
        sx={
          isFullWidthShopkeeperRoute
            ? {
                position: 'fixed',
                top: isOperationsPhoneOrderRoute
                  ? { xs: 0, md: `${TOP_BAR_HEIGHT}px` }
                  : `${TOP_BAR_HEIGHT}px`,
                right: 0,
                bottom: 0,
                left: {
                  xs: 0,
                  md: isOperationsNewOrderRoute ? 0 : `${COLLAPSED_DRAWER_WIDTH}px`,
                },
                width: 'auto',
                minWidth: 0,
                m: 0,
                p: 0,
                boxSizing: 'border-box',
                overflow: 'hidden',
                bgcolor: 'background.default',
              }
            : {
                ml: isInProcessRoute
                  ? 0
                  : {
                      xs: 0,
                      md: hideGlobalSidebar
                        ? 0
                        : `${COLLAPSED_DRAWER_WIDTH}px`,
                    },

                width: isInProcessRoute
                  ? '100%'
                  : {
                      xs: '100%',
                      md: hideGlobalSidebar
                        ? '100%'
                        : `calc(100% - ${COLLAPSED_DRAWER_WIDTH}px)`,
                    },

                minHeight: '100vh',
                minWidth: 0,
                boxSizing: 'border-box',
                overflowX: 'hidden',
                bgcolor: 'background.default',

                pt: isOperationsManager
                  ? 0
                  : isInProcessRoute
                    ? {
                        xs: `${TOP_BAR_HEIGHT}px`,
                        md: `calc(${TOP_BAR_HEIGHT}px + 8px)`,
                      }
                    : `${TOP_BAR_HEIGHT}px`,

                px: isOperationsManager
                  ? 0
                  : isInProcessRoute
                    ? {
                        xs: 1.5,
                        md: 0,
                      }
                    : {
                        xs: 2,
                        md: hideGlobalSidebar ? 2 : 3,
                      },

                pl: isInProcessRoute
                  ? {
                      xs: 1.5,
                      md: hideGlobalSidebar
                        ? 1.5
                        : `calc(${COLLAPSED_DRAWER_WIDTH}px + 12px)`,
                    }
                  : undefined,

                pr: isInProcessRoute
                  ? {
                      xs: 1.5,
                      md: 2,
                    }
                  : undefined,

                pb: { xs: 2, md: 3 },
              }
        }
      >
        <Box
          sx={
            isFullWidthShopkeeperRoute
              ? {
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  maxWidth: 'none',
                  minWidth: 0,
                  m: 0,
                  p: 0,
                  overflow: 'hidden',
                  boxSizing: 'border-box',
                }
              : isWideShopkeeperRoute
                ? {
                    width: '100%',
                    maxWidth: 'none',
                    minWidth: 0,
                    m: 0,
                    p: 0,
                    boxSizing: 'border-box',
                  }
                : {
                    width: '100%',
                    maxWidth: 1600,
                    mx: 'auto',
                  }
          }
        >
          {showBackToDashboard && !isFullWidthShopkeeperRoute ? (
            <Button
              variant="text"
              size="small"
              startIcon={<ArrowBackRoundedIcon />}
              onClick={() => navigate(dashboardPath)}
              sx={{
                mb: 1.5,
                alignSelf: 'flex-start',
                fontWeight: 800,
                textTransform: 'none',
              }}
            >
              Back to Dashboard
            </Button>
          ) : null}
          <Outlet />
        </Box>
      </Box>
    </Box>
  );
}
