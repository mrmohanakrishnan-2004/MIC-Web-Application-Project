import { Alert, Box, Button, Checkbox, FormControlLabel, MenuItem, Paper, TextField, Tooltip, Typography } from '@mui/material';
import LocalLaundryServiceOutlinedIcon from '@mui/icons-material/LocalLaundryServiceOutlined';
import { useEffect, useRef, useState } from 'react';
import type { FabCartItem, FabCustomer, FabDeliveryType, FabOrderSummary, FabServiceGroupStatus, FabServiceGroupTab } from './fabUiTypes';
import { FabCartItemRow } from './FabCartItemRow';
import { FabOrderSummary as FabOrderSummaryPanel } from './FabOrderSummary';

export function FabOrderCartHeaderCards({
  customer,
  orderId,
  orderDateLabel,
  branchName,
  activeBagLabel,
}: {
  customer?: FabCustomer | null;
  orderId?: string;
  orderDateLabel?: string;
  branchName?: string;
  activeBagLabel: string;
}) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 0.35, px: 0.5, pt: 0.15, pb: 0.3, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', minWidth: 0 }}>
      <Tooltip title={customer ? customer.name : 'No customer selected'}>
        <Box sx={{ minWidth: 0, px: 1, py: 0.22, border: '1px solid', borderColor: 'divider', borderRadius: 0.5, bgcolor: 'background.paper', overflow: 'hidden' }}>
          <Typography variant="caption" color="text.secondary">Customer</Typography>
          <Typography variant="body2" sx={{ fontWeight: 800, lineHeight: 1.15 }} noWrap>
            {customer ? customer.name : 'No customer selected'}
          </Typography>
          {customer && <Typography variant="caption" color="text.secondary" noWrap>{customer.mobile}</Typography>}
        </Box>
      </Tooltip>
      <Tooltip title={orderId ?? activeBagLabel}>
        <Box sx={{ minWidth: 0, px: 1, py: 0.22, border: '1px solid', borderColor: 'divider', borderRadius: 0.5, overflow: 'hidden' }}>
          <Typography variant="caption" color="text.secondary">Order ID</Typography>
          <Typography variant="body2" sx={{ fontWeight: 900, lineHeight: 1.15, fontSize: 15.5 }} noWrap>{orderId ?? activeBagLabel}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.2, lineHeight: 1.05 }} noWrap>
            {orderDateLabel}
          </Typography>
        </Box>
      </Tooltip>
      <Tooltip title={branchName ?? 'Assigned branch'}>
        <Box sx={{ minWidth: 0, px: 1, py: 0.22, border: '1px solid', borderColor: 'divider', borderRadius: 0.5, overflow: 'hidden' }}>
          <Typography variant="caption" color="text.secondary">Branch</Typography>
          <Typography variant="body2" sx={{ fontWeight: 900, lineHeight: 1.15 }} noWrap>{branchName ?? 'Assigned branch'}</Typography>
        </Box>
      </Tooltip>
    </Box>
  );
}

export function FabOrderCart({
  customer,
  orderId,
  orderDateLabel,
  branchName,
  orderDate,
  items,
  validationItems,
  summary,
  paymentSummary,
  paymentNotice,
  canEditFinancial = true,
  canAddAnotherService = true,
  canSaveOrderChanges = true,
  canEditLocallyWithoutSave = false,
  deliveryType,
  isExpressDelivery,
  notes,
  completed,
  editingPriceKey,
  activeCartItemKey,
  serviceGroups,
  activeGroupStatus,
  activeBagLabel,
  activeServiceLabel,
  showStainControls,
  orderConfirmed,
  onDeliveryTypeChange,
  onExpressDeliveryChange,
  onOrderDateChange,
  onNotesChange,
  onStartPriceEdit,
  onCancelPriceEdit,
  onConfirmPriceEdit,
  onResetPrice,
  onIncrease,
  onDecrease,
  onQuantityChange = () => undefined,
  onIncreaseStains,
  onDecreaseStains,
  onDelete,
  onActivateItem,
  onSaveDraft,
  onSaveOrder,
  onAddAnotherGarment,
  onEditOrder,
  onAddAnotherService,
  onSaveConfirmedOrder,
  onCancelEdit,
  showHeaderCards,
}: {
  customer?: FabCustomer | null;
  orderId?: string;
  orderDateLabel?: string;
  branchName?: string;
  orderDate: string;
  items: FabCartItem[];
  validationItems?: FabCartItem[];
  summary: FabOrderSummary;
  paymentSummary?: { totalPaid: number; balanceAmount: number; paymentStatus: string };
  paymentNotice?: string;
  canEditFinancial?: boolean;
  canAddAnotherService?: boolean;
  canSaveOrderChanges?: boolean;
  canEditLocallyWithoutSave?: boolean;
  deliveryType: FabDeliveryType;
  isExpressDelivery: boolean;
  notes: string;
  completed: boolean;
  editingPriceKey: string | null;
  activeCartItemKey: string | null;
  serviceGroups: FabServiceGroupTab[];
  activeServiceGroupId: string | null;
  activeGroupStatus: FabServiceGroupStatus;
  activeBagLabel: string;
  activeServiceLabel: string;
  showStainControls: boolean;
  orderConfirmed: boolean;
  hasUnsavedChanges?: boolean;
  onDeliveryTypeChange: (value: FabDeliveryType) => void;
  onExpressDeliveryChange: (value: boolean) => void;
  onOrderDateChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onStartPriceEdit: (key: string) => void;
  onCancelPriceEdit: () => void;
  onConfirmPriceEdit: (key: string, price: number) => void;
  onResetPrice: (key: string) => void;
  onIncrease: (key: string) => void;
  onDecrease: (key: string) => void;
  onQuantityChange?: (key: string, quantity: number) => void;
  onIncreaseStains: (key: string) => void;
  onDecreaseStains: (key: string) => void;
  onDelete: (key: string) => void;
  onActivateItem: (key: string) => void;
  onSaveDraft?: () => void;
  onSaveOrder: () => void;
  onAddAnotherGarment?: () => void;
  onSelectServiceGroup: (groupId: string) => void;
  onEditOrder: () => void;
  onAddAnotherService: () => void;
  onSaveConfirmedOrder: () => void;
  onCancelEdit: () => void;
  onChangeService?: () => void;
  showHeaderCards?: boolean;
}) {
  const cartScrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);
  const saveValidationItems = validationItems ?? items;
  const hasIncompletePrice = saveValidationItems.some((item) => item.requiresPriceEdit);
  const hasPriceUnavailable = saveValidationItems.some((item) => item.priceUnavailable);

  const updateScrollIndicators = () => {
    const node = cartScrollerRef.current;
    if (!node) return;
    setCanScrollUp(node.scrollTop > 2);
    setCanScrollDown(node.scrollTop + node.clientHeight < node.scrollHeight - 2);
  };

  useEffect(() => {
    updateScrollIndicators();
  }, [items.length, activeCartItemKey]);

  useEffect(() => {
    const node = cartScrollerRef.current;
    if (!node) return;
    const resizeObserver = new ResizeObserver(updateScrollIndicators);
    resizeObserver.observe(node);
    return () => resizeObserver.disconnect();
  }, []);

  useEffect(() => {
    if (!activeCartItemKey) return;
    const target = cartScrollerRef.current?.querySelector(`[data-cart-key="${CSS.escape(activeCartItemKey)}"]`);
    if (!(target instanceof HTMLElement)) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeCartItemKey, items]);

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 0,
        borderRadius: 1,
        width: '100%',
        minWidth: 0,
        maxWidth: '100%',
        height: '100%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxSizing: 'border-box',
        bgcolor: 'background.paper',
      }}
    >
      {showHeaderCards !== false && (
        <FabOrderCartHeaderCards
          customer={customer}
          orderId={orderId}
          orderDateLabel={orderDateLabel ?? orderDate}
          branchName={branchName}
          activeBagLabel={activeBagLabel}
        />
      )}

      <Box sx={{ position: 'relative', flex: '1 1 auto', minHeight: 0, minWidth: 0, overflow: 'hidden', bgcolor: 'grey.50' }}>
        <Box
          ref={cartScrollerRef}
          onScroll={updateScrollIndicators}
          sx={{
            height: '100%',
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            px: 0.9,
            py: 0.18,
            bgcolor: 'grey.50',
            alignContent: 'start',
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {items.length === 0 ? (
            <Box sx={{ minHeight: 150, display: 'grid', placeItems: 'center', textAlign: 'center', color: 'text.secondary', py: 2 }}>
              <Box>
                <LocalLaundryServiceOutlinedIcon sx={{ fontSize: 36, opacity: 0.65, mb: 0.5 }} />
                <Typography sx={{ fontWeight: 800, color: 'text.primary' }}>
                  {serviceGroups.some((group) => group.pieces > 0) ? 'No garments added to this service' : 'No garments added'}
                </Typography>
                <Typography variant="body2">Select a service and click a garment</Typography>
              </Box>
            </Box>
          ) : (
            <Box>
              {items.map((item) => (
                <FabCartItemRow
                  key={item.key}
                  item={item}
                  isActive={activeCartItemKey === item.key}
                  isEditing={editingPriceKey === item.key}
                  canEdit={activeGroupStatus !== 'saved'}
                  canEditFinancial={canEditFinancial}
                  showStainControls={showStainControls}
                  isExpressDelivery={isExpressDelivery}
                  serviceLabel={activeServiceLabel}
                  onActivate={() => onActivateItem(item.key)}
                  onStartEdit={() => onStartPriceEdit(item.key)}
                  onCancelEdit={onCancelPriceEdit}
                  onConfirmPrice={(price) => onConfirmPriceEdit(item.key, price)}
                  onResetPrice={() => onResetPrice(item.key)}
                  onIncrease={() => onIncrease(item.key)}
                  onDecrease={() => onDecrease(item.key)}
                  onQuantityChange={(quantity) => onQuantityChange(item.key, quantity)}
                  onIncreaseStains={() => onIncreaseStains(item.key)}
                  onDecreaseStains={() => onDecreaseStains(item.key)}
                  onDelete={() => onDelete(item.key)}
                />
              ))}
              {onAddAnotherGarment && (
                <Button
                  type="button"
                  variant="outlined"
                  fullWidth
                  onClick={onAddAnotherGarment}
                  sx={{ mt: 0.75, mb: 0.75, minHeight: 42, fontWeight: 900 }}
                >
                  Add Another Garment
                </Button>
              )}
            </Box>
          )}
        </Box>
        {canScrollUp && (
          <Box sx={{ pointerEvents: 'none', position: 'absolute', top: 0, left: 0, right: 0, height: 24, background: 'linear-gradient(to bottom, rgba(0,0,0,0.12), rgba(0,0,0,0))' }} />
        )}
        {canScrollDown && (
          <Box sx={{ pointerEvents: 'none', position: 'absolute', bottom: 0, left: 0, right: 0, height: 28, background: 'linear-gradient(to top, rgba(0,96,128,0.16), rgba(0,96,128,0))' }} />
        )}
      </Box>

      <Box
        sx={{
          minHeight: 0,
          maxHeight: 'min(440px, 58vh)',
          flex: '0 0 auto',
          overflowY: 'auto',
          overflowX: 'hidden',
          borderTop: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          position: 'sticky',
          bottom: 0,
          flexShrink: 0,
          scrollbarWidth: 'none',
          '&::-webkit-scrollbar': { display: 'none' },
        }}
      >
      <Box sx={{ minHeight: 0, overflow: 'hidden' }}>
        <FabOrderSummaryPanel summary={summary} />
      </Box>
      {paymentSummary && (
        <Box sx={{ px: 1.25, py: 0.55, display: 'grid', gap: 0.35, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography sx={{ fontSize: 12, fontWeight: 900 }}>Payment Summary</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 0.5 }}>
            <Typography sx={{ fontSize: 11.5 }}>Paid ₹{paymentSummary.totalPaid.toFixed(2)}</Typography>
            <Typography sx={{ fontSize: 11.5 }}>Balance ₹{paymentSummary.balanceAmount.toFixed(2)}</Typography>
            <Typography sx={{ fontSize: 11.5, textTransform: 'capitalize' }}>{paymentSummary.paymentStatus.replace(/_/g, ' ')}</Typography>
          </Box>
          {paymentNotice && <Alert severity={canEditFinancial ? 'info' : 'warning'} sx={{ py: 0 }}>{paymentNotice}</Alert>}
        </Box>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '150px minmax(0, 1fr)' }, gap: { xs: 0.65, sm: 0.9 }, alignItems: { xs: 'stretch', sm: 'center' }, px: 1.25, py: 0.75, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', boxSizing: 'border-box', overflow: 'visible' }}>
        <FormControlLabel
          control={<Checkbox size="small" checked={isExpressDelivery} onChange={(event) => onExpressDeliveryChange(event.target.checked)} sx={{ p: 0.25 }} />}
          label="Express Delivery"
          disabled={!canEditFinancial}
          sx={{ m: 0, minHeight: 40, px: 0.35, borderRadius: 0.5, bgcolor: isExpressDelivery ? 'rgba(255, 193, 7, 0.16)' : 'transparent', '& .MuiFormControlLabel-label': { fontSize: 12.2, fontWeight: 700 } }}
        />
        <TextField select size="small" value={deliveryType} onChange={(event) => onDeliveryTypeChange(event.target.value as FabDeliveryType)} fullWidth slotProps={{ htmlInput: { 'aria-label': 'Delivery Type' } }} sx={{ '& .MuiInputBase-root': { height: 40 } }}>
          <MenuItem value="customer_pickup">Walk In</MenuItem>
          <MenuItem value="home_delivery">Home Delivery</MenuItem>
        </TextField>
      </Box>

      <Box sx={{ px: 1.25, pt: 0.55, pb: 0.75, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', boxSizing: 'border-box', overflow: 'visible' }}>
        <TextField
          label="Notes"
          size="small"
          multiline
          rows={1}
          value={notes}
          onChange={(event) => onNotesChange(event.target.value)}
          fullWidth
          slotProps={{ inputLabel: { shrink: true } }}
          sx={{
            '& .MuiInputBase-root': { minHeight: 48, maxHeight: 58, alignItems: 'flex-start', boxSizing: 'border-box', overflow: 'hidden' },
            '& textarea': { resize: 'none', boxSizing: 'border-box', overflowY: 'auto !important', scrollbarWidth: 'none' },
            '& textarea::-webkit-scrollbar': { display: 'none' },
          }}
        />
      </Box>

      <Box sx={{ display: 'grid', gap: 0.75, px: 1.25, pt: 0.85, pb: 1.25, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', boxSizing: 'border-box' }}>
        {orderConfirmed && activeGroupStatus === 'editing' ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr minmax(140px, 0.75fr)', gap: 1 }}>
            <Button variant="outlined" onClick={onCancelEdit} sx={{ minHeight: 46 }}>Cancel Edit</Button>
            <Button variant="contained" onClick={onSaveConfirmedOrder} disabled={!canSaveOrderChanges || saveValidationItems.length === 0 || completed || hasIncompletePrice || hasPriceUnavailable} sx={{ minHeight: 46, fontWeight: 950 }}>
              Save Changes
            </Button>
            <TextField type="date" size="small" label="Order Date" value={orderDate} onChange={(event) => onOrderDateChange(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ '& .MuiInputBase-root': { minHeight: 46 } }} />
          </Box>
        ) : (
          <Box sx={{ display: 'grid', gap: 0.75 }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
              <Button variant="outlined" onClick={onEditOrder} disabled={!canSaveOrderChanges && !canEditLocallyWithoutSave} sx={{ minHeight: 42 }}>Edit Order</Button>
              <Button variant="contained" onClick={onAddAnotherService} disabled={!canAddAnotherService || !canEditFinancial || (!canSaveOrderChanges && !canEditLocallyWithoutSave)} sx={{ minHeight: 42 }}>Add Another Service</Button>
            </Box>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: onSaveDraft ? 'minmax(0, 1fr) minmax(0, 1fr) minmax(140px, 0.75fr)' : 'minmax(0, 1fr) minmax(140px, 0.75fr)',
                gap: 1,
              }}
            >
              {onSaveDraft && (
                <Button variant="outlined" onClick={onSaveDraft} disabled={!canSaveOrderChanges || completed || hasIncompletePrice || hasPriceUnavailable} sx={{ minHeight: 46, fontWeight: 900 }}>
                  Save Draft
                </Button>
              )}
              <Button
                variant="contained"
                onClick={onSaveOrder}
                disabled={!canSaveOrderChanges || saveValidationItems.length === 0 || completed || hasIncompletePrice || hasPriceUnavailable}
                sx={{ minHeight: 46, fontWeight: 950 }}
              >
                Save Order
              </Button>
              <TextField type="date" size="small" label="Order Date" value={orderDate} onChange={(event) => onOrderDateChange(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} sx={{ '& .MuiInputBase-root': { minHeight: 46 } }} />
            </Box>
          </Box>
        )}
      </Box>
      </Box>
    </Paper>
  );
}
