import { useEffect, useId, useState } from 'react';
import {
  Button,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';

import type { ActiveOrder } from '../../../types/operations';
import type { InProcessBatch } from '../../shopkeeper/in-process/inProcessTypes';
import ReceiptPreviewDialog from '../../shopkeeper/in-process/ReceiptPreviewDialog';
import { fetchOperationsOrderBatchForEdit, fetchOrderBatchForEdit } from '../../shopkeeper/in-process/inProcessService';
import DeliverOrderDialog from '../../shopkeeper/in-process/DeliverOrderDialog';
import { isShopkeeperDeliveryEligible } from '../../shopkeeper/in-process/formatters';
import { PaymentWorkflowDialog } from '../../shopkeeper/payment/PaymentWorkflowDialog';
import type { ConfirmedOrderBatchResult } from '../../shopkeeper/payment/paymentTypes';
import TagGarmentsDialog from '../../shopkeeper/tagging/TagGarmentsDialog';
import type { ReadyTransition } from '../../../services/orderService';

type ActionOrder = Pick<ActiveOrder, 'order_id' | 'order_batch_id' | 'order_number' | 'current_stage'>;

type Props<T extends ActionOrder> = {
  onUpdated?: () => void;
  order: T;
  onOpenDetails?: (order: T) => void;
  onBranchTransfer?: (order: T) => void;
  onEditOrder?: (order: T) => void;
  onMarkReady?: (order: T, readyType: ReadyTransition) => void;
  onWhatsAppOrder?: (order: T) => void | Promise<void>;
  requireIroningStage?: boolean;
  readyOrderId?: string | null;
};

const editableStages = new Set(['confirmed', 'received', 'waiting_for_washing', 'waiting_for_ironing']);

const scopeBatchToOrder = (batch: InProcessBatch, order: ActionOrder): InProcessBatch => {
  const service = batch.serviceOrders.find((item) => item.orderId === order.order_id)
    ?? batch.services.find((item) => item.orderId === order.order_id);
  if (!service) return batch;

  return {
    ...batch,
    operationalOrderId: service.orderId,
    operationalOrderNumber: service.orderNumber,
    isServiceOrderRow: true,
    orderIds: service.orderNumber ? [service.orderNumber] : [],
    totalPieces: service.pieceCount,
    grandTotal: service.subtotal,
    overallStage: service.currentStage ?? service.status ?? batch.overallStage,
    services: [service],
    serviceOrders: [service],
  };
};

export default function OperationsOrderActionsMenu<T extends ActionOrder>({
  onUpdated,
  order,
  onOpenDetails,
  onBranchTransfer,
  onEditOrder,
  onMarkReady,
  onWhatsAppOrder,
  requireIroningStage = false,
  readyOrderId,
}: Props<T>) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [loadedBatch, setLoadedBatch] = useState<InProcessBatch | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const open = Boolean(anchorEl);
  const menuId = useId();

  // Both controls intentionally stay available. The backend status transition is
  // the same for a service order, and disabling one based on the current stage
  // made washing-only orders impossible to operate consistently.
  const normalizedStage = (order.current_stage ?? '').trim().toLowerCase();
  const canMarkWashingReady = Boolean(onMarkReady) && ['waiting_for_washing', 'washing'].includes(normalizedStage);
  const canMarkIroningReady = Boolean(onMarkReady) && ((!requireIroningStage && canMarkWashingReady) || ['waiting_for_ironing', 'ironing'].includes(normalizedStage));
  const isPendingReady = readyOrderId === order.order_id;
  const canEditOrder = Boolean(onEditOrder)
    && loadedBatch?.batchStatus === 'confirmed'
    && loadedBatch.serviceOrders.every((item) => editableStages.has(String(item.currentStage ?? item.status ?? '').trim().toLowerCase()));
  const canBranchTransfer = Boolean(onBranchTransfer) && Boolean(order.order_batch_id);
  const canWhatsAppOrder = Boolean(onWhatsAppOrder) && Boolean(order.order_batch_id);

  useEffect(() => {
    setLoadedBatch(null);
    setAnchorEl(null);
    setActionError(null);
  }, [order.order_batch_id, order.order_id]);

  const loadBatch = async () => {
    if (!order.order_batch_id || loadingBatch) return;
    setLoadingBatch(true);
    setActionError(null);
    try {
      try {
        setLoadedBatch(await fetchOperationsOrderBatchForEdit(order.order_batch_id));
      } catch (operationsError) {
        // Keep queue actions usable when a staging database has the older OM
        // batch RPC deployed but the shopkeeper batch RPC is available.
        try {
          setLoadedBatch(await fetchOrderBatchForEdit(order.order_batch_id));
        } catch {
          throw operationsError;
        }
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to load order actions.');
    } finally {
      setLoadingBatch(false);
    }
  };

  const confirmedBatch = (batch: InProcessBatch): ConfirmedOrderBatchResult => ({
    orderBatchId: batch.orderBatchId,
    orderBatchNumber: null,
    batch_status: batch.batchStatus,
    confirmed_at: null,
    customer_id: '',
    branch_id: batch.branchId,
    total_operational_orders: batch.serviceOrders.length,
    total_pieces: batch.totalPieces,
    base_subtotal: batch.grandTotal,
    express_charge_total: 0,
    grand_total: batch.grandTotal,
    child_orders: batch.serviceOrders.map((child) => ({
      order_id: child.orderId,
      order_number: child.orderNumber,
      service_id: child.serviceId,
      service_code: child.serviceCode,
      service_name: child.serviceName,
      is_express: false,
      total_pieces: child.pieceCount,
      base_subtotal: child.subtotal,
      express_charge_total: 0,
      final_total: child.subtotal,
      current_stage: child.currentStage ?? '',
      status: child.status ?? '',
    })),
  });

  const canDeliver = loadedBatch ? isShopkeeperDeliveryEligible(loadedBatch) : false;
  const canRecordPayment = Boolean(loadedBatch && loadedBatch.balanceAmount > 0);
  const selectedBatch = loadedBatch ? scopeBatchToOrder(loadedBatch, order) : null;
  const canPrintTag = Boolean(selectedBatch && selectedBatch.serviceOrders.length > 0);

  const leadingItems = [
    ...(onOpenDetails
      ? [{
          label: 'View Details',
          icon: <VisibilityRoundedIcon fontSize="small" />,
          enabled: true,
          action: () => onOpenDetails(order),
        }]
      : []),
    ...(canBranchTransfer
      ? [{
          label: 'Branch Transfer',
          icon: <SwapHorizRoundedIcon fontSize="small" />,
          enabled: true,
          action: () => onBranchTransfer?.(order),
        }]
      : []),
    ...(canWhatsAppOrder
      ? [{
          label: 'WhatsApp',
          icon: <WhatsAppIcon fontSize="small" />,
          enabled: true,
          action: () => onWhatsAppOrder?.(order),
        }]
      : []),
  ];

  return (
    <>
      <Tooltip title="Actions">
        <span>
          <Button
            size="small"
            variant="outlined"
            aria-label={`Actions for ${order.order_number}`}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={open ? menuId : undefined}
            endIcon={<ExpandMoreRoundedIcon fontSize="small" />}
            onClick={(event) => {
              event.stopPropagation();
              setAnchorEl(event.currentTarget);
              void loadBatch();
            }}
            sx={{ whiteSpace: 'nowrap' }}
          >
            Actions
          </Button>
        </span>
      </Tooltip>

      <Menu
        slotProps={{list: {id: menuId, 'aria-label': `Actions for ${order.order_number}`}}}
        anchorEl={anchorEl}
        open={open}
        onClose={() => setAnchorEl(null)}
        keepMounted
      >
        {loadingBatch ? <MenuItem disabled><CircularProgress size={16} sx={{ mr: 1 }} />Loading actions…</MenuItem> : null}
        {leadingItems.map((item) => (
          <MenuItem
            key={item.label}
            disabled={!item.enabled}
            onClick={(event) => {
              event.stopPropagation();
              setAnchorEl(null);
              item.action?.();
            }}
          >
            <ListItemIcon>{item.icon}</ListItemIcon>
            <ListItemText primary={item.label} />
          </MenuItem>
        ))}
        {loadedBatch && canRecordPayment ? (
          <MenuItem onClick={() => { setAnchorEl(null); setPaymentOpen(true); }}>
            <ListItemIcon><PaymentsRoundedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary="Record Payment" />
          </MenuItem>
        ) : null}
        {onEditOrder ? (
          <MenuItem disabled={!loadedBatch || !canDeliver} onClick={() => { setAnchorEl(null); setDeliveryOpen(true); }}>
            <ListItemIcon><CheckCircleRoundedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary="Deliver" />
          </MenuItem>
        ) : null}
        {loadedBatch ? (
          <MenuItem disabled={!loadedBatch || !canPrintTag} onClick={() => { setAnchorEl(null); setTagOpen(true); }}>
            <ListItemIcon><QrCode2RoundedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary="Print Tags" />
          </MenuItem>
        ) : null}
        {onEditOrder ? (
          <MenuItem disabled={!loadedBatch || loadedBatch.serviceOrders.length === 0} onClick={() => { setAnchorEl(null); setReceiptOpen(true); }}>
            <ListItemIcon><PrintRoundedIcon fontSize="small" /></ListItemIcon>
            <ListItemText primary="Print Receipt" />
          </MenuItem>
        ) : null}
        {onEditOrder ? (
          <MenuItem
            disabled={!loadedBatch || loadedBatch.batchStatus === 'draft' || !canEditOrder}
            onClick={() => {
              setAnchorEl(null);
              onEditOrder?.(order);
            }}
          >
            <ListItemIcon>
              <EditRoundedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Edit Order" />
          </MenuItem>
        ) : null}
        {onMarkReady ? (
          <>
            <MenuItem
              disabled={!canMarkWashingReady || isPendingReady}
              onClick={() => { setAnchorEl(null); onMarkReady(order, 'washing'); }}
            >
              <ListItemIcon><CheckCircleRoundedIcon fontSize="small" /></ListItemIcon>
              <ListItemText primary={isPendingReady ? 'Marking…' : 'Washing Ready'} />
            </MenuItem>
            <MenuItem
              disabled={!canMarkIroningReady || isPendingReady}
              onClick={() => { setAnchorEl(null); onMarkReady(order, 'ironing'); }}
            >
              <ListItemIcon><CheckCircleRoundedIcon fontSize="small" /></ListItemIcon>
              <ListItemText primary={isPendingReady ? 'Marking…' : 'Ironing Ready'} />
            </MenuItem>
          </>
        ) : null}
      </Menu>

      {actionError ? <Typography color="error" variant="caption" sx={{ display: 'block', mt: 0.5 }}>{actionError}</Typography> : null}

      <PaymentWorkflowDialog
        open={paymentOpen}
        confirmedBatch={selectedBatch ? confirmedBatch(selectedBatch) : null}
        customerName={selectedBatch?.customerName ?? 'Customer'}
        customerMobile={selectedBatch?.customerMobile ?? ''}
        branchName={selectedBatch?.branchName ?? ''}
        branchId={selectedBatch?.branchId ?? null}
        orderDate={selectedBatch?.orderDate || selectedBatch?.placedAt || ''}
        serviceOrderId={order.order_id}
        onFinish={() => { setPaymentOpen(false); onUpdated?.(); }}
      />
      <TagGarmentsDialog batch={selectedBatch} open={tagOpen} onClose={() => setTagOpen(false)} />
      <ReceiptPreviewDialog batch={selectedBatch} open={receiptOpen} onClose={() => setReceiptOpen(false)} />
      <DeliverOrderDialog
        open={deliveryOpen}
        batch={loadedBatch}
        onClose={() => setDeliveryOpen(false)}
        onDelivered={() => {
          onUpdated?.();
          setDeliveryOpen(false);
          setAnchorEl(null);
        }}
      />
    </>
  );
}
