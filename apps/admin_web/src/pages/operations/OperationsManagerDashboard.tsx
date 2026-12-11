import { useFranchiseOrders } from './useFranchiseOrders';
import { useUpcomingDeliveries } from './useUpcomingDeliveries';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Drawer, Typography, useMediaQuery, useTheme } from '@mui/material';
import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import FactoryRoundedIcon from '@mui/icons-material/FactoryRounded';
import LocalLaundryServiceRoundedIcon from '@mui/icons-material/LocalLaundryServiceRounded';
import IronRoundedIcon from '@mui/icons-material/IronRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import StorefrontRoundedIcon from '@mui/icons-material/StorefrontRounded';
import EventRoundedIcon from '@mui/icons-material/EventRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { useAuth } from '../../auth/AuthProvider';
import type { ActiveOrder } from '../../types/operations';
import type { OperationsDashboardFilterState } from './components/OperationsFilterToolbar';
import OperationsDashboardHeader from './components/OperationsDashboardHeader';
import OperationsDeliveryTabsPanel from './components/OperationsDeliveryTabsPanel';
import OperationsFilterToolbar from './components/OperationsFilterToolbar';
import OperationsGlobalOrderSearch from './components/OperationsGlobalOrderSearch';
import OperationsKpiCard from './components/OperationsKpiCard';
import OperationsPreviewSection from './components/OperationsPreviewSection';
import OperationsSidebar from './components/OperationsSidebar';
import { compareOperationalOrders } from './components/operationsOrderPriority';
import { buildOperationsQueuePath } from './operationsQueueRoutes';
import {
  filterOperationsDashboardOrders,
  isInMainBranchProcess,
  isReceived,
  isReady,
  isWaitingForIroning,
  isWaitingForWashing,
} from './operationsQueueUtils';
import { useOperationsDashboardData } from './useOperationsDashboardData';
import type {
  OperationsDashboardSectionKey,
  OperationsKpi,
  OperationsPreviewColumn,
  OperationsPreviewSectionConfig,
} from './operationsDashboardTypes';

const byOperationalPriority = (a: ActiveOrder, b: ActiveOrder) => {
  return compareOperationalOrders(a, b);
};

const receivedColumns: OperationsPreviewColumn[] = [
  { key: 'order', label: 'Order ID', minWidth: 124 },
  { key: 'customer', label: 'Customer', minWidth: 164 },
  { key: 'fromBranch', label: 'From Branch', minWidth: 144 },
  { key: 'service', label: 'Service', minWidth: 110 },
  { key: 'items', label: 'Items', align: 'right', minWidth: 88 },
  { key: 'receivedAt', label: 'Recv Time', minWidth: 132 },
];

const inProcessColumns: OperationsPreviewColumn[] = [
  { key: 'order', label: 'Order ID', minWidth: 124 },
  { key: 'customer', label: 'Customer', minWidth: 164 },
  { key: 'service', label: 'Service', minWidth: 110 },
  { key: 'currentStage', label: 'Current Stage', minWidth: 144 },
  { key: 'staff', label: 'Staff', minWidth: 140 },
  { key: 'time', label: 'Time', minWidth: 92 },
  { key: 'action', label: 'Action', minWidth: 92 },
];

const waitingColumns: OperationsPreviewColumn[] = [
  { key: 'order', label: 'Order ID', minWidth: 124 },
  { key: 'customer', label: 'Customer', minWidth: 164 },
  { key: 'summary', label: 'Customer / Branch / Service', minWidth: 192 },
  { key: 'items', label: 'Items', align: 'right', minWidth: 88 },
  { key: 'priority', label: 'Priority', minWidth: 104 },
  { key: 'assignAction', label: 'Action', minWidth: 92 },
];

const currentDateLabel = () =>
  new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

const defaultFilters: OperationsDashboardFilterState = {
  dateScope: 'all',
  branchId: '',
  service: '',
  stage: '',
  priority: '',
  search: '',
};

const filtersFromSearch = (params: URLSearchParams): OperationsDashboardFilterState => ({
  dateScope: params.get('dateScope') === 'today' ? 'today' : 'all',
  branchId: params.get('branchId') === 'all' ? '' : params.get('branchId') ?? '',
  service: params.get('service') ?? '',
  stage: params.get('stage') ?? '',
  priority: params.get('priority') ?? '',
  search: params.get('search') ?? '',
});

export default function OperationsManagerDashboard() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { employee, isLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isDesktopSidebar = useMediaQuery(theme.breakpoints.up('lg'));

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState<OperationsDashboardFilterState>(() => filtersFromSearch(searchParams));
  const [focusedSection, setFocusedSection] = useState<OperationsDashboardSectionKey>('received');

  useEffect(() => {
    const params = new URLSearchParams();
    if (filters.dateScope !== defaultFilters.dateScope) params.set('dateScope', filters.dateScope);
    params.set('branchId', filters.branchId || 'all');
    if (filters.service) params.set('service', filters.service);
    if (filters.stage) params.set('stage', filters.stage);
    if (filters.priority) params.set('priority', filters.priority);
    if (filters.search) params.set('search', filters.search);
    if (params.toString() !== searchParams.toString()) {
      void setSearchParams(params, { replace: true });
    }
  }, [filters, searchParams, setSearchParams]);

  const dashboardBranchId = filters.branchId || undefined;
  const dashboardEnabled = Boolean(employee?.branch_id);

  const dashboard = useOperationsDashboardData(
    dashboardBranchId,
    dashboardEnabled && employee?.role === 'operations_manager',
    { mode: 'dashboard', filters },
  );

  const filteredOrders = useMemo(() => {
    return filterOperationsDashboardOrders(dashboard.orders, filters);
  }, [dashboard.orders, filters]);
  const franchise = useFranchiseOrders(0, 0, dashboard.lastUpdatedAt);
  const upcoming = useUpcomingDeliveries(filters, 0, 0, dashboard.lastUpdatedAt);
  const initialLoading = dashboard.loading && dashboard.orders.length === 0;

  if (import.meta.env.DEV) {
    console.debug('[operations] dashboard row pipeline', {
      returnedRows: dashboard.orders.length,
      filteredRows: filteredOrders.length,
      todayFilter: filters.dateScope,
      branchFilter: filters.branchId || 'all',
      serviceFilter: filters.service || 'all',
        sample: dashboard.orders.slice(0, 5).map((order) => ({
          order_number: order.order_number,
          branch_name: order.branch_name,
          confirmed_at: order.confirmed_at ?? null,
          created_at: order.created_at ?? null,
          current_stage: order.current_stage ?? null,
          current_stage_name: order.current_stage_name ?? null,
          stage_started_at: order.stage_started_at ?? null,
          transfer_status: order.transfer_status ?? null,
          service_name: order.service_name ?? null,
        })),
    });
  }

  const queues = useMemo(() => {
    const orders = [...filteredOrders].sort(byOperationalPriority);
    return {
      received: orders.filter(isReceived),
      inProcess: orders.filter(isInMainBranchProcess),
      waitingWashing: orders.filter(isWaitingForWashing),
      waitingIroning: orders.filter(isWaitingForIroning),
      ready: orders.filter(isReady),
      delayed: orders.filter((order) => order.is_delayed),
    };
  }, [filteredOrders]);

  const kpis = useMemo<OperationsKpi[]>(
    () => [
      {
        key: 'received',
        label: 'Received',
        count: dashboard.summary?.received ?? queues.received.length,
        supportingLabel: 'Orders newly received for processing',
        icon: AssignmentTurnedInRoundedIcon,
        tone: 'primary',
      },
      {
        key: 'inProcess',
        label: 'In Process',
        count: dashboard.summary?.inProcess ?? queues.inProcess.length,
        supportingLabel: 'Orders actively moving through production',
        icon: FactoryRoundedIcon,
        tone: 'info',
      },
      {
        key: 'waitingWashing',
        label: 'Waiting for Washing',
        count: dashboard.summary?.waitingWashing ?? queues.waitingWashing.length,
        supportingLabel: 'Waiting queue from live operations data',
        icon: LocalLaundryServiceRoundedIcon,
        tone: 'warning',
      },
      {
        key: 'waitingIroning',
        label: 'Waiting for Ironing',
        count: dashboard.summary?.waitingIroning ?? queues.waitingIroning.length,
        supportingLabel: 'Waiting queue from live operations data',
        icon: IronRoundedIcon,
        tone: 'warning',
      },
      {
        key: 'ready',
        label: 'Ready for Delivery',
        count: dashboard.summary?.ready ?? queues.ready.length,
        supportingLabel: 'Completed processing, ready for handover',
        icon: Inventory2RoundedIcon,
        tone: 'success',
      },
      {
        key: 'delayed',
        label: 'Delayed Orders',
        count: dashboard.summary?.delayed ?? queues.delayed.length,
        supportingLabel: 'Warning category based on delivery due date',
        icon: WarningAmberRoundedIcon,
        tone: 'error',
      },
    ],
    [dashboard.summary, queues],
  );

  const stageOptions = useMemo(
    () =>
      Array.from(new Set(dashboard.stages.map((stage) => stage.stage_name).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [dashboard.stages],
  );

  const sections = useMemo<OperationsPreviewSectionConfig[]>(
    () => [
      {
        key: 'received',
        title: 'Received',
        subtitle: "Today's live queue of orders confirmed as received and ready for production movement.",
        count: dashboard.summary?.received ?? queues.received.length,
        rows: queues.received,
        columns: receivedColumns,
      },
      {
        key: 'inProcess',
        title: 'In Process',
        subtitle: 'Orders currently active in washing, ironing, quality check, packing, or related stages.',
        count: dashboard.summary?.inProcess ?? queues.inProcess.length,
        rows: queues.inProcess,
        columns: inProcessColumns,
      },
      {
        key: 'waitingWashing',
        title: 'Waiting for Washing',
        subtitle: 'Orders explicitly marked by the backend as waiting for washing.',
        count: dashboard.summary?.waitingWashing ?? queues.waitingWashing.length,
        rows: queues.waitingWashing,
        columns: waitingColumns,
      },
      {
        key: 'waitingIroning',
        title: 'Waiting for Ironing',
        subtitle: 'Orders explicitly marked by the backend as waiting for ironing.',
        count: dashboard.summary?.waitingIroning ?? queues.waitingIroning.length,
        rows: queues.waitingIroning,
        columns: waitingColumns,
      },
    ],
    [dashboard.summary, queues],
  );

  const handleFilterChange = (patch: Partial<OperationsDashboardFilterState>) => {
    setFilters((current) => ({ ...current, ...patch }));
  };

  const openQueue = (queueKey: Parameters<typeof buildOperationsQueuePath>[0]) => {
    navigate(buildOperationsQueuePath(queueKey, filters));
  };

  const resetFilters = () =>
    setFilters(defaultFilters);
  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  if (isLoading) {
    return (
      <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!employee) {
    return (
      <Alert severity="info">
        Sign in with an Owner, Admin, or Operations Manager account to view operations data.
      </Alert>
    );
  }

  return (
    <Box sx={{ width: '100%', minWidth: 0, position: 'relative' }}>
      {!isDesktopSidebar ? (
        <Drawer
          variant="temporary"
          open={mobileSidebarOpen}
          onClose={() => setMobileSidebarOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            '& .MuiDrawer-paper': {
              width: 248,
              boxSizing: 'border-box',
            },
          }}
        >
          <OperationsSidebar
            employeeName={employee.employee_name}
            employeeRole={employee.role}
            employeeBranchName={employee.branch_name}
          />
        </Drawer>
      ) : null}

      {isDesktopSidebar ? (
        <Box
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            width: 248,
            height: '100vh',
            zIndex: (theme) => theme.zIndex.appBar - 1,
          }}
        >
          <OperationsSidebar
            employeeName={employee.employee_name}
            employeeRole={employee.role}
            employeeBranchName={employee.branch_name}
          />
        </Box>
      ) : null}

      <Box
        sx={{
          minWidth: 0,
          pl: {
            xs: 0,
            lg: '248px',
          },
        }}
      >
        <OperationsDashboardHeader
          currentDateLabel={currentDateLabel()}
          employeeName={employee.employee_name}
          employeeRole={employee.role}
          employeeBranchName={employee.branch_name ?? ''}
          refreshing={dashboard.loading}
          onRefresh={() => {
            void dashboard.refetch();
          }}
          onLogout={() => {
            void handleLogout();
          }}
          onOpenNavigation={() => setMobileSidebarOpen(true)}
        />

        {dashboard.branchesError ? (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {dashboard.branchesError}
          </Alert>
        ) : null}

        {dashboard.alertsError ? (
          <Alert
            severity="warning"
            sx={{ mb: 2 }}
            action={
              <Button color="inherit" size="small" onClick={() => void dashboard.refetch()}>
                Retry
              </Button>
            }
          >
            {dashboard.alertsError}
          </Alert>
        ) : null}

        {dashboard.error ? (
          <Alert
            severity="error"
            sx={{ mb: 2 }}
            action={
              <Button color="inherit" size="small" onClick={() => void dashboard.refetch()}>
                Retry
              </Button>
            }
          >
            {dashboard.error}
          </Alert>
        ) : null}

        <OperationsGlobalOrderSearch />

        <OperationsFilterToolbar
          {...filters}
          branchId={filters.branchId}
          branches={dashboard.branches}
          services={dashboard.services}
          loadingBranches={dashboard.branchesLoading}
          loadingServices={dashboard.servicesLoading}
          servicesError={dashboard.servicesError}
          stageOptions={stageOptions}
          priorityOptions={['normal', 'high', 'urgent']}
          onChange={handleFilterChange}
          onReset={resetFilters}
        />

        <Box
          sx={{
            mt: 2,
            display: 'grid',
            gap: 1.25,
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, minmax(0, 1fr))',
              md: 'repeat(3, minmax(0, 1fr))',
              lg: 'repeat(4, minmax(0, 1fr))',
            },
            alignItems: 'stretch',
          }}
        >
          {kpis.map((kpi) => (
            <OperationsKpiCard
              key={kpi.key}
              label={kpi.label}
              count={kpi.count}
              supportingLabel={kpi.supportingLabel}
              icon={kpi.icon}
              tone={kpi.tone}
              loading={initialLoading}
              selected={focusedSection === kpi.key}
              onClick={() => {
                setFocusedSection(kpi.key);
                openQueue(kpi.key === 'received'
                  ? 'received'
                  : kpi.key === 'inProcess'
                    ? 'in-process'
                    : kpi.key === 'waitingWashing'
                      ? 'waiting-washing'
                      : kpi.key === 'waitingIroning'
                        ? 'waiting-ironing'
                        : kpi.key === 'ready'
                          ? 'ready'
                          : 'delayed');
              }}
            />
          ))}
          <OperationsKpiCard label="Franchise Orders" icon={StorefrontRoundedIcon} tone="info"
            count={franchise.data?.count} loading={!franchise.data && !franchise.error}
            supportingLabel={franchise.error ? "Count unavailable · Open orders" : "KB franchise · Unfinished orders"}
            onClick={()=>navigate("/operations/franchise-orders")} />
          <OperationsKpiCard label="Tomorrow Delivery Orders" icon={EventRoundedIcon} tone="primary"
            count={upcoming.data?.count} loading={!upcoming.data && !upcoming.error}
            supportingLabel={upcoming.error ? 'Count unavailable · Open worklist' : 'Due today or in the next two days'}
            onClick={()=>navigate('/operations/tomorrow-deliveries?' + searchParams.toString())}
          />
        </Box>

        <Box
          sx={{
            mt: 2.25,
            display: 'grid',
            gap: 2,
            gridTemplateColumns: {
              xs: '1fr',
              lg: 'repeat(2, minmax(0, 1fr))',
            },
            alignItems: 'stretch',
          }}
        >
          <OperationsPreviewSection
            title={sections[0].title}
            subtitle={sections[0].subtitle}
            count={sections[0].count}
            rows={sections[0].rows}
            columns={sections[0].columns}
            loading={initialLoading}
            maxRows={8}
            actionLabel="View All"
            actionTooltip="Open the full queue list"
            summaryLabel="Today"
            onClick={() => openQueue('received')}
          />

          <OperationsPreviewSection
            title="In Process"
            subtitle={sections[1].subtitle}
            count={sections[1].count}
            rows={sections[1].rows}
            columns={sections[1].columns}
            loading={initialLoading}
            maxRows={8}
            actionLabel="View All"
            actionTooltip="Open the full queue list"
            summaryLabel={`${sections[1].count} active`}
            onClick={() => openQueue('in-process')}
          />
        </Box>

        <Box
          sx={{
            mt: 2,
            display: 'grid',
            gap: 2,
            gridTemplateColumns: {
              xs: '1fr',
              lg: 'repeat(3, minmax(0, 1fr))',
            },
            alignItems: 'stretch',
          }}
        >
          <OperationsPreviewSection
            title={`${sections[2].title} (${sections[2].count})`}
            subtitle={sections[2].subtitle}
            count={sections[2].count}
            rows={sections[2].rows}
            columns={sections[2].columns}
            loading={initialLoading}
            maxRows={5}
            actionLabel="View All"
            actionTooltip="Open the full queue list"
            summaryLabel={`${sections[2].count} total`}
            onClick={() => openQueue('waiting-washing')}
          />

          <OperationsPreviewSection
            title={`${sections[3].title} (${sections[3].count})`}
            subtitle={sections[3].subtitle}
            count={sections[3].count}
            rows={sections[3].rows}
            columns={sections[3].columns}
            loading={initialLoading}
            maxRows={5}
            actionLabel="View All"
            actionTooltip="Open the full queue list"
            summaryLabel={`${sections[3].count} total`}
            onClick={() => openQueue('waiting-ironing')}
          />

          <OperationsDeliveryTabsPanel rows={queues.ready} loading={initialLoading} onClick={() => openQueue('ready')} />
        </Box>

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
          Service, transfer, and delivery metadata are sourced from the operations view.
        </Typography>
      </Box>
    </Box>
  );
}
