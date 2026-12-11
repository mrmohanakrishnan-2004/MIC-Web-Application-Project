import { useState } from 'react';
import { Box, Button, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from '@mui/material';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import QrCode2RoundedIcon from '@mui/icons-material/QrCode2Rounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import { alpha } from '@mui/material/styles';
import type { InProcessBatch } from './inProcessTypes';
import { isShopkeeperDeliveryEligible } from './formatters';
import { shopkeeperDebugEnabled } from '../shopkeeperDebug';

type Props = {
  batch: InProcessBatch;
  onViewDetails: (batch: InProcessBatch) => void;
  onTagGarments?: (batch: InProcessBatch) => void;
  onEditOrder?: (batch: InProcessBatch) => void;
  onRecordPayment?: (batch: InProcessBatch) => void;
  onPrintReceipt?: (batch: InProcessBatch) => void;
  onWhatsAppOrder?: (batch: InProcessBatch) => void;
  onMarkReady?: (orderId: string) => void;
  readyingOrderId?: string | null;
  onMarkDelivered?: (batch: InProcessBatch) => void;
  onRequestTransfer?: (batch: InProcessBatch) => void;
  canRequestTransfer?: (batch: InProcessBatch) => boolean;
  onApproveTransfer?: (batch: InProcessBatch) => void;
  onDispatchTransfer?: (batch: InProcessBatch) => void;
  onReceiveTransfer?: (batch: InProcessBatch) => void;
  onCancelTransfer?: (batch: InProcessBatch) => void;
  currentBranchId?: string | null;
  currentRole?: string | null;
};

const editableStages = new Set(['confirmed', 'received', 'waiting for washing', 'waiting for ironing']);
const readyEligibleStages = new Set([
  'received',
  'waiting for washing',
  'washing',
  'drying',
  'waiting for ironing',
  'ironing',
]);

const normalizedStage = (value: string | null | undefined) =>
  (value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');

const canAttemptEdit = (batch: InProcessBatch) =>
  batch.batchStatus === 'confirmed' &&
  batch.serviceOrders.every((order) => {
    const stage = normalizedStage(order.currentStage ?? order.status);
    return editableStages.has(stage);
  });

  const canAttemptDeliveredCorrection = (batch: InProcessBatch) =>
  ['completed', 'delivered'].includes(batch.batchStatus) &&
  Boolean(batch.createdByEmployeeCode);

export default function InProcessActionsMenu({
  batch,
  onViewDetails,
  onTagGarments,
  onEditOrder,
  onRecordPayment,
  onPrintReceipt,
  onWhatsAppOrder,
  onMarkReady,
  readyingOrderId,
  onMarkDelivered,
  onRequestTransfer,
  canRequestTransfer,
  onApproveTransfer,
  onDispatchTransfer,
  onReceiveTransfer,
  onCancelTransfer,
  currentBranchId,
  currentRole,
}: Props) {
  void onApproveTransfer;
  void onDispatchTransfer;
  void onReceiveTransfer;
  void onCancelTransfer;
  void currentBranchId;
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  const close = () => setAnchorEl(null);
  const isDraft = batch.batchStatus === 'draft';
  const isOperationsManager = currentRole === 'operations_manager';
  const hasReliableDetails = !batch.detailsLoadError;
  const isGlobalSearchResult = Boolean(batch.isGlobalSearch);
  const canUseOperationalActions = !isGlobalSearchResult ||
    (!isOperationsManager && batch.isGlobalSearchHydrated === true);
  const tagBranchAuthorized = !isGlobalSearchResult
    || Boolean(currentBranchId && batch.currentLocationBranchId && batch.currentLocationBranchId === currentBranchId);
  const isHistoricalOrder = batch.isHistorical === true;
  const requiresGlobalCapability = isGlobalSearchResult || isHistoricalOrder;
  const canUseCapabilityActions = !requiresGlobalCapability ||
    (!isOperationsManager && batch.actionCapabilities !== undefined);
  const hasTaggableServiceOrder = batch.serviceOrders.some((order) =>
    order.orderId && order.pieceCount > 0 && !['cancelled', 'delivered', 'completed'].includes(
      normalizedStage(order.currentStage ?? order.status),
    ),
  );
  const canPrintBagTags = !requiresGlobalCapability || batch.actionCapabilities?.canPrintBagTags === true;
  const canPrintGarmentTags = !requiresGlobalCapability || batch.actionCapabilities?.canPrintGarmentTags === true;
  const canTagGarments = hasReliableDetails &&
    (requiresGlobalCapability ? canUseCapabilityActions : canUseOperationalActions) &&
    (requiresGlobalCapability
      ? canUseCapabilityActions && (canPrintGarmentTags || canPrintBagTags)
      : tagBranchAuthorized) &&
    ['confirmed', 'partially completed'].includes(normalizedStage(batch.batchStatus)) &&
    batch.orderBatchId.length > 0 && batch.totalPieces > 0 && hasTaggableServiceOrder;
  const canWhatsAppOrder = hasReliableDetails && Boolean(onWhatsAppOrder) && Boolean(batch.orderBatchId);
  const editAllowed = canAttemptEdit(batch) || canAttemptDeliveredCorrection(batch);
  const canMarkDelivered = hasReliableDetails && canUseOperationalActions && isShopkeeperDeliveryEligible(batch);
  const canAttemptPayment = hasReliableDetails && !batch.paymentUnavailable && Boolean(onRecordPayment) && batch.paymentStatus !== 'paid';
  const canTransfer = hasReliableDetails && canUseOperationalActions && Boolean(onRequestTransfer && canRequestTransfer?.(batch));
  const canEditOrder = hasReliableDetails && Boolean(onEditOrder) && (isOperationsManager ? batch.batchStatus === 'confirmed' : editAllowed);
  if (shopkeeperDebugEnabled) {
    console.debug('[DELIVERY DEBUG]', {
      batchId: batch.orderBatchId,
      orderNumbers: batch.orderIds,
      batchStatus: batch.batchStatus,
      overallStage: batch.overallStage,
      paymentStatus: batch.paymentStatus,
      balance: batch.balanceAmount,
      deliveredAt: (batch as InProcessBatch & { deliveredAt?: string | null }).deliveredAt ?? null,
      serviceOrders: batch.serviceOrders.map(({ orderId, currentStage, status }) => ({ orderId, currentStage, status })),
      canDeliver: canMarkDelivered,
      finalDisabled: !onMarkDelivered || !canMarkDelivered,
    });
  }
  const readyOrder = canUseCapabilityActions
    ? batch.serviceOrders.find((order) => hasReliableDetails && (!batch.operationalOrderId || order.orderId === batch.operationalOrderId) && readyEligibleStages.has(normalizedStage(order.currentStage ?? order.status)))
    : null;
  const canMarkReady = Boolean(readyOrder) &&
    (requiresGlobalCapability ? batch.actionCapabilities?.canMarkReady === true : true);
  const isMarkingReady = Boolean(readyOrder && readyingOrderId === readyOrder.orderId);

  const menuItems = [
    { label: 'View Details', icon: <VisibilityRoundedIcon fontSize="small" />, enabled: true, action: () => onViewDetails(batch) },
    ...(canTransfer
      ? [{ label: 'Branch Transfer', icon: <SwapHorizRoundedIcon fontSize="small" />, enabled: true, action: () => onRequestTransfer?.(batch) }]
      : []),
    ...(canWhatsAppOrder
      ? [{ label: 'WhatsApp', icon: <WhatsAppIcon fontSize="small" />, enabled: true, action: () => onWhatsAppOrder?.(batch) }]
      : []),
    ...(canAttemptPayment
      ? [{ label: 'Record Payment', icon: <PaymentsRoundedIcon fontSize="small" />, enabled: true, action: () => onRecordPayment?.(batch) }]
      : []),
    ...(canMarkReady && readyOrder && onMarkReady
      ? [{ label: isMarkingReady ? 'Marking…' : 'Mark Ready', icon: <CheckCircleRoundedIcon fontSize="small" />, enabled: !isMarkingReady && !readyingOrderId, action: () => onMarkReady(readyOrder.orderId) }]
      : []),
    ...(canMarkDelivered
      ? [{ label: 'Deliver', icon: <CheckCircleRoundedIcon fontSize="small" />, enabled: true, action: () => onMarkDelivered?.(batch) }]
      : []),
    ...(canTagGarments
      ? [{ label: 'Print Tags', icon: <QrCode2RoundedIcon fontSize="small" />, enabled: true, action: () => onTagGarments?.(batch) }]
      : []),
    ...(isDraft
      ? [{ label: 'Add Garments', icon: <EditRoundedIcon fontSize="small" />, enabled: Boolean(onEditOrder), action: () => onEditOrder?.(batch) }]
      : []),
    ...(isDraft
      ? []
      : [{ label: 'Print Receipt', icon: <PrintRoundedIcon fontSize="small" />, enabled: hasReliableDetails && batch.serviceOrders.length > 0, action: () => onPrintReceipt?.(batch) }]),
    ...(isDraft
      ? []
      : [{ label: 'Edit Order', icon: <EditRoundedIcon fontSize="small" />, enabled: canEditOrder, action: () => onEditOrder?.(batch) }]),
  ];

  return (
    <>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 0.6,
          width: '100%',
          minHeight: 92,
          py: 0.5,
        }}
      >
        <Tooltip title="Actions">
          <IconButton size="small" onClick={(event) => setAnchorEl(event.currentTarget)} sx={{ width: 32, height: 32 }}>
            <MoreVertRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>

        <Tooltip title={canMarkDelivered ? 'Deliver Order' : 'Order is not yet eligible for delivery'}>
          <span>
            <Button
              variant="outlined"
              size="small"
              disabled={!onMarkDelivered || !canMarkDelivered}
              onClick={() => onMarkDelivered?.(batch)}
              sx={{
                minWidth: 78,
                height: 28,
                px: 1.1,
                borderRadius: 999,
                fontSize: '0.7rem',
                fontWeight: 900,
                lineHeight: 1,
                textTransform: 'none',
                whiteSpace: 'nowrap',
              }}
            >
              Deliver
            </Button>
          </span>
        </Tooltip>

        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
          {canWhatsAppOrder && (
            <Tooltip title="Send WhatsApp">
              <IconButton
                aria-label="Send WhatsApp"
                onClick={() => onWhatsAppOrder?.(batch)}
                sx={{
                  width: 32,
                  height: 32,
                  border: '1px solid',
                  borderColor: '#25D366',
                  color: '#25D366',
                  bgcolor: alpha('#25D366', 0.06),
                  '&:hover': {
                    bgcolor: alpha('#25D366', 0.14),
                    borderColor: '#25D366',
                  },
                }}
              >
                <WhatsAppIcon fontSize="small" sx={{ fontSize: 18, color: '#25D366' }} />
              </IconButton>
            </Tooltip>
          )}

          {canAttemptPayment && (
            <Tooltip title="Record Payment">
              <IconButton
                aria-label="Record Payment"
                onClick={() => onRecordPayment?.(batch)}
                sx={{
                  width: 32,
                  height: 32,
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                  '&:hover': {
                    bgcolor: 'action.hover',
                  },
                }}
              >
                <PaymentsRoundedIcon fontSize="small" sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          )}
        </Box>

        <Menu anchorEl={anchorEl} open={open} onClose={close}>
          {menuItems.map((item) => (
            <MenuItem
              key={item.label}
              disabled={!item.enabled}
              onClick={() => {
                close();
                item.action?.();
              }}
            >
              <ListItemIcon>{item.icon}</ListItemIcon>
              <ListItemText primary={item.label} />
            </MenuItem>
          ))}
        </Menu>
      </Box>
    </>
  );
}
