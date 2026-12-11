import { Box, Divider, Typography } from '@mui/material';
import { memo } from 'react';
import type { FabGarment } from './fabUiTypes';
import { FabGarmentCard } from './FabGarmentCard';

function FabGarmentCategoryComponent({
  title,
  garments,
  selectedServiceId,
  quantityLookup,
  priceLookup,
  canAddGarments = true,
  manualPriceService = false,
  allowManualPriceForMissingPrice = false,
  onGarmentClick,
  onGarmentIncrease,
  onGarmentDecrease,
}: {
  title: string;
  garments: FabGarment[];
  selectedServiceId: string;
  quantityLookup: Record<string, number>;
  priceLookup: Record<string, number>;
  canAddGarments?: boolean;
  manualPriceService?: boolean;
  allowManualPriceForMissingPrice?: boolean;
  onGarmentClick: (garment: FabGarment) => void;
  onGarmentIncrease?: (garment: FabGarment) => void;
  onGarmentDecrease?: (garment: FabGarment) => void;
}) {
  if (garments.length === 0) return null;

  return (
    <Box sx={{ mb: 1 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mb: 0.5 }}>
        <Typography sx={{ fontWeight: 900, fontSize: 13.5, letterSpacing: 0.4 }}>{title.toUpperCase()}</Typography>
        <Divider sx={{ flex: 1, borderColor: 'rgba(0,0,0,0.16)' }} />
      </Box>
      <Box
        sx={{
          display: 'grid',
          gap: 0.5,
          gridTemplateColumns: 'repeat(auto-fill, minmax(115px, 1fr))',
        }}
      >
        {garments.map((garment) => {
          const key = `${garment.id}:${selectedServiceId}`;
          const hasPrice = Boolean(selectedServiceId) && Object.prototype.hasOwnProperty.call(priceLookup, key);
          const enabledForService = manualPriceService || hasPrice || allowManualPriceForMissingPrice;
          return (
            <FabGarmentCard
              key={garment.id}
              garment={garment}
              price={hasPrice ? priceLookup[key] : allowManualPriceForMissingPrice ? 0 : null}
              priceLabel={manualPriceService ? 'Manual price' : undefined}
              quantity={quantityLookup[key] ?? 0}
              active={(quantityLookup[key] ?? 0) > 0}
              disabled={!selectedServiceId || !enabledForService || !canAddGarments}
              onGarmentClick={onGarmentClick}
              onGarmentIncrease={onGarmentIncrease}
              onGarmentDecrease={onGarmentDecrease}
            />
          );
        })}
      </Box>
    </Box>
  );
}

export const FabGarmentCategory = memo(FabGarmentCategoryComponent);
