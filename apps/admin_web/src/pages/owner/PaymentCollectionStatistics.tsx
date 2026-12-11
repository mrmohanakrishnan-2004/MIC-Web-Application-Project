import { useEffect, useMemo, useState } from 'react';
import {
  Alert, LinearProgress, Paper, Stack, Tab, Tabs, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, Typography,
} from '@mui/material';
import {
  fetchAllOperationsPaymentReportRows,
  type OperationsPaymentReportFilters,
  type OperationsPaymentReportRow,
} from '../../services/operationsService';

const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

type CollectionBucket = { amountPaise: number; count: number };

export function groupCollections(rows: OperationsPaymentReportRow[], monthly: boolean) {
  const buckets = new Map<string, CollectionBucket>();
  for (const row of rows) {
    const date = new Date(row.paymentDate);
    if (!Number.isFinite(date.valueOf()) || !Number.isFinite(row.amount)) {
      throw new Error('A payment is missing a valid date or amount.');
    }
    const parts = Object.fromEntries(dateFormat.formatToParts(date).map(({ type, value }) => [type, value]));
    const month = parts.year + '-' + parts.month;
    const key = monthly ? month : month + '-' + parts.day;
    const bucket = buckets.get(key) ?? { amountPaise: 0, count: 0 };
    bucket.amountPaise += Math.round(row.amount * 100);
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  return [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export default function PaymentCollectionStatistics({ filters }: { filters: OperationsPaymentReportFilters }) {
  const [monthly, setMonthly] = useState(true);
  const [result, setResult] = useState<{
    filters: OperationsPaymentReportFilters;
    rows?: OperationsPaymentReportRow[];
    error?: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void fetchAllOperationsPaymentReportRows(filters).then((rows) => {
      if (active) setResult({ filters, rows });
    }).catch((error: unknown) => {
      if (active) setResult({ filters, error: error instanceof Error ? error.message : 'Unable to load collection statistics.' });
    });
    return () => { active = false; };
  }, [filters]);

  const current = result?.filters === filters ? result : null;
  const statistics = useMemo(() => {
    try {
      return { buckets: groupCollections(current?.rows ?? [], monthly), error: null };
    } catch (error) {
      return { buckets: [], error: error instanceof Error ? error.message : 'Unable to group collection statistics.' };
    }
  }, [current, monthly]);
  const max = Math.max(1, ...statistics.buckets.map(([, bucket]) => Math.abs(bucket.amountPaise)));
  const error = current?.error ?? statistics.error;
  const totalPaise = statistics.buckets.reduce((sum, [, bucket]) => sum + bucket.amountPaise, 0);

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Stack spacing={1}>
        <Typography variant="h6">Collection Statistics</Typography>
        <Typography color="text.secondary" variant="body2">
          Non-voided payment transactions by payment date in India time.
          Profit and loss requires fulfilled-order sales and confirmed expense records.
        </Typography>
        <Tabs value={monthly ? 'month' : 'day'} onChange={(_, value) => setMonthly(value === 'month')} aria-label="Collection period">
          <Tab label="Daily" value="day" />
          <Tab label="Monthly" value="month" />
        </Tabs>
        {!current && <LinearProgress aria-label="Loading collection statistics" />}
        {error && <Alert severity="error">{error}</Alert>}
        {current?.rows && !error && (
          statistics.buckets.length === 0 ? <Typography>No payments match the applied filters.</Typography> :
          <>
            <Typography sx={{ fontWeight: 700 }}>{inr.format(totalPaise / 100)} across {current.rows.length} payments</Typography>
            <TableContainer>
              <Table size="small" aria-label="Collection statistics by period">
                <TableHead>
                  <TableRow><TableCell>Period</TableCell><TableCell align="right">Payments</TableCell><TableCell align="right">Collections</TableCell><TableCell>Volume</TableCell></TableRow>
                </TableHead>
                <TableBody>
                  {statistics.buckets.map(([period, bucket]) => (
                    <TableRow key={period}>
                      <TableCell component="th" scope="row">{period}</TableCell>
                      <TableCell align="right">{bucket.count}</TableCell>
                      <TableCell align="right">{inr.format(bucket.amountPaise / 100)}</TableCell>
                      <TableCell sx={{ width: '30%' }}>
                        <LinearProgress aria-hidden="true" variant="determinate" value={Math.abs(bucket.amountPaise) / max * 100} color={bucket.amountPaise < 0 ? 'error' : 'primary'} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
      </Stack>
    </Paper>
  );
}
