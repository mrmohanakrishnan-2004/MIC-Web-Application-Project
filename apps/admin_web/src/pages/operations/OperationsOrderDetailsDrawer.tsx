import { useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, Drawer, IconButton, Stack, Typography } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

import type { ActiveOrder } from '../../types/operations';
import { fetchOperationsOrderCreator } from '../../services/operationsService';
import InProcessDetailsDrawer from '../shopkeeper/in-process/InProcessDetailsDrawer';
import { fetchOperationsOrderBatchForEdit } from '../shopkeeper/in-process/inProcessService';
import type { InProcessBatch } from '../shopkeeper/in-process/inProcessTypes';

type OrderReference = Pick<ActiveOrder, 'order_id' | 'order_number' | 'order_batch_id'>;

type Props = {
  order: OrderReference | null;
  open: boolean;
  onClose: () => void;
};

const adaptBatchForSelectedOrder = (
  batch: InProcessBatch,
  order: OrderReference,
): InProcessBatch => {
  const selectedService =
    batch.serviceOrders.find((serviceOrder) => serviceOrder.orderId === order.order_id) ??
    batch.services.find((serviceOrder) => serviceOrder.orderId === order.order_id) ??
    null;

  if (!selectedService) {
    return {
      ...batch,
      operationalOrderId: order.order_id,
      operationalOrderNumber: order.order_number,
      isServiceOrderRow: true,
      orderIds: order.order_number ? [order.order_number] : batch.orderIds,
      services: [],
      serviceOrders: [],
    };
  }

  return {
    ...batch,
    operationalOrderId: selectedService.orderId,
    operationalOrderNumber: selectedService.orderNumber,
    isServiceOrderRow: true,
    expectedDeliveryAt: selectedService.expectedDeliveryAt ?? batch.expectedDeliveryAt,
    expectedDeliveryTime: selectedService.expectedDeliveryTime ?? batch.expectedDeliveryTime,
    overallStage: selectedService.currentStage ?? selectedService.status ?? batch.overallStage,
    grandTotal: selectedService.subtotal,
    totalPieces: selectedService.pieceCount,
    orderIds: selectedService.orderNumber ? [selectedService.orderNumber] : [],
    services: [selectedService],
    serviceOrders: [selectedService],
  };
};

export default function OperationsOrderDetailsDrawer({ order, open, onClose }: Props) {
  const [batch, setBatch] = useState<InProcessBatch | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    if (!open || !order?.order_batch_id || !order.order_id) {
      setBatch(null);
      setError('');
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setBatch(null);
    setError('');
    setLoading(true);

    void Promise.all([
      fetchOperationsOrderBatchForEdit(order.order_batch_id),
      fetchOperationsOrderCreator(order.order_id).catch(() => null),
    ])
      .then(([nextBatch, creator]) => {
        if (cancelled) return;

        setBatch({
          ...adaptBatchForSelectedOrder(nextBatch, order),
          createdByEmployeeName: creator?.employeeName ?? nextBatch.createdByEmployeeName,
          createdByEmployeeCode: creator?.employeeCode ?? nextBatch.createdByEmployeeCode,
        });
      })
      .catch((nextError: unknown) => {
        if (cancelled) return;
        setError(nextError instanceof Error ? nextError.message : 'Unable to load order details.');
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, order]);

  if (!loading && !error) {
    return (
      <InProcessDetailsDrawer
        batch={batch}
        open={open}
        onClose={onClose}
        paymentSummaryOrderId={order?.order_id ?? null}
      />
    );
  }

  return (
    <Drawer anchor="right" open={open} onClose={onClose} slotProps={{ paper: { sx: { width: { xs: '100%', md: 620 } } } }}>
      <Box sx={{ p: 2.5 }}>
        <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 900 }}>
              Order Details
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {order?.order_number ?? '—'}
            </Typography>
          </Box>
          <IconButton onClick={onClose}>
            <CloseRoundedIcon />
          </IconButton>
        </Stack>
        {loading ? (
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <CircularProgress size={24} />
            <Typography color="text.secondary">Loading order details…</Typography>
          </Stack>
        ) : null}
        {error ? <Alert severity="error">{error}</Alert> : null}
      </Box>
    </Drawer>
  );
}
