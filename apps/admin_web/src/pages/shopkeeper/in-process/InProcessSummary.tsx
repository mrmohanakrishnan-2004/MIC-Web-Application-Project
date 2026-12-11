import { Box, Card, CardContent, Typography } from '@mui/material';
import type { InProcessSummary as Summary } from './inProcessTypes';

const cards = [
  ['Total Batches', 'totalBatches'],
  ['In Process', 'inProcess'],
  ['Ready', 'ready'],
  ['Pending Payment', 'pendingPayment'],
] as const;

export default function InProcessSummary({ summary }: { summary: Summary }) {
  return (
    <Box
      sx={{
        width: '100%',
        maxWidth: 'none',
        minWidth: 0,
        display: 'grid',
        gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
        gap: 1.5,
      }}
    >
      {cards.map(([label, key]) => (
        <Box key={key}>
          <Card variant="outlined" sx={{ borderRadius: 2 }}>
            <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                {label}
              </Typography>
              <Typography variant="h5" sx={{ fontWeight: 900, mt: 0.5 }}>
                {summary[key]}
              </Typography>
            </CardContent>
          </Card>
        </Box>
      ))}
    </Box>
  );
}
