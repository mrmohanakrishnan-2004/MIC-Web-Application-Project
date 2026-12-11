import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Snackbar,
  Divider,
  CircularProgress,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import CancelRoundedIcon from '@mui/icons-material/CancelRounded';
import MoveToInboxRoundedIcon from '@mui/icons-material/MoveToInboxRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import PaymentRoundedIcon from '@mui/icons-material/PaymentRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';

import { useAuth } from '../../../auth/AuthProvider';
import { supabase } from '../../../lib/supabase';
import {
  approveBranchTransfer,
  cancelBranchTransfer,
  changeBranchTransferDestination,
  dispatchBranchTransfer,
  fetchInProcessBranches,
  fetchOrderBatchForEdit,
  receiveBranchTransfer,
  IN_PROCESS_REFRESH_EVENT,
  BRANCH_TRANSFER_REFRESH_EVENT,
} from '../in-process/inProcessService';
import type { BranchFilterOption } from '../in-process/inProcessTypes';
import type { InProcessBatch } from '../in-process/inProcessTypes';
import TagGarmentsDialog from '../tagging/TagGarmentsDialog';
import DeliverOrderDialog from '../in-process/DeliverOrderDialog';
import { formatCurrency, formatLabel, isShopkeeperDeliveryEligible } from '../in-process/formatters';
import { createPaymentClientRequestId, getOrderBatchPaymentSummary, recordOrderBatchPayment } from '../payment/paymentApi';
import { getPaymentErrorMessage } from '../payment/paymentErrors';
import type { PaymentBatchSummary, PaymentMethod } from '../payment/paymentTypes';

type BranchTransferStatus = 'requested' | 'awaiting_dispatch' | 'in_transit' | 'received' | 'cancelled' | string;
type BranchTransferMenuAction = 'view' | 'approve' | 'reject' | 'dispatch' | 'receive' | 'change_destination';

type BranchTransferRow = {
  handoverId: string;
  orderBatchId: string;
  orderId: string | null;
  batchNumber: string | null;
  orderNumbers: string[];
  totalPieces: number | null;
  batchStatus: string | null;
  customerName: string;
  customerMobile: string;
  batchBranchId: string | null;
  batchBranchCode: string | null;
  batchBranchName: string | null;
  fromBranchId: string | null;
  fromBranchCode: string | null;
  fromBranchName: string | null;
  toBranchId: string | null;
  toBranchCode: string | null;
  toBranchName: string | null;
  transferStatus: BranchTransferStatus;
  transferType: string | null;
  requestedAt: string | null;
  approvedAt: string | null;
  handedOverAt: string | null;
  acknowledgedAt: string | null;
  cancelledAt: string | null;
  transferReason: string | null;
  garmentCount: number | null;
  expectedGarmentCount: number | null;
  mismatchQuantity: number;
  hasMissingGarment: boolean;
  notes: string | null;
  createdAt: string;
};

type TransferTab = 'incoming' | 'outgoing' | 'in_transit' | 'completed' | 'rejected';

type TransferActionDialogState = {
  open: boolean;
  row: BranchTransferRow | null;
  mode: Exclude<BranchTransferMenuAction, 'view'> | null;
  garmentCount: string;
  notes: string;
  destinationBranchId: string;
};

type TransferMenuState = {
  anchorEl: HTMLElement | null;
  row: BranchTransferRow | null;
};

type TransferPaymentDialogState = {
  open: boolean;
  amount: string;
  method: PaymentMethod;
  reference: string;
  notes: string;
  summary: PaymentBatchSummary | null;
  loading: boolean;
  submitting: boolean;
  error: string;
};

const initialPaymentDialogState = (): TransferPaymentDialogState => ({
  open: false,
  amount: '',
  method: 'cash',
  reference: '',
  notes: '',
  summary: null,
  loading: false,
  submitting: false,
  error: '',
});

const toTagBatch = (row: BranchTransferRow): InProcessBatch => ({
  orderBatchId: row.orderBatchId,
  placedAt: row.createdAt,
  orderDate: row.createdAt.slice(0, 10),
  bagCount: 1,
  createdByEmployeeName: null,
  createdByEmployeeCode: null,
  createdByEmployeeRole: null,
  editCount: 0,
  lastEditedAt: null,
  lastEditedByName: null,
  lastEditedByCode: null,
  lastEditedByRole: null,
  customerName: row.customerName,
  customerMobile: row.customerMobile,
  customerAddress: '',
  branchId: row.batchBranchId ?? row.fromBranchId ?? '',
  branchName: row.batchBranchName ?? row.fromBranchName ?? '',
  deliveryType: '',
  expectedDeliveryAt: null,
  expectedDeliveryTime: null,
  notes: row.notes,
  overallStage: 'Received',
  batchStatus: row.batchStatus ?? 'confirmed',
  paymentStatus: 'unpaid',
  totalPaid: 0,
  balanceAmount: 0,
  grandTotal: 0,
  totalPieces: row.expectedGarmentCount ?? row.garmentCount ?? 0,
  orderIds: row.orderNumbers,
  services: [],
  serviceOrders: [],
});

const transferTabs: Array<{ value: TransferTab; label: string }> = [
  { value: 'incoming', label: 'Incoming' },
  { value: 'outgoing', label: 'Outgoing' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
];

const statusLabel = (value: BranchTransferStatus) => {
  switch ((value ?? '').trim()) {
    case 'requested':
      return 'Requested';
    case 'awaiting_dispatch':
      return 'Awaiting Dispatch';
    case 'in_transit':
      return 'In Transit';
    case 'received':
      return 'Completed';
    case 'cancelled':
      return 'Rejected';
    default:
      return value ? value.replaceAll('_', ' ') : '—';
  }
};

const statusColor = (value: BranchTransferStatus): 'default' | 'info' | 'warning' | 'success' | 'error' => {
  switch ((value ?? '').trim()) {
    case 'requested':
      return 'warning';
    case 'awaiting_dispatch':
      return 'info';
    case 'in_transit':
      return 'warning';
    case 'received':
      return 'success';
    case 'cancelled':
      return 'error';
    default:
      return 'default';
  }
};

const formatReadableBranch = (branchCode: string | null, branchName: string | null) =>
  branchCode?.trim() || branchName?.trim() || '—';

const looksLikeServiceOrderNumber = (value: string) => /-[A-Z]{2,}\d+$/i.test(value.trim());

const getOrderReference = (row: Pick<BranchTransferRow, 'orderNumbers' | 'batchNumber'>) =>
  row.orderNumbers.length > 0 ? row.orderNumbers.join(', ') : row.batchNumber ?? '—';

const getPieceCount = (row: Pick<BranchTransferRow, 'garmentCount' | 'expectedGarmentCount' | 'totalPieces'>) =>
  row.garmentCount ?? row.expectedGarmentCount ?? row.totalPieces;

const getFriendlyStatus = (row: BranchTransferRow, currentBranchId: string | null) => {
  switch (row.transferStatus) {
    case 'requested':
      return row.toBranchId && currentBranchId && row.toBranchId === currentBranchId
        ? 'Request Received'
        : `Waiting for ${formatReadableBranch(row.toBranchCode, row.toBranchName)}`;
    case 'awaiting_dispatch':
      return 'Accepted — Ready to Send';
    case 'in_transit':
      return 'On the Way';
    case 'received':
      return 'Received';
    case 'cancelled':
      return 'Rejected';
    default:
      return row.transferStatus ? row.transferStatus.replaceAll('_', ' ') : '—';
  }
};

const getAvailableActions = (
  row: BranchTransferRow,
  currentBranchId: string | null,
  isOperationsManager: boolean,
) => {
  if (isOperationsManager) return ['view'] as BranchTransferMenuAction[];

  const isSender = Boolean(currentBranchId && row.fromBranchId === currentBranchId);
  const isReceiver = Boolean(currentBranchId && row.toBranchId === currentBranchId);
  const actions: BranchTransferMenuAction[] = ['view'];

  if (row.transferStatus === 'requested') {
    if (isReceiver) actions.push('approve', 'reject');
    if (isSender) actions.push('change_destination');
    return actions;
  }

  if (row.transferStatus === 'awaiting_dispatch') {
    if (isSender) actions.push('dispatch');
    return actions;
  }

  if (row.transferStatus === 'in_transit') {
    if (isReceiver) actions.push('receive');
    return actions;
  }

  return actions;
};

const normalizeCount = (value: string, fallback: number | null) => {
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed >= 0) return Math.trunc(parsed);
  return fallback;
};

const getTabLabel = (tab: TransferTab) => transferTabs.find((item) => item.value === tab)?.label ?? tab;

const isRelevantToCurrentBranch = (row: BranchTransferRow, currentBranchId: string | null) => {
  if (!currentBranchId) return true;
  return [row.fromBranchId, row.toBranchId, row.batchBranchId].includes(currentBranchId);
};

const rowMatchesTab = (row: BranchTransferRow, tab: TransferTab, currentBranchId: string | null) => {
  const isIncoming = currentBranchId ? row.toBranchId === currentBranchId : true;
  const isOutgoing = currentBranchId ? row.fromBranchId === currentBranchId : true;

  switch (tab) {
    case 'incoming':
      return isIncoming && ['requested', 'awaiting_dispatch', 'in_transit'].includes(row.transferStatus);
    case 'outgoing':
      return isOutgoing && ['requested', 'awaiting_dispatch', 'in_transit'].includes(row.transferStatus);
    case 'in_transit':
      return row.transferStatus === 'in_transit' && isRelevantToCurrentBranch(row, currentBranchId);
    case 'completed':
      return row.transferStatus === 'received' && isRelevantToCurrentBranch(row, currentBranchId);
    case 'rejected':
      return row.transferStatus === 'cancelled' && isRelevantToCurrentBranch(row, currentBranchId);
    default:
      return true;
  }
};

const buildBranchTransferRows = (
  rawRows: Array<Record<string, unknown>>,
  batchRows: Array<Record<string, unknown>>,
  orderRows: Array<Record<string, unknown>>,
  customerRows: Array<Record<string, unknown>>,
  branches: BranchFilterOption[],
): BranchTransferRow[] => {
  const branchById = new Map(
    branches.map((branch) => [
      branch.id,
      {
        branchCode: branch.branchCode,
        branchName: branch.branchName,
      },
    ]),
  );

  const batchById = new Map(
    batchRows.map((row) => [
      String(row.id ?? ''),
      {
        batchNumber: row.batch_number ? String(row.batch_number) : null,
        totalPieces:
          row.total_pieces !== null && row.total_pieces !== undefined
            ? Number(row.total_pieces)
            : null,
        batchStatus: row.status ? String(row.status) : null,
        batchBranchId: row.branch_id ? String(row.branch_id) : null,
        customerId: row.customer_id ? String(row.customer_id) : null,
        createdAt: row.created_at ? String(row.created_at) : '',
      },
    ]),
  );

  const customerById = new Map(
    customerRows.map((row) => [
      String(row.id ?? ''),
      {
        customerName: row.customer_name ? String(row.customer_name) : '—',
        customerMobile: row.mobile ? String(row.mobile) : '',
      },
    ]),
  );

  const orderNumbersByBatchId = new Map<string, string[]>();
  const orderPieceTotalsByBatchId = new Map<string, number>();
  orderRows.forEach((row) => {
    const batchId = String(row.order_batch_id ?? '');
    const orderNumber = row.order_number ? String(row.order_number) : '';
    if (!batchId) return;
    if (orderNumber) orderNumbersByBatchId.set(batchId, [...(orderNumbersByBatchId.get(batchId) ?? []), orderNumber]);
    orderPieceTotalsByBatchId.set(
      batchId,
      (orderPieceTotalsByBatchId.get(batchId) ?? 0) + Number(row.total_dress_count ?? 0),
    );
  });

  return rawRows
    .map((row) => {
      const batchId = String(row.order_batch_id ?? '');
      const batch = batchById.get(batchId) ?? null;
      const customer = batch?.customerId ? customerById.get(batch.customerId) ?? null : null;
      const fromBranchId = row.from_branch_id ? String(row.from_branch_id) : batch?.batchBranchId ?? null;
      const toBranchId = row.to_branch_id ? String(row.to_branch_id) : null;
      const fromBranch = fromBranchId ? branchById.get(fromBranchId) ?? null : null;
      const toBranch = toBranchId ? branchById.get(toBranchId) ?? null : null;
      const batchBranch = batch?.batchBranchId ? branchById.get(batch.batchBranchId) ?? null : null;
      const allOrderNumbers = orderNumbersByBatchId.get(batchId) ?? [];
      const serviceOrderNumbers = allOrderNumbers.filter(looksLikeServiceOrderNumber);

      return {
        handoverId: String(row.id ?? ''),
        orderBatchId: batchId,
        orderId: row.order_id ? String(row.order_id) : null,
        batchNumber: batch?.batchNumber ?? null,
        orderNumbers: serviceOrderNumbers.length > 0 ? serviceOrderNumbers : allOrderNumbers,
        totalPieces: batch?.totalPieces ?? orderPieceTotalsByBatchId.get(batchId) ?? null,
        batchStatus: batch?.batchStatus ?? null,
        customerName: customer?.customerName ?? '—',
        customerMobile: customer?.customerMobile ?? '',
        batchBranchId: batch?.batchBranchId ?? null,
        batchBranchCode: batchBranch?.branchCode ?? null,
        batchBranchName: batchBranch?.branchName ?? null,
        fromBranchId,
        fromBranchCode: fromBranch?.branchCode ?? null,
        fromBranchName: fromBranch?.branchName ?? null,
        toBranchId,
        toBranchCode: toBranch?.branchCode ?? null,
        toBranchName: toBranch?.branchName ?? null,
        transferStatus: String(row.transfer_status ?? '') || 'requested',
        transferType: row.transfer_type ? String(row.transfer_type) : null,
        requestedAt: row.requested_at ? String(row.requested_at) : null,
        approvedAt: row.approved_at ? String(row.approved_at) : null,
        handedOverAt: row.handed_over_at ? String(row.handed_over_at) : null,
        acknowledgedAt: row.acknowledged_at ? String(row.acknowledged_at) : null,
        cancelledAt: row.cancelled_at ? String(row.cancelled_at) : null,
        transferReason: row.transfer_reason ? String(row.transfer_reason) : null,
        garmentCount: row.garment_count !== null && row.garment_count !== undefined ? Number(row.garment_count) : null,
        expectedGarmentCount:
          row.expected_garment_count !== null && row.expected_garment_count !== undefined
            ? Number(row.expected_garment_count)
            : null,
        mismatchQuantity: Number(row.mismatch_quantity ?? 0),
        hasMissingGarment: Boolean(row.has_missing_garment ?? false),
        notes: row.notes ? String(row.notes) : null,
        createdAt: row.created_at ? String(row.created_at) : batch?.createdAt ?? '',
      } satisfies BranchTransferRow;
    })
    .filter((row) => Boolean(row.handoverId));
};

async function loadBranchTransfers() {
  const [handoverResult, branchesResult] = await Promise.all([
    supabase
      .from('order_handovers')
      .select(`
        id,
        order_batch_id,
        order_id,
        from_branch_id,
        to_branch_id,
        transfer_status,
        transfer_type,
        requested_at,
        approved_at,
        handed_over_at,
        acknowledged_at,
        cancelled_at,
        transfer_reason,
        garment_count,
        expected_garment_count,
        mismatch_quantity,
        has_missing_garment,
        notes,
        created_at
      `)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false }),
    fetchInProcessBranches(),
  ]);

  if (handoverResult.error) throw handoverResult.error;

  const rawRows = (handoverResult.data ?? []) as Array<Record<string, unknown>>;
  if (!rawRows.length) {
    return {
      rows: [] as BranchTransferRow[],
      branches: branchesResult ?? [],
    };
  }

  const batchIds = Array.from(
    new Set(rawRows.map((row) => String(row.order_batch_id ?? '')).filter(Boolean)),
  );
  const batchResult = batchIds.length
    ? await supabase
        .from('order_batches')
        .select('id, batch_number, branch_id, customer_id, status, created_at, total_pieces')
        .in('id', batchIds)
    : { data: [], error: null };

  if (batchResult.error) throw batchResult.error;

  const orderResult = batchIds.length
    ? await supabase
        .from('orders')
        .select('order_batch_id, order_number, total_dress_count')
        .in('order_batch_id', batchIds)
        .order('created_at', { ascending: true })
        .order('order_number', { ascending: true })
    : { data: [], error: null };

  if (orderResult.error) throw orderResult.error;

  const customerIds = Array.from(
    new Set(
      ((batchResult.data ?? []) as Array<Record<string, unknown>>)
        .map((row) => String(row.customer_id ?? ''))
        .filter(Boolean),
    ),
  );
  const customerResult = customerIds.length
    ? await supabase.rpc('get_authorized_branch_transfer_customers', {
      p_customer_ids: customerIds,
    })
    : { data: [], error: null };

  if (customerResult.error) throw customerResult.error;

  return {
    rows: buildBranchTransferRows(
      rawRows,
      (batchResult.data ?? []) as Array<Record<string, unknown>>,
      (orderResult.data ?? []) as Array<Record<string, unknown>>,
      (customerResult.data ?? []) as Array<Record<string, unknown>>,
      branchesResult ?? [],
    ),
    branches: branchesResult ?? [],
  };
}

export default function BranchTransfersPage() {
  const navigate = useNavigate();
  const { employee } = useAuth();
  const isOperationsManager = employee?.role === 'operations_manager';
  const currentBranchId = employee?.branch_id ?? null;
  const currentBranchLabel =
    employee?.branch_name?.trim() ||
    'Current Branch';
  const inProcessRoute = employee?.role === 'operations_manager'
    ? '/operations/queue/in-process'
    : '/shopkeeper/in-process';
  const dashboardRoute = employee?.role === 'operations_manager' ? '/operations' : '/';
  const [rows, setRows] = useState<BranchTransferRow[]>([]);
  const [activeTab, setActiveTab] = useState<TransferTab>('incoming');
  const [loading, setLoading] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState('');
  const [snack, setSnack] = useState('');
  const [menuState, setMenuState] = useState<TransferMenuState>({ anchorEl: null, row: null });
  const [actionDialog, setActionDialog] = useState<TransferActionDialogState>({
    open: false,
    row: null,
    mode: null,
    garmentCount: '',
    notes: '',
    destinationBranchId: '',
  });
  const [detailsRow, setDetailsRow] = useState<BranchTransferRow | null>(null);
  const [branches, setBranches] = useState<BranchFilterOption[]>([]);
  const [tagRow, setTagRow] = useState<BranchTransferRow | null>(null);
  const [detailsBatch, setDetailsBatch] = useState<InProcessBatch | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [paymentDialog, setPaymentDialog] = useState<TransferPaymentDialogState>(() => initialPaymentDialogState());
  const [deliveryOpen, setDeliveryOpen] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const { rows: nextRows, branches: nextBranches } = await loadBranchTransfers();
      setRows(nextRows);
      setBranches(nextBranches);
    } catch (nextError) {
      setRows([]);
      setError(nextError instanceof Error ? nextError.message : 'Unable to load branch transfers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRows();
  }, [loadRows, refreshTick]);

  useEffect(() => {
    const handleRefresh = () => {
      setRefreshTick((value) => value + 1);
    };

    window.addEventListener(IN_PROCESS_REFRESH_EVENT, handleRefresh);
    return () => window.removeEventListener(IN_PROCESS_REFRESH_EVENT, handleRefresh);
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('shopkeeper-branch-transfers')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'order_handovers' }, handleRealtimeRefresh)
      .subscribe();

    function handleRealtimeRefresh() {
      setRefreshTick((value) => value + 1);
    }

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const visibleRows = useMemo(
    () =>
      rows.filter((row) => isRelevantToCurrentBranch(row, currentBranchId) && rowMatchesTab(row, activeTab, currentBranchId)),
    [activeTab, currentBranchId, rows],
  );

  const counts = useMemo(() => {
    const baseRows = rows.filter((row) => isRelevantToCurrentBranch(row, currentBranchId));
    return {
      incoming: baseRows.filter((row) => rowMatchesTab(row, 'incoming', currentBranchId)).length,
      outgoing: baseRows.filter((row) => rowMatchesTab(row, 'outgoing', currentBranchId)).length,
      inTransit: baseRows.filter((row) => rowMatchesTab(row, 'in_transit', currentBranchId)).length,
      completed: baseRows.filter((row) => rowMatchesTab(row, 'completed', currentBranchId)).length,
      rejected: baseRows.filter((row) => rowMatchesTab(row, 'rejected', currentBranchId)).length,
    };
  }, [currentBranchId, rows]);
  const tabCounts = {
    incoming: counts.incoming,
    outgoing: counts.outgoing,
    in_transit: counts.inTransit,
    completed: counts.completed,
    rejected: counts.rejected,
  } as const;

  const closeDialog = () =>
    setActionDialog({
      open: false,
      row: null,
      mode: null,
      garmentCount: '',
      notes: '',
      destinationBranchId: '',
    });

  const closeMenu = () => setMenuState({ anchorEl: null, row: null });

  const openMenu = (event: React.MouseEvent<HTMLElement>, row: BranchTransferRow) => {
    setMenuState({ anchorEl: event.currentTarget, row });
  };

  const openDetails = (row: BranchTransferRow) => {
    setDetailsRow(row);
  };

  const closeDetails = () => setDetailsRow(null);

  const refreshDetailsBatch = useCallback(async (batchId: string) => {
    setDetailsLoading(true);
    setDetailsError('');
    try {
      const batch = await fetchOrderBatchForEdit(batchId);
      setDetailsBatch(batch);
      return batch;
    } catch (nextError) {
      setDetailsBatch(null);
      setDetailsError(nextError instanceof Error ? nextError.message : 'Unable to load order details.');
      return null;
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  const canOpenTransferPayment =
    Boolean(detailsBatch?.orderBatchId) &&
    !isOperationsManager &&
    detailsBatch?.paymentStatus !== 'paid' &&
    Number(detailsBatch?.balanceAmount ?? 0) > 0;

  const canDeliverTransferBatch =
    Boolean(detailsBatch?.orderBatchId) &&
    !isOperationsManager &&
    Boolean(detailsBatch && isShopkeeperDeliveryEligible(detailsBatch));

  useEffect(() => {
    if (!detailsRow) {
      setDetailsBatch(null);
      setDetailsError('');
      return;
    }

    void refreshDetailsBatch(detailsRow.orderBatchId);
  }, [detailsRow, refreshDetailsBatch]);

  const openActionDialog = (row: BranchTransferRow, mode: Exclude<BranchTransferMenuAction, 'view'>) => {
    if (isOperationsManager) return;

    setActionDialog({
      open: true,
      row,
      mode,
      garmentCount:
        mode === 'receive'
          ? String(getPieceCount(row) ?? '')
          : mode === 'dispatch'
            ? String(getPieceCount(row) ?? '')
            : '',
      notes: mode === 'dispatch' ? row.notes ?? '' : '',
      destinationBranchId: '',
    });
  };

  const triggerRefresh = async () => {
    await loadRows();
    window.dispatchEvent(new Event(IN_PROCESS_REFRESH_EVENT));
    window.dispatchEvent(new Event(BRANCH_TRANSFER_REFRESH_EVENT));
  };

  const refreshDetailsAndLists = async (batchId: string) => {
    await Promise.all([
      refreshDetailsBatch(batchId),
      triggerRefresh(),
    ]);
  };

  const openPaymentDialog = async () => {
    if (!detailsBatch?.orderBatchId || !canOpenTransferPayment) return;

    setPaymentDialog({
      ...initialPaymentDialogState(),
      open: true,
      loading: true,
    });

    try {
      const summary = await getOrderBatchPaymentSummary(detailsBatch.orderBatchId);
      setPaymentDialog((previous) => ({
        ...previous,
        summary,
        amount: summary.balanceAmount > 0 ? summary.balanceAmount.toFixed(2) : '',
        loading: false,
      }));
    } catch (nextError) {
      setPaymentDialog((previous) => ({
        ...previous,
        loading: false,
        error: getPaymentErrorMessage(nextError),
      }));
    }
  };

  const closePaymentDialog = () => {
    if (paymentDialog.submitting) return;
    setPaymentDialog(initialPaymentDialogState());
  };

  const submitPayment = async () => {
    if (!detailsBatch?.orderBatchId || paymentDialog.submitting) return;

    const amount = Number(paymentDialog.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentDialog((previous) => ({ ...previous, error: 'Payment amount must be greater than zero.' }));
      return;
    }
    if (paymentDialog.summary && amount > paymentDialog.summary.balanceAmount) {
      setPaymentDialog((previous) => ({ ...previous, error: 'Payment amount cannot exceed the remaining balance.' }));
      return;
    }

    setPaymentDialog((previous) => ({ ...previous, submitting: true, error: '' }));
    try {
      await recordOrderBatchPayment({
        orderBatchId: detailsBatch.orderBatchId,
        amount,
        paymentMethod: paymentDialog.method,
        clientRequestId: createPaymentClientRequestId(),
        transactionReference: paymentDialog.reference.trim() || null,
        notes: paymentDialog.notes.trim() || null,
      });
      const summary = await getOrderBatchPaymentSummary(detailsBatch.orderBatchId);
      setPaymentDialog((previous) => ({
        ...previous,
        summary,
        submitting: false,
        amount: summary.balanceAmount > 0 ? summary.balanceAmount.toFixed(2) : '',
      }));
      setSnack('Payment recorded successfully.');
      await refreshDetailsAndLists(detailsBatch.orderBatchId);
      setPaymentDialog(initialPaymentDialogState());
    } catch (nextError) {
      setPaymentDialog((previous) => ({
        ...previous,
        submitting: false,
        error: getPaymentErrorMessage(nextError),
      }));
    }
  };

  const handleDialogSubmit = async () => {
    if (isOperationsManager) return;
    if (!actionDialog.row || !actionDialog.mode) return;
    setError('');

    try {
      const nextCount = normalizeCount(
        actionDialog.garmentCount,
        getPieceCount(actionDialog.row),
      );
      const nextNotes = actionDialog.notes.trim() || null;

      if (actionDialog.mode === 'change_destination') {
        if (!actionDialog.destinationBranchId || actionDialog.destinationBranchId === actionDialog.row.fromBranchId || actionDialog.destinationBranchId === actionDialog.row.toBranchId) {
          throw new Error('Select a different destination branch.');
        }
        await changeBranchTransferDestination(actionDialog.row.handoverId, actionDialog.destinationBranchId);
        setSnack('Transfer destination updated.');
      } else if (actionDialog.mode === 'approve') {
        await approveBranchTransfer(actionDialog.row.handoverId);
        setSnack('Transfer approved.');
      } else if (actionDialog.mode === 'reject') {
        await cancelBranchTransfer(actionDialog.row.handoverId);
        setSnack('Transfer rejected.');
      } else if (actionDialog.mode === 'dispatch') {
        await dispatchBranchTransfer(actionDialog.row.handoverId, nextCount, nextNotes);
        setSnack('Transfer marked as sent.');
      } else {
        await receiveBranchTransfer(actionDialog.row.handoverId, nextCount);
        setSnack('Transfer received.');
      }

      closeDialog();
      await triggerRefresh();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to complete the transfer action.');
    }
  };

  const renderActions = (row: BranchTransferRow) => {
    const actions = getAvailableActions(row, currentBranchId, isOperationsManager);

    return (
      <Box>
        <IconButton size="small" onClick={(event) => openMenu(event, row)} aria-label="Transfer actions">
          <MoreVertRoundedIcon fontSize="small" />
        </IconButton>

        <Menu
          anchorEl={menuState.row?.handoverId === row.handoverId ? menuState.anchorEl : null}
          open={menuState.row?.handoverId === row.handoverId && Boolean(menuState.anchorEl)}
          onClose={closeMenu}
        >
          {actions.includes('view') && (
            <MenuItem
              onClick={() => {
                closeMenu();
                openDetails(row);
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <VisibilityRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="View Details" />
            </MenuItem>
          )}

          {actions.includes('approve') && (
            <MenuItem
              onClick={() => {
                closeMenu();
                openActionDialog(row, 'approve');
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <CheckCircleRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Accept Transfer" />
            </MenuItem>
          )}

          {actions.includes('reject') && (
            <MenuItem
              onClick={() => {
                closeMenu();
                openActionDialog(row, 'reject');
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <CancelRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Reject Transfer" />
            </MenuItem>
          )}

          {actions.includes('dispatch') && (
            <MenuItem
              onClick={() => {
                closeMenu();
                openActionDialog(row, 'dispatch');
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <SendRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Mark as Sent" />
            </MenuItem>
          )}

          {actions.includes('receive') && (
            <MenuItem
              onClick={() => {
                closeMenu();
                openActionDialog(row, 'receive');
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <MoveToInboxRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Receive Transfer" />
            </MenuItem>
          )}

          {actions.includes('change_destination') && (
            <MenuItem
              onClick={() => {
                closeMenu();
                openActionDialog(row, 'change_destination');
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <SwapHorizRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Change Branch" />
            </MenuItem>
          )}

          {!isOperationsManager && row.transferStatus === 'received' && currentBranchId === row.toBranchId && (
            <MenuItem
              onClick={() => {
                closeMenu();
                setTagRow(row);
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <QrCode2RoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Generate / Print Tags" />
            </MenuItem>
          )}

          {row.transferStatus === 'received' && currentBranchId === row.toBranchId && (
            <MenuItem
              onClick={() => {
                closeMenu();
                navigate(inProcessRoute);
              }}
            >
              <ListItemIcon sx={{ minWidth: 34 }}>
                <VisibilityRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Open In Process" />
            </MenuItem>
          )}
        </Menu>
      </Box>
    );
  };

  const receiveExpectedPieces = actionDialog.row ? getPieceCount(actionDialog.row) ?? null : null;
  const receiveEnteredPieces = normalizeCount(actionDialog.garmentCount, receiveExpectedPieces);
  const receivePieceMismatch =
    actionDialog.mode === 'receive' &&
    receiveExpectedPieces !== null &&
    receiveEnteredPieces !== null &&
    receiveEnteredPieces !== receiveExpectedPieces;

  return (
    <Box
      sx={{
        minHeight: '100%',
        width: '100%',
        p: { xs: 1.5, md: 2.5 },
        boxSizing: 'border-box',
      }}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { xs: 'stretch', md: 'center' }, justifyContent: 'space-between', mb: 2 }}>
        <Box>
          <Button
            variant="text"
            size="small"
            startIcon={<ArrowBackRoundedIcon />}
            onClick={() => navigate(dashboardRoute)}
            sx={{ mb: 1, fontWeight: 800, textTransform: 'none' }}
          >
            Back to Dashboard
          </Button>
          <Typography variant="h4" sx={{ fontWeight: 900, lineHeight: 1.1 }}>
            Branch Transfers
          </Typography>
          <Typography color="text.secondary">
            Track incoming, outgoing, in-transit, completed, and rejected branch movements.
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            My Branch: {currentBranchLabel}
          </Typography>
        </Box>

        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            startIcon={<RefreshRoundedIcon />}
            onClick={() => setRefreshTick((value) => value + 1)}
            disabled={loading}
          >
            Refresh
          </Button>
          <Button variant="text" onClick={() => navigate(inProcessRoute)}>
            Open In Process
          </Button>
        </Stack>
      </Stack>

      <Paper elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
        <Tabs
          value={activeTab}
          onChange={(_, value: TransferTab) => setActiveTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ borderBottom: '1px solid', borderColor: 'divider', px: 1 }}
        >
          {transferTabs.map((tab) => (
            <Tab
              key={tab.value}
              value={tab.value}
              label={`${tab.label} (${tabCounts[tab.value]})`}
              sx={{ fontWeight: 800, textTransform: 'none' }}
            />
          ))}
        </Tabs>

        {error && (
          <Box sx={{ p: 2 }}>
            <Alert severity="error">{error}</Alert>
          </Box>
        )}

        <TableContainer sx={{ overflowX: 'hidden' }}>
          <Table size="small" stickyHeader sx={{ minWidth: 980, tableLayout: 'fixed' }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 900, width: 150 }}>ORDER</TableCell>
                <TableCell sx={{ fontWeight: 900, width: 220 }}>CUSTOMER</TableCell>
                <TableCell sx={{ fontWeight: 900, width: 180 }}>FROM → TO</TableCell>
                <TableCell sx={{ fontWeight: 900, width: 110 }}>PIECES</TableCell>
                <TableCell sx={{ fontWeight: 900, width: 170 }}>STATUS</TableCell>
                <TableCell sx={{ fontWeight: 900, width: 250 }}>ACTION</TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {loading && (
                <TableRow>
                  <TableCell colSpan={6}>
                    <Typography color="text.secondary">Loading branch transfers...</Typography>
                  </TableCell>
                </TableRow>
              )}

              {!loading && visibleRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6}>
                    <Typography color="text.secondary">
                      No {getTabLabel(activeTab).toLowerCase()} transfers found for this branch.
                    </Typography>
                  </TableCell>
                </TableRow>
              )}

              {visibleRows.map((row) => (
                <TableRow key={row.handoverId} hover>
                  <TableCell>
                    <Stack spacing={0.35} sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 900 }} noWrap>
                        {getOrderReference(row)}
                      </Typography>
                    </Stack>
                  </TableCell>

                  <TableCell>
                    <Stack spacing={0.2} sx={{ minWidth: 0 }}>
                      <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
                        {row.customerName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {row.customerMobile || '—'}
                      </Typography>
                    </Stack>
                  </TableCell>

                  <TableCell>
                    <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
                      {formatReadableBranch(row.fromBranchCode, row.fromBranchName)} → {formatReadableBranch(row.toBranchCode, row.toBranchName)}
                    </Typography>
                  </TableCell>

                  <TableCell>
                    <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
                      {getPieceCount(row) ?? '—'} pcs
                    </Typography>
                  </TableCell>

                  <TableCell>
                    <Stack spacing={0.3}>
                      <Chip
                        size="small"
                        label={getFriendlyStatus(row, currentBranchId)}
                        color={statusColor(row.transferStatus)}
                        variant="outlined"
                        sx={{ width: 'fit-content', fontWeight: 800 }}
                      />
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {statusLabel(row.transferStatus)}
                      </Typography>
                    </Stack>
                  </TableCell>

                  <TableCell>{renderActions(row)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={actionDialog.open} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 900 }}>
          {actionDialog.mode === 'approve'
            ? 'Accept Transfer'
            : actionDialog.mode === 'dispatch'
              ? 'Dispatch Transfer'
              : 'Receive Transfer'}
        </DialogTitle>
        <DialogContent dividers sx={{ display: 'grid', gap: 1.25 }}>
          {actionDialog.row && (
            <Box sx={{ display: 'grid', gap: 0.5 }}>
              <Typography variant="body2" color="text.secondary">
                Order
              </Typography>
              <Typography sx={{ fontWeight: 900 }}>{getOrderReference(actionDialog.row)}</Typography>
              <Typography variant="body2" color="text.secondary">
                {formatReadableBranch(actionDialog.row.fromBranchCode, actionDialog.row.fromBranchName)} →{' '}
                {formatReadableBranch(actionDialog.row.toBranchCode, actionDialog.row.toBranchName)}
              </Typography>
            </Box>
          )}

          {actionDialog.mode === 'approve' && (
            <Alert severity="info" variant="outlined">
              Accept this transfer request? This only confirms the transfer; garment counting happens when the order is received.
            </Alert>
          )}

          {actionDialog.mode === 'change_destination' && actionDialog.row && (
            <TextField
              select
              fullWidth
              label="New destination"
              value={actionDialog.destinationBranchId}
              onChange={(event) => setActionDialog((previous) => ({ ...previous, destinationBranchId: event.target.value }))}
              helperText="Choose a different active branch before the request is accepted."
            >
              {branches
                .filter((branch) => branch.id !== actionDialog.row?.fromBranchId)
                .map((branch) => (
                  <MenuItem key={branch.id} value={branch.id}>
                    {formatReadableBranch(branch.branchCode ?? null, branch.branchName)}
                  </MenuItem>
                ))}
            </TextField>
          )}

          {actionDialog.mode === 'dispatch' && (
            <TextField
              fullWidth
              label="Garment Count"
              type="number"
              slotProps={{ htmlInput: { min: 0 } }}
              value={actionDialog.garmentCount}
              onChange={(event) =>
                setActionDialog((previous) => ({ ...previous, garmentCount: event.target.value }))
              }
              helperText="Optional. Leave blank to use the current count."
            />
          )}

          {actionDialog.mode === 'receive' && (
            <Stack spacing={1}>
              <Alert severity="info" variant="outlined">
                Please count the garments before receiving.
              </Alert>
              <Box sx={{ display: 'grid', gap: 0.35 }}>
                <Typography variant="body2" color="text.secondary">
                  Expected Pieces
                </Typography>
                <Typography sx={{ fontWeight: 900 }}>{receiveExpectedPieces ?? '—'}</Typography>
              </Box>
              <TextField
                fullWidth
                label="Received Pieces"
                type="number"
                slotProps={{ htmlInput: { min: 0 } }}
                value={actionDialog.garmentCount}
                onChange={(event) =>
                  setActionDialog((previous) => ({ ...previous, garmentCount: event.target.value }))
                }
                helperText="Enter the actual number counted at the destination branch."
              />
              {receivePieceMismatch && (
                <Alert severity="warning" variant="outlined">
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    Piece count does not match.
                  </Typography>
                  <Typography variant="body2">
                    Expected: {receiveExpectedPieces}
                    <br />
                    Received: {receiveEnteredPieces}
                    <br />
                    Difference: {Math.abs((receiveExpectedPieces ?? 0) - (receiveEnteredPieces ?? 0))} piece
                    {Math.abs((receiveExpectedPieces ?? 0) - (receiveEnteredPieces ?? 0)) === 1 ? '' : 's'}
                  </Typography>
                </Alert>
              )}
            </Stack>
          )}

          {actionDialog.mode === 'dispatch' && (
            <TextField
              fullWidth
              multiline
              minRows={3}
              label="Notes"
              value={actionDialog.notes}
              onChange={(event) =>
                setActionDialog((previous) => ({ ...previous, notes: event.target.value }))
              }
              placeholder="Optional transfer notes"
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => void handleDialogSubmit()}
            disabled={
              actionDialog.mode === 'change_destination' &&
              (!actionDialog.destinationBranchId || actionDialog.destinationBranchId === actionDialog.row?.fromBranchId || actionDialog.destinationBranchId === actionDialog.row?.toBranchId)
            }
          >
            {actionDialog.mode === 'change_destination'
              ? 'Update Branch'
              : actionDialog.mode === 'approve'
              ? 'Accept Transfer'
              : actionDialog.mode === 'dispatch'
                ? 'Dispatch'
                : 'Receive Transfer'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(detailsRow)} onClose={closeDetails} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 900 }}>Transfer Details</DialogTitle>
        <DialogContent dividers sx={{ display: 'grid', gap: 1.1 }}>
          {detailsLoading ? (
            <Alert severity="info" icon={<CircularProgress size={18} />}>Loading current order details…</Alert>
          ) : null}
          {detailsError ? <Alert severity="warning">{detailsError}</Alert> : null}

          <Box sx={{ display: 'grid', gap: 0.35 }}>
            <Typography variant="body2" color="text.secondary">Order</Typography>
            <Typography sx={{ fontWeight: 900 }}>{detailsRow ? getOrderReference(detailsRow) : '—'}</Typography>
            {detailsRow?.batchNumber ? (
              <Typography variant="caption" color="text.secondary">Batch: {detailsRow.batchNumber}</Typography>
            ) : null}
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.25 }}>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Customer</Typography>
              <Typography sx={{ fontWeight: 700 }}>{detailsBatch?.customerName ?? detailsRow?.customerName ?? '—'}</Typography>
              <Typography variant="caption" color="text.secondary">{detailsBatch?.customerMobile || detailsRow?.customerMobile || '—'}</Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Service</Typography>
              <Typography sx={{ fontWeight: 700 }}>
                {detailsBatch?.serviceOrders.length
                  ? detailsBatch.serviceOrders.map((order) => order.serviceName).join(', ')
                  : '—'}
              </Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Pieces / Bags</Typography>
              <Typography sx={{ fontWeight: 700 }}>
                {detailsBatch?.totalPieces ?? (detailsRow ? getPieceCount(detailsRow) : null) ?? '—'} pcs
                {detailsBatch ? ` • ${detailsBatch.bagCount} bag${detailsBatch.bagCount === 1 ? '' : 's'}` : ''}
              </Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Stage / Batch Status</Typography>
              <Typography sx={{ fontWeight: 700 }}>
                {formatLabel(detailsBatch?.overallStage ?? null)} / {formatLabel(detailsBatch?.batchStatus ?? detailsRow?.batchStatus ?? null)}
              </Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Original Branch</Typography>
              <Typography sx={{ fontWeight: 700 }}>
                {detailsBatch?.branchName || formatReadableBranch(detailsRow?.batchBranchCode ?? null, detailsRow?.batchBranchName ?? null)}
              </Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Current Location</Typography>
              <Typography sx={{ fontWeight: 700 }}>{detailsBatch?.currentLocationBranchName || '—'}</Typography>
            </Box>
          </Box>

          <Divider />

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.25 }}>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Transfer From → To</Typography>
              <Typography sx={{ fontWeight: 700 }}>
                {formatReadableBranch(detailsRow?.fromBranchCode ?? null, detailsRow?.fromBranchName ?? null)} → {formatReadableBranch(detailsRow?.toBranchCode ?? null, detailsRow?.toBranchName ?? null)}
              </Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Transfer Status</Typography>
              <Typography sx={{ fontWeight: 700 }}>
                {detailsRow ? getFriendlyStatus(detailsRow, currentBranchId) : '—'}
              </Typography>
              <Typography variant="caption" color="text.secondary">{detailsRow ? statusLabel(detailsRow.transferStatus) : '—'}</Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Requested</Typography>
              <Typography sx={{ fontWeight: 700 }}>{detailsRow?.requestedAt ? new Date(detailsRow.requestedAt).toLocaleString() : '—'}</Typography>
            </Box>
            <Box sx={{ display: 'grid', gap: 0.35 }}>
              <Typography variant="body2" color="text.secondary">Received</Typography>
              <Typography sx={{ fontWeight: 700 }}>{detailsRow?.acknowledgedAt ? new Date(detailsRow.acknowledgedAt).toLocaleString() : '—'}</Typography>
            </Box>
          </Box>

          <Divider />

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, gap: 1 }}>
            <Box>
              <Typography variant="caption" color="text.secondary">Total Amount</Typography>
              <Typography sx={{ fontWeight: 900 }}>{formatCurrency(detailsBatch?.grandTotal ?? 0)}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Paid Amount</Typography>
              <Typography sx={{ fontWeight: 900 }}>{formatCurrency(detailsBatch?.totalPaid ?? 0)}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Balance / Due</Typography>
              <Typography sx={{ fontWeight: 900 }}>{formatCurrency(detailsBatch?.balanceAmount ?? 0)}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Payment Status</Typography>
              <Typography sx={{ fontWeight: 900 }}>{formatLabel(detailsBatch?.paymentStatus ?? null)}</Typography>
            </Box>
          </Box>

          {!isOperationsManager ? (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'flex-end' }}>
              <Button
                variant="outlined"
                startIcon={<PaymentRoundedIcon />}
                onClick={() => void openPaymentDialog()}
                disabled={!canOpenTransferPayment || detailsLoading}
              >
                Record Payment
              </Button>
              <Button
                variant="contained"
                color="success"
                startIcon={<LocalShippingRoundedIcon />}
                onClick={() => setDeliveryOpen(true)}
                disabled={!canDeliverTransferBatch || detailsLoading}
              >
                Deliver
              </Button>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDetails}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={paymentDialog.open} onClose={closePaymentDialog} fullWidth maxWidth="sm">
        <DialogTitle sx={{ fontWeight: 900 }}>Record Payment</DialogTitle>
        <DialogContent dividers sx={{ display: 'grid', gap: 1.25 }}>
          {paymentDialog.loading ? (
            <Alert severity="info" icon={<CircularProgress size={18} />}>Loading payment summary…</Alert>
          ) : null}
          {paymentDialog.error ? <Alert severity="error">{paymentDialog.error}</Alert> : null}

          {paymentDialog.summary ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1 }}>
              <Box>
                <Typography variant="caption" color="text.secondary">Total</Typography>
                <Typography sx={{ fontWeight: 900 }}>{formatCurrency(paymentDialog.summary.grandTotal)}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Paid</Typography>
                <Typography sx={{ fontWeight: 900 }}>{formatCurrency(paymentDialog.summary.totalPaid)}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary">Due</Typography>
                <Typography sx={{ fontWeight: 900 }}>{formatCurrency(paymentDialog.summary.balanceAmount)}</Typography>
              </Box>
            </Box>
          ) : null}

          <TextField
            fullWidth
            label="Amount"
            type="number"
            slotProps={{ htmlInput: { min: 0, step: '0.01' } }}
            value={paymentDialog.amount}
            onChange={(event) => setPaymentDialog((previous) => ({ ...previous, amount: event.target.value, error: '' }))}
            disabled={paymentDialog.loading || paymentDialog.submitting}
          />

          <TextField
            select
            fullWidth
            label="Payment Method"
            value={paymentDialog.method}
            onChange={(event) =>
              setPaymentDialog((previous) => ({ ...previous, method: event.target.value as PaymentMethod }))
            }
            disabled={paymentDialog.loading || paymentDialog.submitting}
          >
            <MenuItem value="cash">Cash</MenuItem>
            <MenuItem value="upi">UPI</MenuItem>
            <MenuItem value="card">Card</MenuItem>
            <MenuItem value="bank_transfer">Bank Transfer</MenuItem>
            <MenuItem value="other">Other</MenuItem>
          </TextField>

          <TextField
            fullWidth
            label="Reference"
            value={paymentDialog.reference}
            onChange={(event) => setPaymentDialog((previous) => ({ ...previous, reference: event.target.value }))}
            disabled={paymentDialog.loading || paymentDialog.submitting}
          />

          <TextField
            fullWidth
            multiline
            minRows={3}
            label="Notes"
            value={paymentDialog.notes}
            onChange={(event) => setPaymentDialog((previous) => ({ ...previous, notes: event.target.value }))}
            disabled={paymentDialog.loading || paymentDialog.submitting}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closePaymentDialog} disabled={paymentDialog.submitting}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => void submitPayment()}
            disabled={paymentDialog.loading || paymentDialog.submitting || !paymentDialog.amount}
          >
            {paymentDialog.submitting ? 'Saving…' : 'Save Payment'}
          </Button>
        </DialogActions>
      </Dialog>

      <TagGarmentsDialog
        batch={tagRow ? toTagBatch(tagRow) : null}
        open={Boolean(tagRow)}
        onClose={() => setTagRow(null)}
      />

      <DeliverOrderDialog
        open={deliveryOpen}
        batch={detailsBatch}
        onClose={() => setDeliveryOpen(false)}
        onDelivered={({ mode, deliveryPersonName }) => {
          setDeliveryOpen(false);
          setSnack(
            mode === 'delivery_person' && deliveryPersonName
              ? `Order handed over to ${deliveryPersonName}.`
              : 'Order delivered successfully.',
          );
          if (detailsBatch?.orderBatchId) {
            void refreshDetailsAndLists(detailsBatch.orderBatchId);
          }
        }}
      />

      <Snackbar open={Boolean(snack)} autoHideDuration={2800} onClose={() => setSnack('')} message={snack} />
    </Box>
  );
}
