import { Box, Paper, Typography } from '@mui/material';
import { formatCurrency } from './paymentUtils';

export function PaymentSummaryCards({
  totalPieces,
  grandTotal,
  totalPaid,
  balanceDue,
}: {
  totalPieces: number;
  grandTotal: number;
  totalPaid: number;
  balanceDue: number;
}) {
  const cards = [
    { label: 'Total pieces', value: String(totalPieces) },
    { label: 'Grand total', value: formatCurrency(grandTotal) },
    { label: 'Already paid', value: formatCurrency(totalPaid) },
    { label: 'Balance due', value: formatCurrency(balanceDue) },
  ];

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 1 }}>
      {cards.map((card) => (
        <Paper key={card.label} variant="outlined" sx={{ p: 1, borderRadius: 1.25 }}>
          <Typography variant="caption" color="text.secondary">
            {card.label}
          </Typography>
          <Typography sx={{ fontWeight: 900, fontSize: 18, lineHeight: 1.2 }}>{card.value}</Typography>
        </Paper>
      ))}
    </Box>
  );
}
