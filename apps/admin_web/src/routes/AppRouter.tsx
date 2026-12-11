import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Typography, useMediaQuery, useTheme } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';

import { useAuth } from '../auth/AuthProvider';
import { ProtectedRoute, RoleRoute } from '../auth/RouteGuards';
import { ForgotPasswordPage, InactiveAccountPage, LoginPage, ResetPasswordPage, UnauthorizedPage } from '../pages/auth/AuthPages';
import MainLayout from '../layouts/MainLayout';
import NewOrderFabProduction from '../pages/shopkeeper/NewOrderFabProduction';
import { ShopkeeperNewOrderProvider, useShopkeeperNewOrder } from '../pages/shopkeeper/context/ShopkeeperNewOrderProvider';
import NewOrderFabUI from '../pages/shopkeeper/NewOrderFabUI';

const FranchiseOrdersPage = lazy(() => import('../pages/operations/FranchiseOrdersPage'));
const TomorrowDeliveryOrdersPage = lazy(() => import('../pages/operations/TomorrowDeliveryOrdersPage'));
const DeliveryPersonOrdersPage = lazy(() => import('../pages/operations/DeliveryPersonOrdersPage'));
const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const CustomersPage = lazy(() => import('../pages/CustomersPage'));
const OrdersPage = lazy(() => import('../pages/OrdersPage'));
const EmployeeManagementPage = lazy(() => import('../pages/employees/EmployeeManagementPage'));
const InProcessAdvancedSearchPage = lazy(() => import('../pages/shopkeeper/in-process/InProcessAdvancedSearchPage'));
const InProcessPage = lazy(() => import('../pages/shopkeeper/in-process/InProcessPage'));
const BranchTransfersPage = lazy(() => import('../pages/shopkeeper/branch-transfers/BranchTransfersPage'));
const OperationsMyDraftOrdersPage = lazy(() => import('../pages/operations/OperationsMyDraftOrdersPage'));
const OperationsPaymentReportsPage = lazy(() => import('../pages/operations/OperationsPaymentReportsPage'));
const OwnerReportsPage = lazy(() => import('../pages/owner/OwnerReportsPage'));
const OperationsQueuePage = lazy(() => import('../pages/operations/OperationsQueuePage'));
const ShopkeeperOrderSearchPage = lazy(() => import('../pages/shopkeeper/ShopkeeperOrderSearchPage'));
const ShopkeeperDashboardLegacy = lazy(() => import('../pages/shopkeeper/ShopkeeperDashboardLegacy'));
const LegacyNewOrderPage = lazy(() => import('../pages/shopkeeper/LegacyNewOrderPage'));
const StagingIntegrationTestPage = lazy(() => import('../features/stagingIntegrationTest/StagingIntegrationTestPage'));
const DeliveryTasksPage = lazy(() => import('../pages/delivery/DeliveryTasksPage'));
const DeliveryTaskDetailsPage = lazy(() => import('../pages/delivery/DeliveryTaskDetailsPage'));
const DeliveryScannerPage = lazy(() => import('../pages/delivery/DeliveryScannerPage'));
const DeliveryScanResultPage = lazy(() => import('../pages/delivery/DeliveryScanResultPage'));
const DeliveryPickupConfirmedPage = lazy(() => import('../pages/delivery/DeliveryPickupConfirmedPage'));
const DeliveryInTransitPage = lazy(() => import('../pages/delivery/DeliveryInTransitPage'));
const DeliveryConfirmationPage = lazy(() => import('../pages/delivery/DeliveryConfirmationPage'));
const DeliveryCheckPage = lazy(() => import('../pages/delivery/DeliveryCheckPage'));
const DeliveryCompletedPage = lazy(() => import('../pages/delivery/DeliveryCompletedPage'));
const DeliveryBlockedPage = lazy(() => import('../pages/delivery/DeliveryBlockedPage'));
const DeliveryProblemPage = lazy(() => import('../pages/delivery/DeliveryProblemPage'));
const DeliveryHistoryPage = lazy(() => import('../pages/delivery/DeliveryHistoryPage'));
const DeliveryProfilePage = lazy(() => import('../pages/delivery/DeliveryProfilePage'));
const DeliveryNewPickupPage = lazy(() => import('../pages/delivery/DeliveryNewPickupPage'));
const DeliveryPickupOrderCreatedPage = lazy(() => import('../pages/delivery/DeliveryPickupOrderCreatedPage'));
const DeliveryBagIdPage = lazy(() => import('../pages/delivery/DeliveryBagIdPage'));
const CustomerReceiptPage = lazy(() => import('../pages/public/CustomerReceiptPage'));
const ExpensesPage = lazy(() => import('../features/expenses/ExpensesPage'));
const OwnerProfitLossPage = lazy(() => import('../features/ownerPnl/OwnerProfitLossPage'));

const supportedRoles = new Set(['owner', 'admin', 'operations_manager', 'shopkeeper', 'delivery_person', 'washing_staff', 'ironing_staff']);
const deliveryPreviewEnabled = import.meta.env.DEV;

function RoleHome() {
  const { employee } = useAuth();

  if (employee?.role === 'operations_manager') return <DashboardPage />;
  if (employee?.role === 'shopkeeper') return <CustomersPage />;
  if (employee?.role === 'delivery_person') return <Navigate to="/delivery/tasks" replace />;

  const roleName = employee?.role?.replaceAll('_', ' ') ?? 'Staff';
  if (employee?.role && !supportedRoles.has(employee.role)) {
    return (
      <Box>
        <Typography variant="h4">Unsupported role</Typography>
        <Alert severity="warning" sx={{ mt: 2 }}>
          This account is authenticated, but the role is not recognized by the app.
        </Alert>
      </Box>
    );
  }

  return (
    <Box>
      <Typography variant="h4">{roleName} Dashboard</Typography>
      <Typography color="text.secondary">This dashboard is being prepared for your role.</Typography>
    </Box>
  );
}

function ShopkeeperOrderRoute() {
  const location = useLocation();
  const { employee } = useAuth();
  const isOperationsNewOrderRoute = location.pathname === '/operations/orders/new';
  const isOperationsOrderRoute = location.pathname.startsWith('/operations/orders/');
  const isOmPhoneViewport = useMediaQuery(useTheme().breakpoints.down('sm'));
  const dashboardPath = employee?.role === 'operations_manager' ? '/operations' : '/';
  const editor = <NewOrderFabProduction key={location.pathname} />;
  const shouldUseFullHeightBackShell =
    isOperationsNewOrderRoute ||
    isOperationsOrderRoute ||
    location.pathname === '/shopkeeper/orders/new' ||
    /^\/shopkeeper\/orders\/[^/]+\/edit$/.test(location.pathname);

  if (!shouldUseFullHeightBackShell) {
    return <ShopkeeperNewOrderProvider>{editor}</ShopkeeperNewOrderProvider>;
  }

  return (
    <ShopkeeperNewOrderProvider>
      <Box
        sx={{
          width: '100%',
          height: '100%',
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          bgcolor: '#f3f6fb',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {!((isOperationsNewOrderRoute || isOperationsOrderRoute) && isOmPhoneViewport) && <Box
          sx={{
            position: 'sticky',
            top: 0,
            zIndex: 20,
            px: { xs: 1, md: 1.25 },
            pt: { xs: 1, md: 1.25 },
            pb: 0.75,
            bgcolor: '#f3f6fb',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <ShopkeeperOrderBackButton dashboardPath={dashboardPath} />
        </Box>}
        <Box sx={{ flex: '1 1 auto', minHeight: { xs: 'auto', lg: 0 }, display: 'flex', flexDirection: 'column' }}>
          {editor}
        </Box>
      </Box>
    </ShopkeeperNewOrderProvider>
  );
}

function ShopkeeperOrderBackButton({ dashboardPath }: { dashboardPath: string }) {
  const { requestSafeLeave } = useShopkeeperNewOrder();

  return (
    <Button
      variant="contained"
      size="small"
      startIcon={<ArrowBackRoundedIcon />}
      onClick={() => requestSafeLeave(dashboardPath)}
      sx={{ fontWeight: 900, textTransform: 'none' }}
    >
      Back to Dashboard
    </Button>
  );
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}><CircularProgress /></Box>}>
        <Routes>
        <Route path="login" element={<LoginPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="unauthorized" element={<UnauthorizedPage />} />
        <Route path="inactive-account" element={<InactiveAccountPage />} />
        <Route path="receipt/:token" element={<CustomerReceiptPage />} />

        {deliveryPreviewEnabled && (
          <>
            {/* DEV ONLY: Delivery UI preview route. Must not bypass production authorization. */}
            <Route path="delivery-preview" element={<Navigate to="/delivery-preview/tasks" replace />} />
            <Route path="delivery-preview/tasks" element={<DeliveryTasksPage />} />
            <Route path="delivery-preview/tasks/:taskId" element={<DeliveryTaskDetailsPage />} />
            <Route path="delivery-preview/scan" element={<DeliveryScannerPage />} />
            <Route path="delivery-preview/scan-result/:orderId" element={<DeliveryScanResultPage />} />
            <Route path="delivery-preview/pickup-confirmed/:orderId" element={<DeliveryPickupConfirmedPage />} />
            <Route path="delivery-preview/in-transit/:orderId" element={<DeliveryInTransitPage />} />
            <Route path="delivery-preview/confirm/:orderId" element={<DeliveryConfirmationPage />} />
            <Route path="delivery-preview/check/:orderId" element={<DeliveryCheckPage />} />
            <Route path="delivery-preview/completed/:orderId" element={<DeliveryCompletedPage />} />
            <Route path="delivery-preview/blocked/:orderId" element={<DeliveryBlockedPage />} />
            <Route path="delivery-preview/problem/:orderId" element={<DeliveryProblemPage />} />
            <Route path="delivery-preview/history" element={<DeliveryHistoryPage />} />
            <Route path="delivery-preview/profile" element={<DeliveryProfilePage />} />
            <Route path="delivery-preview/new-pickup" element={<DeliveryNewPickupPage />} />
            <Route path="delivery-preview/new-pickup/success" element={<DeliveryPickupOrderCreatedPage />} />
            <Route path="delivery-preview/new-pickup/bag-id" element={<DeliveryBagIdPage />} />
          </>
        )}

        <Route element={<ProtectedRoute />}>
          <Route element={<RoleRoute roles={['delivery_person']} />}>
            <Route path="delivery" element={<Navigate to="/delivery/tasks" replace />} />
            <Route path="delivery/tasks" element={<DeliveryTasksPage />} />
            <Route path="delivery/tasks/:taskId" element={<DeliveryTaskDetailsPage />} />
            <Route path="delivery/scan" element={<DeliveryScannerPage />} />
            <Route path="delivery/scan-result/:orderId" element={<DeliveryScanResultPage />} />
            <Route path="delivery/pickup-confirmed/:orderId" element={<DeliveryPickupConfirmedPage />} />
            <Route path="delivery/in-transit/:orderId" element={<DeliveryInTransitPage />} />
            <Route path="delivery/confirm/:orderId" element={<DeliveryConfirmationPage />} />
            <Route path="delivery/check/:orderId" element={<DeliveryCheckPage />} />
            <Route path="delivery/completed/:orderId" element={<DeliveryCompletedPage />} />
            <Route path="delivery/blocked/:orderId" element={<DeliveryBlockedPage />} />
            <Route path="delivery/problem/:orderId" element={<DeliveryProblemPage />} />
            <Route path="delivery/history" element={<DeliveryHistoryPage />} />
            <Route path="delivery/profile" element={<DeliveryProfilePage />} />
            <Route path="delivery/new-pickup" element={<DeliveryNewPickupPage />} />
            <Route path="delivery/new-pickup/success" element={<DeliveryPickupOrderCreatedPage />} />
            <Route path="delivery/new-pickup/bag-id" element={<DeliveryBagIdPage />} />
          </Route>

          <Route element={<MainLayout />}>
            <Route element={<RoleRoute roles={['owner']} />}>
              <Route path="reports" element={<OwnerReportsPage />} />
              <Route path="reports/:section" element={<OwnerReportsPage />} />
            </Route>
            <Route index element={<RoleHome />} />
            <Route path="expenses" element={<ExpensesPage />} />
            <Route element={<RoleRoute roles={['operations_manager']} />}>
              <Route path="operations" element={<DashboardPage />} />
            </Route>
            <Route element={<RoleRoute roles={['owner']} />}>
              <Route path="owner/pnl" element={<OwnerProfitLossPage />} />
              <Route path="owner/expenses" element={<ExpensesPage />} />
            </Route>
            <Route element={<RoleRoute roles={['owner', 'admin']} />}>
              <Route path="employees" element={<EmployeeManagementPage />} />
            </Route>
            <Route path="shopkeeper/in-process/advanced-search" element={<InProcessAdvancedSearchPage />} />
            <Route path="shopkeeper/in-process" element={<InProcessPage />} />
            <Route
              path="shopkeeper/ready-orders"
              element={(
                <InProcessPage
                  title="Ready Orders"
                  subtitle="Service orders ready for Shopkeeper handover"
                  presetStage="ready"
                />
              )}
            />
            <Route
              path="shopkeeper/delivery-orders"
              element={(
                <InProcessPage
                  title="Delivery Orders"
                  subtitle="Delivered service orders and completed handovers"
                  presetStage="delivered"
                  includeHistoricalByDefault
                />
              )}
            />
            <Route path="shopkeeper/branch-transfers" element={<BranchTransfersPage />} />
            <Route path="shopkeeper/orders/new" element={<ShopkeeperOrderRoute />} />
            <Route path="shopkeeper/orders/:batchId/edit" element={<ShopkeeperOrderRoute />} />
            <Route element={<RoleRoute roles={['shopkeeper', 'operations_manager', 'admin']} />}>
              <Route path="operations/orders/:batchId/edit" element={<ShopkeeperOrderRoute />} />
            </Route>
            <Route element={<RoleRoute roles={['operations_manager', 'owner']} />}>
              <Route path="operations/delivery-person-orders" element={<DeliveryPersonOrdersPage />} />
            </Route>
            <Route element={<RoleRoute roles={['operations_manager']} />}>
              <Route path="operations/orders/new" element={<ShopkeeperOrderRoute />} />
              <Route path="operations/drafts" element={<OperationsMyDraftOrdersPage />} />
              <Route path="operations/franchise-orders" element={<FranchiseOrdersPage />} />
              <Route path="operations/tomorrow-deliveries" element={<TomorrowDeliveryOrdersPage />} />
              <Route path="operations/payment-reports" element={<OperationsPaymentReportsPage />} />
              <Route path="operations/payment-management" element={<Navigate to="/operations/payment-reports" replace />} />
              <Route path="operations/branch-transfers" element={<BranchTransfersPage />} />
              <Route
                path="operations/queue/in-process"
                element={(
                  <InProcessPage
                    title="In Process"
                    subtitle="All authorized branch orders that are not yet delivered"
                    scope="operations"
                  />
                )}
              />
            </Route>
            <Route path="shopkeeper/order-search" element={<ShopkeeperOrderSearchPage />} />
            <Route path="operations/queue/:queueKey" element={<OperationsQueuePage />} />
            <Route path="shopkeeper/new-order-fab-preview" element={<NewOrderFabUI />} />
            <Route path="staging-integration-test" element={<StagingIntegrationTestPage />} />
            <Route path="customers" element={<CustomersPage />} />
            <Route path="orders" element={<OrdersPage />} />
          </Route>

          <Route path="shopkeeper/legacy-dashboard" element={<ShopkeeperDashboardLegacy />} />
          <Route path="shopkeeper/legacy-orders/new" element={<LegacyNewOrderPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
