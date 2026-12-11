import { useEffect, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

import { supabase } from '../../../lib/supabase';
import { formatCurrency } from './formatters';
import { markOrderBatchDelivered, markServiceOrderDelivered } from './inProcessService';
import type { InProcessBatch } from './inProcessTypes';

type DeliveryMode = 'customer_pickup' | 'delivery_person';

type Props = {
  open: boolean;
  batch: InProcessBatch | null;
  onClose: () => void;
  onDelivered: (summary: { deliveryDate: string; mode: DeliveryMode; deliveryPersonName?: string }) => void;
};

const todayDateIso = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export default function DeliverOrderDialog({ open, batch, onClose, onDelivered }: Props) {
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('customer_pickup');
  const [deliveryPersonName, setDeliveryPersonName] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [actualDeliveryDate, setActualDeliveryDate] = useState(todayDateIso);
  const [deliveryPersonOptions, setDeliveryPersonOptions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setDeliveryMode('customer_pickup');
    setDeliveryPersonName('');
    setDeliveryNotes('');
    setActualDeliveryDate(todayDateIso());
    setErrorMsg('');

    let active = true;
    void (async () => {
      try {
        const { data } = await supabase
          .from('employees')
          .select('employee_name')
          .eq('role', 'delivery_person')
          .eq('is_active', true)
          .order('employee_name');
        if (active && data) {
          setDeliveryPersonOptions(
            Array.from(new Set(data.map((r) => String(r.employee_name ?? '').trim()).filter(Boolean))),
          );
        }
      } catch {
        // Best-effort lookup; manual text entry still works.
      }
    })();

    return () => {
      active = false;
    };
  }, [open, batch?.orderBatchId]);

  const paymentStatus = (batch?.paymentStatus ?? '').toLowerCase();
  const balanceDue = Number(batch?.balanceAmount ?? 0);
  const hasPendingPayment =
    Boolean(batch) &&
    (balanceDue > 0 || (paymentStatus !== 'paid' && paymentStatus !== 'unavailable' && paymentStatus !== ''));
  const isUnpaid = paymentStatus === 'unpaid';

  const handleConfirm = async () => {
    if (!batch || submitting) return;

    if (!actualDeliveryDate || actualDeliveryDate > todayDateIso()) {
      setErrorMsg('Select a delivery date on or before today.');
      return;
    }

    if (deliveryMode === 'delivery_person' && !deliveryPersonName.trim()) {
      setErrorMsg('Please enter or select the Delivery Person name.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    try {
      if (batch.operationalOrderId) {
        await markServiceOrderDelivered(batch.operationalOrderId, actualDeliveryDate);
      } else {
        await markOrderBatchDelivered(batch.orderBatchId, actualDeliveryDate);
      }

      if (deliveryMode === 'delivery_person' && batch.orderBatchId) {
        const { error: handoverError } = await supabase.rpc('record_delivery_person_handover', {
          p_order_batch_id: batch.orderBatchId,
          p_delivery_person_name: deliveryPersonName.trim(),
          p_notes: deliveryNotes.trim() || null,
        });
        if (handoverError) {
          throw handoverError;
        }
      }

      onDelivered({
        deliveryDate: actualDeliveryDate,
        mode: deliveryMode,
        deliveryPersonName: deliveryMode === 'delivery_person' ? deliveryPersonName.trim() : undefined,
      });
    } catch (err) {
      setErrorMsg(
        err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
          ? err.message
          : 'Unable to mark order as delivered.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open && Boolean(batch)} onClose={submitting ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 900 }}>
        {hasPendingPayment
          ? (isUnpaid ? 'Unpaid Order Delivery Warning' : 'Partial Payment Delivery Warning')
          : 'Mark as Delivered'}
      </DialogTitle>
      <DialogContent dividers>
        {batch && (
          <Stack spacing={1.5}>
            {hasPendingPayment && (
              <Alert severity="warning">
                <Typography sx={{ fontWeight: 800 }}>
                  {isUnpaid ? 'This order is unpaid.' : 'This order has partial payment.'}
                </Typography>
                <Typography>Balance Due: {formatCurrency(batch.balanceAmount)}</Typography>
                <Typography>Do you still want to mark this order as delivered?</Typography>
              </Alert>
            )}

            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Typography variant="body2" color="text.secondary">Order Number</Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{batch.orderIds.join(', ')}</Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Typography variant="body2" color="text.secondary">Customer Name</Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{batch.customerName}</Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Typography variant="body2" color="text.secondary">Mobile Number</Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{batch.customerMobile}</Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Typography variant="body2" color="text.secondary">Total Pieces</Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{batch.totalPieces}</Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Typography variant="body2" color="text.secondary">Payment Status</Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{batch.paymentStatus.replaceAll('_', ' ')}</Typography>
            </Box>

            <Divider />

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 0.5 }}>
                Select Delivery Option
              </Typography>
              <RadioGroup
                row
                value={deliveryMode}
                onChange={(e) => {
                  setDeliveryMode(e.target.value as DeliveryMode);
                  setErrorMsg('');
                }}
              >
                <FormControlLabel value="customer_pickup" control={<Radio />} label="Customer Pickup" />
                <FormControlLabel value="delivery_person" control={<Radio />} label="Delivery Person" />
              </RadioGroup>
            </Box>

            {deliveryMode === 'delivery_person' && (
              <Stack spacing={1.5}>
                <Autocomplete
                  freeSolo
                  options={deliveryPersonOptions}
                  inputValue={deliveryPersonName}
                  onInputChange={(_, val) => {
                    setDeliveryPersonName(val);
                    setErrorMsg('');
                  }}
                  onChange={(_, selected) => {
                    if (typeof selected === 'string') setDeliveryPersonName(selected);
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Delivery Person Name"
                      size="small"
                      required
                      fullWidth
                      disabled={submitting}
                    />
                  )}
                />
                <TextField
                  label="Notes"
                  size="small"
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  fullWidth
                  multiline
                  minRows={2}
                  disabled={submitting}
                />
              </Stack>
            )}

            <TextField
              label="Actual Delivery Date"
              type="date"
              size="small"
              required
              fullWidth
              disabled={submitting}
              value={actualDeliveryDate}
              onChange={(event) => {
                setActualDeliveryDate(event.target.value);
                setErrorMsg('');
              }}
              slotProps={{ htmlInput: { max: todayDateIso() }, inputLabel: { shrink: true } }}
            />

            {errorMsg && <Alert severity="error">{errorMsg}</Alert>}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button
          variant="contained"
          color={hasPendingPayment ? 'warning' : 'primary'}
          onClick={() => void handleConfirm()}
          disabled={submitting}
        >
          {submitting
            ? 'Delivering...'
            : hasPendingPayment
              ? 'Deliver Anyway'
              : (deliveryMode === 'customer_pickup' ? 'Mark Order Delivered' : 'Confirm Delivery')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
