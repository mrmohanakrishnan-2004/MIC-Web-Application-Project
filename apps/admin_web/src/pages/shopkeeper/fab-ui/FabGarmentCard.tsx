import { Box, Card, CardContent, Chip, IconButton, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import { memo, useCallback, useMemo } from 'react';
import type { KeyboardEvent } from 'react';
import type { FabGarment } from './fabUiTypes';

const categoryTints: Record<FabGarment['category'], string> = {
  Men: '#eef8ee',
  Women: '#ecfbfb',
  Kids: '#f0f4ff',
  Household: '#fbf4e8',
};

function FabGarmentCardComponent({
  garment,
  price,
  priceLabel,
  quantity,
  active,
  disabled,
  onGarmentClick,
  onGarmentIncrease,
  onGarmentDecrease,
}: {
  garment: FabGarment;
  price: number | null;
  priceLabel?: string;
  quantity: number;
  active: boolean;
  disabled: boolean;
  onGarmentClick: (garment: FabGarment) => void;
  onGarmentIncrease?: (garment: FabGarment) => void;
  onGarmentDecrease?: (garment: FabGarment) => void;
}) {
  const handleClick = useCallback(() => {
    onGarmentClick(garment);
  }, [garment, onGarmentClick]);

  const handleIncrease = useCallback(() => {
    onGarmentIncrease?.(garment);
  }, [garment, onGarmentIncrease]);

  const handleDecrease = useCallback(() => {
    onGarmentDecrease?.(garment);
  }, [garment, onGarmentDecrease]);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleClick();
    }
  }, [disabled, handleClick]);

  const iconButtonSx = useMemo(() => ({
    width: 26,
    height: 26,
    bgcolor: 'rgba(255,255,255,0.74)',
    '&:hover': { bgcolor: 'rgba(255,255,255,0.96)' },
  }), []);

  return (
    <Card
      variant="outlined"
      sx={{
        borderRadius: 0.5,
        position: 'relative',
        minHeight: 84,
        opacity: disabled ? 0.45 : 1,
        borderColor: active ? 'primary.main' : 'divider',
        bgcolor: active ? 'rgba(25,118,210,0.08)' : categoryTints[garment.category],
        boxShadow: active ? '0 0 0 1px rgba(25,118,210,.18)' : 'none',
        transition: 'transform 120ms ease, box-shadow 120ms ease, border-color 120ms ease',
        '&:hover': disabled
          ? undefined
          : {
              transform: 'translateY(-1px)',
              boxShadow: '0 3px 8px rgba(15, 23, 42, 0.06)',
            },
      }}
    >
      <Box
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={() => {
          if (!disabled) handleClick();
        }}
        onKeyDown={onKeyDown}
        sx={{
          minHeight: 84,
          cursor: disabled ? 'not-allowed' : 'pointer',
          outline: 'none',
          '&:focus-visible': {
            boxShadow: '0 0 0 2px rgba(25,118,210,.35)',
          },
        }}
      >
        <CardContent sx={{ p: 0.75, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 84 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 0.5 }}>
            <Typography sx={{ fontWeight: 800, fontSize: 13, lineHeight: 1.1 }} noWrap>
              {garment.name}
            </Typography>
            {quantity > 0 && <Chip size="small" color="primary" label={quantity} sx={{ height: 20, '& .MuiChip-label': { px: 0.65 }, fontSize: 11 }} />}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 900, color: price === null ? 'error.main' : 'text.secondary', fontSize: 12.5, lineHeight: 1.1 }}>
              {priceLabel ?? (price === null ? 'Price not configured' : `₹${price.toFixed(2)}`)}
            </Typography>
            {quantity > 0 && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                <IconButton
                  size="small"
                  aria-label={`Decrease ${garment.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleDecrease();
                  }}
                  sx={iconButtonSx}
                >
                  <RemoveRoundedIcon fontSize="inherit" />
                </IconButton>
                <IconButton
                  size="small"
                  aria-label={`Increase ${garment.name}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleIncrease();
                  }}
                  sx={iconButtonSx}
                >
                  <AddRoundedIcon fontSize="inherit" />
                </IconButton>
              </Box>
            )}
          </Box>
        </CardContent>
      </Box>
    </Card>
  );
}

export const FabGarmentCard = memo(FabGarmentCardComponent, (previous, next) =>
  previous.garment === next.garment &&
  previous.price === next.price &&
  previous.priceLabel === next.priceLabel &&
  previous.quantity === next.quantity &&
  previous.active === next.active &&
  previous.disabled === next.disabled &&
  previous.onGarmentClick === next.onGarmentClick &&
  previous.onGarmentIncrease === next.onGarmentIncrease &&
  previous.onGarmentDecrease === next.onGarmentDecrease,
);
