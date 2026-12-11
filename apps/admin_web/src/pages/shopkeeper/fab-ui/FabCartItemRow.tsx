import { Box, Chip, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { FabCartItem } from './fabUiTypes';
import { calculateLineTotal, validatePriceDraft } from './cartPricing';

const money = (value: number) => `₹${value.toFixed(2)}`;

const validateQuantityDraft = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter a quantity';
  if (!/^\d+$/.test(trimmed)) return 'Use whole numbers only';
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return 'Quantity must be at least 1';
  return '';
};

function FabCartItemRowComponent({
  item,
  isActive,
  isEditing: _isEditing,
  canEdit = true,
  showStainControls = false,
  isExpressDelivery = false,
  serviceLabel,
  canEditFinancial = true,
  onActivate,
  onStartEdit: _onStartEdit,
  onCancelEdit: _onCancelEdit,
  onConfirmPrice,
  onResetPrice,
  onDecrease: _onDecrease,
  onIncrease: _onIncrease,
  onQuantityChange = () => undefined,
  onDecreaseStains,
  onIncreaseStains,
  onDelete,
}: {
  item: FabCartItem;
  isActive: boolean;
  isEditing: boolean;
  canEdit?: boolean;
  showStainControls?: boolean;
  isExpressDelivery?: boolean;
  serviceLabel?: string;
  canEditFinancial?: boolean;
  onActivate: () => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onConfirmPrice: (price: number) => void;
  onResetPrice: () => void;
  onDecrease: () => void;
  onIncrease: () => void;
  onQuantityChange?: (quantity: number) => void;
  onDecreaseStains?: () => void;
  onIncreaseStains?: () => void;
  onDelete: () => void;
}) {
  const [draftPrice, setDraftPrice] = useState(item.unitPrice.toFixed(2));
  const [priceError, setPriceError] = useState('');
  const [quantityDraft, setQuantityDraft] = useState(String(item.quantity));
  const [quantityError, setQuantityError] = useState('');
  const quantityInputRef = useRef<HTMLInputElement | null>(null);
  const priceInputRef = useRef<HTMLInputElement | null>(null);
  const lastSubmittedQuantityRef = useRef(item.quantity);

  const baseUnitPrice = item.unitPrice;
  const expressSurcharge = isExpressDelivery ? baseUnitPrice * 0.5 : 0;
  const finalUnitPrice = baseUnitPrice + expressSurcharge;
  const lineTotal = calculateLineTotal(finalUnitPrice, item.quantity);
  const displayServiceLabel = serviceLabel ?? item.serviceLabel;
  const badges = useMemo(
    () =>
      [
        item.isCustom ? 'Custom' : '',
        item.noCount ? 'No Count' : '',
        item.noPrint ? 'No Print' : '',
        item.requiresPriceEdit ? 'Price required' : '',
        item.isPriceOverridden ? 'Edited' : '',
        item.priceUnavailable ? 'Price unavailable' : '',
      ].filter(Boolean),
    [item.isCustom, item.isPriceOverridden, item.noCount, item.noPrint, item.priceUnavailable, item.requiresPriceEdit],
  );

  useEffect(() => {
    setQuantityDraft(String(item.quantity));
    setQuantityError('');
    lastSubmittedQuantityRef.current = item.quantity;
  }, [item.quantity]);

  useEffect(() => {
    setDraftPrice(item.unitPrice.toFixed(2));
    setPriceError('');
  }, [item.unitPrice]);

  useLayoutEffect(() => {
    if (!isActive || !canEdit) return;
    const frame = window.requestAnimationFrame(() => {
      quantityInputRef.current?.focus();
      quantityInputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [canEdit, isActive, item.key]);

  const commitQuantity = useCallback(() => {
    const validationError = validateQuantityDraft(quantityDraft);
    if (validationError) {
      setQuantityError(validationError);
      setQuantityDraft(String(item.quantity));
      return false;
    }

    const nextQuantity = Number(quantityDraft.trim());
    if (nextQuantity === item.quantity || nextQuantity === lastSubmittedQuantityRef.current) return true;

    setQuantityError('');
    lastSubmittedQuantityRef.current = nextQuantity;
    onQuantityChange(nextQuantity);
    return true;
  }, [item.quantity, onQuantityChange, quantityDraft]);

  const commitPrice = useCallback(() => {
    const validationError = validatePriceDraft(draftPrice, Boolean(item.requiresPriceEdit || item.priceUnavailable));
    if (validationError) {
      setPriceError(validationError);
      setDraftPrice(item.unitPrice.toFixed(2));
      return false;
    }

    const nextPrice = Number(draftPrice.trim());
    if (nextPrice === item.unitPrice) return true;

    setPriceError('');
    onConfirmPrice(nextPrice);
    return true;
  }, [draftPrice, item.priceUnavailable, item.requiresPriceEdit, item.unitPrice, onConfirmPrice]);

  const onQuantityKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      const committed = commitQuantity();
      if (committed) {
        window.requestAnimationFrame(() => {
          priceInputRef.current?.focus();
          priceInputRef.current?.select();
        });
      }
    }
    if (event.key === 'Escape') {
      setQuantityDraft(String(item.quantity));
      setQuantityError('');
      event.currentTarget.blur();
    }
  }, [commitQuantity, item.quantity]);

  const onPriceKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      const committed = commitPrice();
      if (committed) event.currentTarget.blur();
    }
    if (event.key === 'Escape') {
      setDraftPrice(item.unitPrice.toFixed(2));
      setPriceError('');
      event.currentTarget.blur();
    }
  }, [commitPrice, item.unitPrice]);

  const activeSummary = (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.5,
        minWidth: 0,
      }}
    >
      <Tooltip title={[item.garmentName, ...badges].join(' · ')}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4, minWidth: 0 }}>
          <Typography sx={{ minWidth: 0, lineHeight: 1.1, fontSize: { xs: 12.2, md: 12.8 }, fontWeight: 900 }} noWrap>
            {item.garmentName}
          </Typography>
          {badges.length > 0 && (
            <Chip
              label={badges[0]}
              size="small"
              variant="outlined"
              color={item.priceUnavailable ? 'error' : 'default'}
              sx={{
                height: 15,
                maxWidth: 58,
                fontSize: 8,
                bgcolor: isActive ? 'rgba(255,255,255,0.42)' : 'background.paper',
                '& .MuiChip-label': { px: 0.4, overflow: 'hidden', textOverflow: 'ellipsis' },
              }}
            />
          )}
        </Box>
      </Tooltip>
      <Tooltip title={displayServiceLabel}>
        <Typography color="text.secondary" sx={{ minWidth: 0, lineHeight: 1.1, fontSize: { xs: 12, md: 12.4 }, fontWeight: 750 }} noWrap>
          {displayServiceLabel}
        </Typography>
      </Tooltip>
      {isExpressDelivery && (
        <Typography sx={{ minWidth: 0, lineHeight: 1.1, fontSize: { xs: 10.8, md: 11.2 }, fontWeight: 800, color: 'warning.dark' }} noWrap>
          Express +{money(expressSurcharge)}
        </Typography>
      )}
    </Box>
  );

  const inactiveSummary = (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(78px, 1.05fr) minmax(82px, 1.1fr) minmax(72px, 0.95fr) 70px', md: 'minmax(90px, 1.2fr) minmax(110px, 1.3fr) minmax(90px, 1fr) 80px' }, gap: { xs: 0.45, md: 0.7 }, alignItems: 'center', minWidth: 0, height: '100%' }}>
      <Tooltip title={[item.garmentName, ...badges].join(' · ')}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.35, minWidth: 0 }}>
          <Typography sx={{ minWidth: 0, lineHeight: 1.1, fontSize: { xs: 12.2, md: 12.8 }, fontWeight: 900 }} noWrap>
            {item.garmentName}
          </Typography>
          {badges.length > 0 && (
            <Chip
              label={badges[0]}
              size="small"
              variant="outlined"
              color={item.priceUnavailable ? 'error' : 'default'}
              sx={{
                height: 15,
                maxWidth: 46,
                fontSize: 8,
                bgcolor: isActive ? 'rgba(255,255,255,0.42)' : 'background.paper',
                '& .MuiChip-label': { px: 0.4, overflow: 'hidden', textOverflow: 'ellipsis' },
              }}
            />
          )}
        </Box>
      </Tooltip>
      <Tooltip title={displayServiceLabel}>
        <Typography color="text.secondary" sx={{ minWidth: 0, lineHeight: 1.1, fontSize: { xs: 12.2, md: 12.8 }, fontWeight: 750 }} noWrap>
          {displayServiceLabel}
        </Typography>
      </Tooltip>
      <Tooltip title={`Qty ${item.quantity} · Unit ${money(finalUnitPrice)}`}>
        <Typography color="text.secondary" sx={{ minWidth: 0, lineHeight: 1.1, fontSize: { xs: 12.2, md: 12.8 }, textAlign: 'center', fontWeight: 750 }} noWrap>
          {item.quantity} × {money(finalUnitPrice)}
        </Typography>
      </Tooltip>
      <Typography sx={{ minWidth: 0, lineHeight: 1.1, fontSize: { xs: 12.2, md: 12.8 }, textAlign: 'right', fontWeight: 950, color: 'primary.dark' }} noWrap>
        {money(lineTotal)}
      </Typography>
    </Box>
  );

  const stainStepper = showStainControls ? (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.35, flexWrap: 'nowrap' }}>
      <Typography sx={{ fontSize: 11, fontWeight: 900, color: 'text.secondary' }}>Stains</Typography>
      <IconButton
        size="small"
        disabled={!onDecreaseStains}
        onClick={(event) => {
          event.stopPropagation();
          onDecreaseStains?.();
        }}
        sx={{ width: 28, height: 28, bgcolor: 'rgba(255,255,255,0.68)', '&:hover': { bgcolor: 'rgba(255,255,255,0.96)' } }}
      >
        <Typography sx={{ fontSize: 16, lineHeight: 1, fontWeight: 900 }}>−</Typography>
      </IconButton>
      <Box
        sx={{
          width: 40,
          height: 28,
          display: 'grid',
          placeItems: 'center',
          border: '1px solid',
          borderColor: 'warning.dark',
          borderRadius: 0.5,
          bgcolor: 'background.paper',
          fontWeight: 950,
          fontSize: 13,
        }}
      >
        {Math.max(1, item.stainCount ?? 1)}
      </Box>
      <IconButton
        size="small"
        disabled={!onIncreaseStains}
        onClick={(event) => {
          event.stopPropagation();
          onIncreaseStains?.();
        }}
        sx={{ width: 28, height: 28, bgcolor: 'rgba(255,255,255,0.68)', '&:hover': { bgcolor: 'rgba(255,255,255,0.96)' } }}
      >
        <Typography sx={{ fontSize: 16, lineHeight: 1, fontWeight: 900 }}>+</Typography>
      </IconButton>
    </Box>
  ) : null;

  const activeRow = (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr) minmax(62px, 0.28fr) minmax(86px, 0.38fr) minmax(72px, 0.26fr) auto',
          md: 'minmax(0, 1fr) minmax(66px, 0.24fr) minmax(96px, 0.36fr) minmax(74px, 0.26fr) auto',
        },
        gap: { xs: 0.45, md: 0.6 },
        alignItems: 'center',
        minWidth: 0,
        height: '100%',
      }}
    >
      {activeSummary}

      <Box sx={{ minWidth: 0, display: 'grid', gap: 0.1 }}>
        <Typography sx={{ fontSize: 10.5, fontWeight: 900, color: 'text.secondary', lineHeight: 1 }}>Qty</Typography>
        <TextField
          size="small"
          value={quantityDraft}
          inputRef={quantityInputRef}
          error={Boolean(quantityError)}
          onClick={(event) => event.stopPropagation()}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setQuantityDraft(event.target.value);
            setQuantityError('');
          }}
          onBlur={() => {
            commitQuantity();
          }}
          onKeyDown={onQuantityKeyDown}
          disabled={!canEdit || !canEditFinancial}
          slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]*', 'aria-label': `Quantity for ${item.garmentName}` } }}
          sx={{
            width: '100%',
            '& .MuiInputBase-root': {
              height: 30,
              bgcolor: 'background.paper',
              borderRadius: 0.5,
              fontWeight: 950,
            },
            '& input': {
              px: 0.45,
              textAlign: 'center',
              fontSize: 13,
              fontWeight: 950,
            },
          }}
        />
      </Box>

      <Box sx={{ minWidth: 0, display: 'grid', gap: 0.1 }}>
        <Typography sx={{ fontSize: 10.5, fontWeight: 900, color: 'text.secondary', lineHeight: 1 }}>Unit Price</Typography>
        <TextField
          size="small"
          value={draftPrice}
          inputRef={priceInputRef}
          error={Boolean(priceError)}
          onClick={(event) => event.stopPropagation()}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setDraftPrice(event.target.value);
            setPriceError('');
          }}
          onBlur={() => {
            commitPrice();
          }}
          onKeyDown={onPriceKeyDown}
          disabled={!canEdit || !canEditFinancial}
          slotProps={{ htmlInput: { inputMode: 'decimal', 'aria-label': `Unit price for ${item.garmentName}` } }}
          sx={{
            width: '100%',
            '& .MuiInputBase-root': {
              height: 30,
              bgcolor: 'background.paper',
              borderRadius: 0.5,
              fontWeight: 950,
            },
            '& input': {
              px: 0.5,
              textAlign: 'right',
              fontSize: 12.6,
              fontWeight: 950,
            },
          }}
        />
      </Box>

      <Box sx={{ minWidth: 0, display: 'grid', gap: 0.1, justifyItems: 'end' }}>
        <Typography sx={{ fontSize: 10.5, fontWeight: 900, color: 'text.secondary', lineHeight: 1 }}>Line Total</Typography>
        <Typography sx={{ minWidth: 0, lineHeight: 1.1, fontSize: 13, textAlign: 'right', fontWeight: 950, color: 'primary.dark' }} noWrap>
          {money(lineTotal)}
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 0.35, minWidth: 0, flexWrap: 'wrap' }}>
        {stainStepper}
        {item.isPriceOverridden && !item.requiresPriceEdit && (
          <Tooltip title={`Reset to default ${money(item.defaultUnitPrice)}`}>
            <IconButton
              size="small"
              disabled={!canEditFinancial}
              onClick={(event) => {
                event.stopPropagation();
                onResetPrice();
              }}
              sx={{ width: 28, height: 28, bgcolor: 'rgba(255,255,255,0.68)', '&:hover': { bgcolor: 'rgba(255,255,255,0.96)' } }}
            >
              <RestartAltRoundedIcon fontSize="inherit" />
            </IconButton>
          </Tooltip>
        )}
        <Tooltip title="Delete item">
          <IconButton
            size="small"
            color="error"
            disabled={!canEditFinancial}
            onClick={(event) => {
              event.stopPropagation();
              onDelete();
            }}
            sx={{ width: 28, height: 28, bgcolor: 'rgba(255,255,255,0.68)', '&:hover': { bgcolor: 'rgba(255,255,255,0.96)' } }}
          >
            <DeleteOutlineRoundedIcon fontSize="inherit" />
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
  );

  const activeHeight = showStainControls ? { xs: 96, md: 90 } : { xs: 88, md: 82 };

  return (
    <Box
      data-cart-key={item.key}
      onClick={onActivate}
      sx={{
        width: '100%',
        height: { xs: isActive && canEdit ? activeHeight.xs : 48, md: isActive && canEdit ? activeHeight.md : 46 },
        minHeight: { xs: isActive && canEdit ? activeHeight.xs : 48, md: isActive && canEdit ? activeHeight.md : 46 },
        boxSizing: 'border-box',
        scrollMarginBlock: '8px',
        borderBottom: '1px solid',
        borderColor: item.requiresPriceEdit ? 'error.main' : isActive ? '#D6B93D' : 'divider',
        bgcolor: item.requiresPriceEdit ? 'rgba(255, 235, 238, 0.95)' : isActive ? '#FFF9B0' : '#FFFFFF',
        overflow: 'hidden',
        px: isActive ? 0.8 : 0.75,
        py: isActive ? 0.5 : 0.35,
        transition: 'background-color 180ms ease, border-color 180ms ease, height 160ms ease',
        cursor: 'pointer',
      }}
    >
      {isActive && canEdit ? activeRow : inactiveSummary}
    </Box>
  );
}

export const FabCartItemRow = memo(FabCartItemRowComponent, (previous, next) =>
  previous.item === next.item &&
  previous.isActive === next.isActive &&
  previous.isEditing === next.isEditing &&
  previous.canEdit === next.canEdit &&
  previous.showStainControls === next.showStainControls &&
  previous.isExpressDelivery === next.isExpressDelivery &&
  previous.serviceLabel === next.serviceLabel &&
  previous.canEditFinancial === next.canEditFinancial &&
  previous.onActivate === next.onActivate &&
  previous.onStartEdit === next.onStartEdit &&
  previous.onCancelEdit === next.onCancelEdit &&
  previous.onConfirmPrice === next.onConfirmPrice &&
  previous.onResetPrice === next.onResetPrice &&
  previous.onDecrease === next.onDecrease &&
  previous.onIncrease === next.onIncrease &&
  previous.onQuantityChange === next.onQuantityChange &&
  previous.onDecreaseStains === next.onDecreaseStains &&
  previous.onIncreaseStains === next.onIncreaseStains &&
  previous.onDelete === next.onDelete,
);
