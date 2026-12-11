import { Box, Button, Checkbox, FormControlLabel, MenuItem, Paper, TextField, Typography } from '@mui/material';
import { memo, useMemo, type RefObject, type UIEvent } from 'react';
import type { FabCustomCategory, FabGarment, FabGarmentCategory } from './fabUiTypes';
import { FabGarmentCategory as FabGarmentCategorySection } from './FabGarmentCategory';

const categories: FabGarmentCategory[] = ['Men', 'Women', 'Kids', 'Household'];
const customCategories: FabCustomCategory[] = [...categories, 'Other'];

function FabGarmentWorkspaceComponent({
  selectedServiceId,
  garmentsByCategory,
  quantityLookup,
  priceLookup,
  canAddGarments = true,
  manualPriceService = false,
  allowManualPriceForMissingPrice = false,
  bagCount = 1,
  onBagCountChange,
  customName,
  customCategory,
  customQuantity,
  customRate,
  customNoPrint,
  customNoCount,
  customError,
  onGarmentClick,
  onGarmentIncrease,
  onGarmentDecrease,
  onCustomNameChange,
  onCustomCategoryChange,
  onCustomQuantityChange,
  onCustomRateChange,
  onCustomNoPrintChange,
  onCustomNoCountChange,
  onAddCustomItem,
  garmentScrollRef,
  onGarmentScroll,
  mobileFloatingOrderViewEnabled = false,
}: {
  selectedServiceId: string;
  garmentsByCategory: Record<FabGarmentCategory, FabGarment[]>;
  quantityLookup: Record<string, number>;
  priceLookup: Record<string, number>;
  canAddGarments?: boolean;
  manualPriceService?: boolean;
  allowManualPriceForMissingPrice?: boolean;
  bagCount?: number;
  onBagCountChange?: (value: number) => void;
  customName: string;
  customCategory: FabCustomCategory;
  customQuantity: string;
  customRate: string;
  customNoPrint: boolean;
  customNoCount: boolean;
  customError: string;
  onGarmentClick: (garment: FabGarment) => void;
  onGarmentIncrease?: (garment: FabGarment) => void;
  onGarmentDecrease?: (garment: FabGarment) => void;
  onCustomNameChange: (value: string) => void;
  onCustomCategoryChange: (value: FabCustomCategory) => void;
  onCustomQuantityChange: (value: string) => void;
  onCustomRateChange: (value: string) => void;
  onCustomNoPrintChange: (value: boolean) => void;
  onCustomNoCountChange: (value: boolean) => void;
  onAddCustomItem: () => void;
  garmentScrollRef?: RefObject<HTMLDivElement | null>;
  onGarmentScroll?: (event: UIEvent<HTMLDivElement>) => void;
  mobileFloatingOrderViewEnabled?: boolean;
}) {
  const fieldLabelSx = useMemo(() => ({
    display: 'block',
    mb: 0.25,
    fontSize: 11,
    fontWeight: 600,
    lineHeight: 1.2,
    color: 'text.secondary',
  }), []);

  return (
    <Box sx={{ minWidth: 0, height: '100%', minHeight: 0, overflow: 'hidden', display: 'grid', gridTemplateRows: 'minmax(0, 1fr) auto', gap: 0.75 }}>
      <Box
        ref={garmentScrollRef}
        onScroll={onGarmentScroll}
        sx={{
          display: 'grid',
          gap: 0.75,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          pr: 0.25,
          pb: { xs: mobileFloatingOrderViewEnabled ? 'calc(56px + env(safe-area-inset-bottom))' : 0, sm: 0, lg: 0 },
          alignContent: 'start',
        }}
      >
        {onBagCountChange && (
          <Paper
            variant="outlined"
            sx={{
              px: 0.75,
              py: 0.4,
              borderRadius: 0.75,
              display: 'flex',
              alignItems: 'center',
              gap: 0.6,
              minHeight: 36,
              width: 'fit-content',
              maxWidth: '100%',
              bgcolor: 'background.paper',
            }}
          >
            <Typography sx={{ fontSize: 12.5, fontWeight: 900, color: 'text.secondary' }}>Bag Count</Typography>
            <Button
              type="button"
              variant="outlined"
              size="small"
              disabled={bagCount <= 1}
              onClick={() => onBagCountChange(Math.max(1, bagCount - 1))}
              sx={{ minWidth: 30, width: 30, height: 30, p: 0, fontWeight: 950 }}
            >
              -
            </Button>
            <Box
              sx={{
                width: 42,
                height: 30,
                display: 'grid',
                placeItems: 'center',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 0.5,
                bgcolor: 'background.paper',
                fontWeight: 950,
              }}
            >
              {Math.max(1, bagCount)}
            </Box>
            <Button
              type="button"
              variant="outlined"
              size="small"
              onClick={() => onBagCountChange(Math.max(1, bagCount) + 1)}
              sx={{ minWidth: 30, width: 30, height: 30, p: 0, fontWeight: 950 }}
            >
              +
            </Button>
          </Paper>
        )}
        {categories.map((category) => (
          <Box key={category} sx={{ minWidth: 0 }}>
            <FabGarmentCategorySection
              title={category}
              garments={garmentsByCategory[category] ?? []}
              selectedServiceId={selectedServiceId}
              quantityLookup={quantityLookup}
              priceLookup={priceLookup}
              canAddGarments={canAddGarments}
              manualPriceService={manualPriceService}
              allowManualPriceForMissingPrice={allowManualPriceForMissingPrice}
              onGarmentClick={onGarmentClick}
              onGarmentIncrease={onGarmentIncrease}
              onGarmentDecrease={onGarmentDecrease}
            />
          </Box>
        ))}
      </Box>
      <Box sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 0.75, pb: { xs: mobileFloatingOrderViewEnabled ? 'calc(56px + env(safe-area-inset-bottom))' : 0.25, sm: 0.25 }, bgcolor: '#f3f6fb', maxHeight: { xs: mobileFloatingOrderViewEnabled ? 'min(42vh, 320px)' : 'none', sm: 'none' }, overflowY: { xs: mobileFloatingOrderViewEnabled ? 'auto' : 'visible', sm: 'visible' }, overscrollBehavior: 'contain' }}>
        <Typography sx={{ fontWeight: 900, fontSize: 13.5, mb: 0.5 }}>CUSTOM ITEM</Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr) minmax(0, 1fr)', sm: 'minmax(150px, 2fr) minmax(100px, 1fr) 76px 90px auto auto 82px' },
            gap: 0.5,
            alignItems: 'end',
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography component="label" sx={fieldLabelSx}>Item Name</Typography>
            <TextField size="small" fullWidth value={customName} onChange={(event) => onCustomNameChange(event.target.value)} sx={{ '& .MuiInputBase-root': { height: 38 } }} />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="label" sx={fieldLabelSx}>Category</Typography>
            <TextField select size="small" fullWidth value={customCategory} onChange={(event) => onCustomCategoryChange(event.target.value as FabCustomCategory)} sx={{ '& .MuiInputBase-root': { height: 38 } }}>
            {customCategories.map((category) => (
              <MenuItem key={category} value={category}>{category}</MenuItem>
            ))}
            </TextField>
          </Box>
          <Box>
            <Typography component="label" sx={fieldLabelSx}>Qty</Typography>
            <TextField size="small" type="number" value={customQuantity} onChange={(event) => onCustomQuantityChange(event.target.value)} slotProps={{ htmlInput: { min: 1, step: 1 } }} sx={{ '& .MuiInputBase-root': { height: 38 } }} />
          </Box>
          <Box>
            <Typography component="label" sx={fieldLabelSx}>Rate</Typography>
            <TextField size="small" type="number" value={customRate} onChange={(event) => onCustomRateChange(event.target.value)} slotProps={{ htmlInput: { min: 0, step: 0.01 } }} sx={{ '& .MuiInputBase-root': { height: 38 } }} />
          </Box>
          <FormControlLabel control={<Checkbox size="small" checked={customNoPrint} onChange={(event) => onCustomNoPrintChange(event.target.checked)} />} label="No Print" sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 12 } }} />
          <FormControlLabel control={<Checkbox size="small" checked={customNoCount} onChange={(event) => onCustomNoCountChange(event.target.checked)} />} label="No Count" sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 12 } }} />
          <Button variant="contained" onClick={onAddCustomItem} sx={{ height: 40 }}>Add</Button>
        </Box>
        {customError && (
          <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
            {customError}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

export const FabGarmentWorkspace = memo(FabGarmentWorkspaceComponent);
