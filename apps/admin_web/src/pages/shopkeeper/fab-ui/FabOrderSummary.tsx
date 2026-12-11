import { Box, Typography } from '@mui/material';
import { memo } from 'react';
import type { FabOrderSummary as FabOrderSummaryModel } from './fabUiTypes';

const money = (value: number) => `₹${value.toFixed(2)}`;

function FabOrderSummaryComponent({ summary }: { summary: FabOrderSummaryModel }) {
  const showExpress = summary.expressSurcharge > 0;

  return (
    <Box
      sx={{
        px: 1.25,
        py: 0.75,
        bgcolor: 'background.paper',
        boxSizing: 'border-box',
      }}
    >
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 0.75, alignItems: 'baseline' }}>
        <Typography variant="body2" sx={{ lineHeight: 1.1, fontWeight: 750, fontSize: 13 }}>
          Pieces: {summary.pieces}
        </Typography>
        <Typography variant="body2" sx={{ lineHeight: 1.1, fontWeight: 700, fontSize: 13 }}>
          Subtotal: {money(summary.subtotal)}
        </Typography>
      </Box>
      {showExpress && (
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 1, alignItems: 'baseline', mt: 0.35 }}>
          <Typography sx={{ fontWeight: 800, fontSize: 13, lineHeight: 1.1, color: 'warning.dark' }}>
            ⚡ Express Charge
          </Typography>
          <Typography sx={{ fontWeight: 850, fontSize: 13.5, lineHeight: 1.1, color: 'warning.dark' }}>
            +{money(summary.expressSurcharge)}
          </Typography>
        </Box>
      )}
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 1, alignItems: 'baseline', mt: 0.35 }}>
        <Typography sx={{ fontWeight: 900, fontSize: 15.5, lineHeight: 1.1 }}>Grand Total</Typography>
        <Typography sx={{ fontWeight: 950, fontSize: 18, lineHeight: 1.1, color: 'primary.dark' }}>
          {money(summary.grandTotal)}
        </Typography>
      </Box>
    </Box>
  );
}

export const FabOrderSummary = memo(FabOrderSummaryComponent);
