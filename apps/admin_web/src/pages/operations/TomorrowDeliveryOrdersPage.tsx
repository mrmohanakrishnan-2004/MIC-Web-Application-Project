import OperationsOrderActionsMenu from './components/OperationsOrderActionsMenu';
import { markServiceOrderReady, type ReadyTransition } from '../../services/orderService';
import { WhatsAppRecipientDialog } from '../shopkeeper/payment/WhatsAppRecipientDialog';
import { buildOrderWhatsAppUrl } from './operationsOrderWhatsApp';
import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Paper, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, TextField, Typography } from '@mui/material';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import OperationsOrderDetailsDrawer from './OperationsOrderDetailsDrawer';
import { useUpcomingDeliveries, type UpcomingOrder } from './useUpcomingDeliveries';

const day = new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'});

export default function TomorrowDeliveryOrdersPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('orderQuery')?.trim() ?? '';
  const [input, setInput] = useState(query);
  useEffect(() => { setInput(query); }, [query]);
  function search(value: string) {
    const next = new URLSearchParams(params);
    if (value.trim()) next.set('orderQuery', value.trim());
    else next.delete('orderQuery');
    setPage(0);
    setParams(next);
  }
  const [page,setPage] = useState(0);
  const [selected,setSelected] = useState<UpcomingOrder | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const [recipient, setRecipient] = useState<UpcomingOrder | null>(null);
  const [readyId, setReadyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{message: string; severity: 'success' | 'error'} | null>(null);
  const size = 25;
  const {data,error,reload} = useUpcomingDeliveries({
    branchId:params.get('branchId') ?? '', service:params.get('service') ?? '',
    stage:params.get('stage') ?? '', priority:params.get('priority') ?? '', search:params.get('search') ?? '',
  },page,size,undefined,query);
  useEffect(()=>{
    if(data && page>0 && page*size>=data.count) setPage(Math.max(0,Math.ceil(data.count/size)-1));
  },[data,page]);
  async function markReady(order: UpcomingOrder, transition: ReadyTransition) {
    if (readyId) return;
    setReadyId(order.order_id);
    try {
      await markServiceOrderReady(order.order_id, transition);
      setFeedback({severity: 'success', message: order.order_number + (transition === 'washing' ? ' is waiting for ironing.' : ' is ready for delivery.')});
      reload();
    } catch (error) {
      setFeedback({severity: 'error', message: error instanceof Error ? error.message : 'Unable to update order.'});
    } finally {
      setReadyId(null);
    }
  }
  return <Box sx={{p:2}}>
    <Typography variant="h4" sx={{fontWeight:900}}>Tomorrow Delivery Orders</Typography>
    <Typography sx={{mb:2}}>Open orders due today or within the next two days{!query && data?.from_date && data.through_date && ' · '+day.format(new Date(data.from_date))+' – '+day.format(new Date(data.through_date))+' (IST)'}</Typography>
    <Box component="form" onSubmit={event=>{event.preventDefault(); search(input);}}
      sx={{display:'flex', alignItems:'center', gap:1, mb:2, flexWrap:'wrap'}}>
      <TextField size="small" label="Search all orders by order ID" value={input}
        onChange={event=>setInput(event.target.value)} sx={{minWidth:260}}/>
      <Button variant="contained" type="submit" disabled={!input.trim()}>Search</Button>
      {(query || input) && <Button onClick={()=>{setInput(''); search('');}}>Clear search</Button>}
    </Box>
    {query && <Typography variant="h6">Search results for {query}</Typography>}
    {feedback && <Alert severity={feedback.severity} onClose={()=>setFeedback(null)}>{feedback.message}</Alert>}
    {error ? <Alert severity="error" action={<Button onClick={reload}>Retry</Button>}>{error}</Alert> : !data ? <CircularProgress aria-label="Loading upcoming deliveries"/> :
      <Paper variant="outlined"><Box sx={{overflowX:'auto'}}><Table aria-label={query ? 'Order search results' : 'Upcoming deliveries'}>
        <TableHead><TableRow>{['Order ID','Expected delivery','Customer','Branch','Service','Stage','Actions'].map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
        <TableBody>{data.rows.map(row=><TableRow key={row.order_id}>
          <TableCell><Button onClick={()=>setSelected(row)}>{row.order_number}</Button></TableCell>
          <TableCell>{row.expected_at ? day.format(new Date(row.expected_at)) : 'Unscheduled'}</TableCell><TableCell>{row.customer_name}</TableCell>
          <TableCell>{row.branch_name}</TableCell><TableCell>{row.service_name}</TableCell><TableCell>{row.current_stage_name}</TableCell>
          <TableCell><OperationsOrderActionsMenu order={row} onUpdated={reload}
            onOpenDetails={setSelected} onWhatsAppOrder={setRecipient}
            onBranchTransfer={()=>navigate('/operations/branch-transfers')}
            onEditOrder={order=>navigate(`/operations/orders/${order.order_batch_id}/edit`, {
              state: {editOrderId: order.order_id, returnTo: location.pathname + location.search},
            })}
            onMarkReady={markReady} readyOrderId={readyId}
          /></TableCell>
        </TableRow>)}{!data.rows.length && <TableRow><TableCell colSpan={7}>{query ? 'No matching order IDs.' : 'No matching orders are due in this period.'}</TableCell></TableRow>}</TableBody>
      </Table></Box><TablePagination component="div" count={data.count} page={page} rowsPerPage={size} rowsPerPageOptions={[size]} onPageChange={(_,n)=>setPage(n)}/></Paper>}
    {recipient && <WhatsAppRecipientDialog batchId={recipient.order_batch_id} contactMobile={recipient.customer_mobile}
      buildUrl={mobile=>buildOrderWhatsAppUrl(recipient, mobile)} onClose={()=>setRecipient(null)}
      onOpened={()=>setFeedback({severity: 'success', message: 'WhatsApp opened in a new tab.'})}
    />}
    <OperationsOrderDetailsDrawer open={!!selected} order={selected} onClose={()=>setSelected(null)}/>
  </Box>;
}
