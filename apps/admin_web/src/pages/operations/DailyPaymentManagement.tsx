import { useEffect, useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, Stack, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, Typography } from '@mui/material';
import { supabase } from '../../lib/supabase';
import { paymentReportArgs, type OperationsPaymentReportFilters } from '../../services/operationsService';
import PaymentManagement from './PaymentManagement';
import { exportPaymentReviews, type ReviewExportRow } from './paymentVerificationExport';

type Row = ReviewExportRow & { total_count: number; payment_id: string | null; batch_payment: boolean };
async function fetchPage(filters: OperationsPaymentReportFilters, page: number, size: number) {
  const result = await supabase.rpc('operations_delivered_payment_reviews', {
    ...paymentReportArgs(filters), p_page: page + 1, p_page_size: size,
  });
  if (result.error) throw new Error(result.error.message);
  return result.data as Row[];
}

export default function DailyPaymentManagement({filters}: {
  filters: OperationsPaymentReportFilters;
}) {
  const [page,setPage] = useState(0);
  const [rows,setRows] = useState<Row[]>([]);
  const [count,setCount] = useState(0);
  const [selected,setSelected] = useState<Row | null>(null);
  const [busy,setBusy] = useState(true);
  const [exporting,setExporting] = useState(false);
  const [error,setError] = useState('');
  const [revision,setRevision] = useState(0);
  const pageSize = 25;
  useEffect(() => {
    let current = true;
    setBusy(true);
    setError('');
    fetchPage(filters,page,pageSize).then(next => {
      if (!current) return;
      if (!next.length && page > 0) { setPage(page - 1); return; }
      setRows(next);
      setCount(Number(next[0]?.total_count ?? 0));
    }).catch(e => {
      if (current) { setError(String(e)); setRows([]); setCount(0); }
    }).finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  },[filters,page,revision]);

  async function exportDaily() {
    setExporting(true);
    setError('');
    try {
      const all: Row[] = [];
      for (let index = 0; ; index++) {
        const next = await fetchPage(filters,index,1000);
        all.push(...next);
        if (!next.length || all.length >= Number(next[0].total_count)) break;
      }
      exportPaymentReviews('delivered-order-payments-' + filters.startDate + '-to-' + filters.endDate + '.xlsx', all);
    } catch (e) { setError(String(e)); } finally { setExporting(false); }
  }

  return <Box sx={{display:'grid',height:{md:selected?'clamp(480px,78dvh,850px)':undefined},minHeight:{md:0},p:2,gap:2,gridTemplateColumns:{xs:'minmax(0,1fr)',md:selected?'minmax(0,1fr) clamp(350px,30vw,460px)':'minmax(0,1fr)'}}}>
      <Box component="section" aria-label="Daily delivered orders" sx={{minWidth:0,overflowY:{md:'auto'}}}>
        <Stack direction="row" sx={{alignItems:'center',justifyContent:'space-between',mb:2,gap:1}}>
          <Typography>Delivered orders · {filters.startDate}{filters.startDate !== filters.endDate && ' to ' + filters.endDate}</Typography>
          <Button variant="outlined" disabled={busy || exporting} onClick={exportDaily}>{exporting?'Exporting…':'Export Excel'}</Button>
        </Stack>
        {error && <Alert severity="error" action={<Button onClick={()=>setRevision(r=>r+1)}>Retry</Button>}>{error}</Alert>}
        <Box sx={{overflowX:'auto'}}><Table size="small" aria-label="Payments for verification">
          <TableHead><TableRow>{['Order','Branch','Customer','Payment type','Paid date','Delivery date','Amount','Verification','Action'].map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
          <TableBody>{busy ? <TableRow><TableCell colSpan={9}><CircularProgress size={20}/></TableCell></TableRow> : rows.map(row=>
            <TableRow key={row.id} selected={selected?.id===row.id}>
              <TableCell>{row.order_number}{row.batch_payment && <Typography variant="caption" sx={{display:'block'}}>Batch payment</Typography>}</TableCell><TableCell>{row.branch_name}</TableCell><TableCell>{row.customer_name}</TableCell>
              <TableCell>{row.payment_method==='upi'?'UPI / GPay':row.payment_method?.replaceAll('_',' ') ?? '—'}</TableCell>
              <TableCell>{row.actual_payment_date ?? '—'}</TableCell><TableCell>{row.delivery_date}</TableCell><TableCell>{row.amount === null ? '—' : Number(row.amount).toLocaleString('en-IN',{style:'currency',currency:'INR'})}</TableCell>
              <TableCell><Chip size="small" color={!row.payment_id?'default':row.verified_at?'success':'warning'} label={!row.payment_id?'No linked payment':row.verified_at?'✔ Verified':'Pending'}/>{row.verifier_name && <Typography variant="caption" sx={{display:'block'}}>{row.verifier_name}</Typography>}</TableCell>
              <TableCell><Button disabled={!row.order_id} onClick={()=>setSelected(row)}>{!row.payment_id?'Edit delivery date':row.verified_at?'Edit details':'Verify / Edit'}</Button></TableCell>
            </TableRow>)}
            {!busy && !error && !rows.length && <TableRow><TableCell colSpan={9}>No delivered orders match these filters.</TableCell></TableRow>}
          </TableBody>
        </Table></Box>
        <TablePagination component="div" count={count} page={page} rowsPerPage={pageSize} rowsPerPageOptions={[pageSize]} onPageChange={(_,next)=>setPage(next)}/>
      </Box>
      {selected?.order_id && <PaymentManagement inline key={selected.id} orderId={selected.order_id} initialPaymentId={selected.payment_id ?? ''} initialDeliveryDate={selected.delivery_date}
        orderLabel={selected.order_number} branch={selected.branch_name} customer={selected.customer_name}
        onClose={()=>setSelected(null)} onSaved={()=>{setSelected(null); setRevision(r=>r+1);}}/>}
    </Box>;
}
