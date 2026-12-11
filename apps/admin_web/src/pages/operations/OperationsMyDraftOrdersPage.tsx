import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, CircularProgress, Stack, Typography } from '@mui/material';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import { useNavigate } from 'react-router-dom';
import { fetchOperationsManagerMyDraftOrders, type OperationsManagerDraft } from '../../services/operationsService';

const formatDate = (value: string) => {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('en-IN');
};

export default function OperationsMyDraftOrdersPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<OperationsManagerDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    fetchOperationsManagerMyDraftOrders()
      .then((nextRows) => { if (mounted) setRows(nextRows); })
      .catch((nextError: unknown) => { if (mounted) setError(nextError instanceof Error ? nextError.message : 'Unable to load draft orders.'); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  return (
    <Box sx={{ p: { xs: 1.5, md: 3 }, maxWidth: 1200, mx: 'auto' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2, justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 900 }}>My Draft Orders</Typography>
          <Typography color="text.secondary">Empty and partially completed drafts created by you at your assigned branch.</Typography>
        </Box>
        <Button variant="outlined" onClick={() => navigate('/operations/orders/new')}>New Order</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading && <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}><CircularProgress /></Box>}
      {!loading && !error && rows.length === 0 && <Alert severity="info">No draft orders found.</Alert>}
      {!loading && !error && rows.length > 0 && (
        <Stack spacing={1.25}>
          {rows.map((row) => (
            <Card key={row.orderBatchId} variant="outlined">
              <CardContent sx={{ display: 'flex', gap: 2, alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', flexDirection: { xs: 'column', sm: 'row' } }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 900 }}>{row.batchNumber ?? 'Items Pending'}</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{row.customerName}</Typography>
                  <Typography variant="caption" color="text.secondary">{row.customerMobile || 'No mobile'} · {row.branchName} · Updated {formatDate(row.updatedAt)}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{row.totalPieces} pcs · ₹{row.grandTotal.toFixed(2)}{row.notes ? ` · ${row.notes}` : ''}</Typography>
                </Box>
                <Button variant="contained" startIcon={<EditRoundedIcon />} onClick={() => navigate(`/operations/orders/${row.orderBatchId}/edit`)}>
                  Add Garments
                </Button>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}
    </Box>
  );
}
