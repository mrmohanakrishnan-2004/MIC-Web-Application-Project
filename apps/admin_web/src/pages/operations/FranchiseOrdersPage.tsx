import { useLocation, useNavigate } from 'react-router-dom';
import OperationsOrderActionsMenu from './components/OperationsOrderActionsMenu';
import { WhatsAppRecipientDialog } from '../shopkeeper/payment/WhatsAppRecipientDialog';
import { buildOrderWhatsAppUrl } from './operationsOrderWhatsApp';
import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, Typography } from '@mui/material';
import { markServiceOrderReady, type ReadyTransition } from '../../services/orderService';
import OperationsOrderDetailsDrawer from './OperationsOrderDetailsDrawer';
import { useFranchiseOrders, type FranchiseOrder } from './useFranchiseOrders';

const date = new Intl.DateTimeFormat('en-IN', {timeZone: 'Asia/Kolkata', dateStyle: 'medium'});
const size = 25;

export default function FranchiseOrdersPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [recipient, setRecipient] = useState<FranchiseOrder | null>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<FranchiseOrder | null>(null);
  const {data, error, retry} = useFranchiseOrders(page, size);
  const [saving, setSaving] = useState<string | null>(null);
  const [notice, setNotice] = useState<{severity: 'error' | 'success'; message: string} | null>(null);
  async function markReady(order: FranchiseOrder, transition: ReadyTransition) {
    if (saving) return;
    setSaving(order.order_id);
    try {
      await markServiceOrderReady(order.order_id, transition);
      setNotice({severity: 'success', message: order.order_number + (transition === 'washing' ? ' is waiting for ironing.' : ' moved to Ready for Delivery.')});
      retry();
    } catch (e) {
      setNotice({severity: 'error', message: e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Unable to update order.'});
    } finally {
      setSaving(null);
    }
  }
  useEffect(() => {
    if (data && page > 0 && page * size >= data.count) setPage(Math.max(0, Math.ceil(data.count / size) - 1));
  }, [data, page]);
  return <Box sx={{p: 2}}>
    <Typography variant="h4">Franchise Orders</Typography>
    <Typography sx={{mb: 2}}>KB · Madras Ironing Company · Unfinished orders</Typography>
    {notice && <Alert severity={notice.severity} onClose={()=>setNotice(null)}>{notice.message}</Alert>}
    {error ? <Alert severity="error" action={<Button onClick={retry}>Retry</Button>}>{error}</Alert> :
      !data ? <CircularProgress aria-label="Loading franchise orders"/> :
      <Paper variant="outlined">
        <TableContainer><Table aria-label="Franchise orders">
          <TableHead><TableRow>{['Order ID','Created','Customer','Branch','Service','Status','Next action','Actions'].map(label=><TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
          <TableBody>{data.rows.map(order=><TableRow key={order.order_id}>
            <TableCell><Button onClick={()=>setSelected(order)}>{order.order_number}</Button></TableCell>
            <TableCell>{date.format(new Date(order.created_at))}</TableCell>
            <TableCell>{order.customer_name}</TableCell><TableCell>{order.branch_name}</TableCell>
            <TableCell>{order.service_name}</TableCell><TableCell sx={{textTransform:'capitalize'}}>{order.stage?.replaceAll('_',' ')}</TableCell>
            <TableCell>
              {['waiting_for_washing','washing'].includes(order.stage) &&
                <Button disabled={!!saving} onClick={()=>void markReady(order,'washing')}>Washing Ready</Button>}
              {['waiting_for_ironing','ironing'].includes(order.stage) &&
                <Button disabled={!!saving} onClick={()=>void markReady(order,'ironing')}>Ironing Ready</Button>}
            </TableCell>
            <TableCell>
              <OperationsOrderActionsMenu order={{...order, current_stage: order.stage}}
                onOpenDetails={setSelected} onUpdated={retry} onWhatsAppOrder={setRecipient}
                onEditOrder={()=>navigate(`/operations/orders/${order.order_batch_id}/edit`, {
                  state: {editOrderId: order.order_id, returnTo: location.pathname + location.search},
                })}
                onBranchTransfer={()=>navigate('/operations/branch-transfers')}
                onMarkReady={markReady} readyOrderId={saving} requireIroningStage
              />
            </TableCell>
          </TableRow>)}{!data.count && <TableRow><TableCell colSpan={8}>No unfinished franchise orders.</TableCell></TableRow>}</TableBody>
        </Table></TableContainer>
        <TablePagination component="div" count={data.count} page={page} rowsPerPage={size} rowsPerPageOptions={[size]} onPageChange={(_,n)=>setPage(n)}/>
      </Paper>}
    {recipient && <WhatsAppRecipientDialog batchId={recipient.order_batch_id}
      buildUrl={mobile=>buildOrderWhatsAppUrl({...recipient, current_stage: recipient.stage}, mobile)}
      onClose={()=>setRecipient(null)}
    />}
    <OperationsOrderDetailsDrawer order={selected} open={!!selected} onClose={()=>setSelected(null)}/>
  </Box>;
}
