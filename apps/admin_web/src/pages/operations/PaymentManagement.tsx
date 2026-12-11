import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, TextField, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { supabase } from '../../lib/supabase';
type Payment = { id:string; amount:number; payment_method:string; actual_payment_date:string|null; paid_at:string; verified_at:string|null; verifier_name:string|null; created_at:string; updated_at:string; order_id:string|null };
type Data = {order:{actual_delivery_date:string|null;delivered_at:string|null};payments:Payment[];audit:{id:string;reason:string;recorded_at:string;actor_id:string}[]};

type Props = {
  inline?: boolean;
  orderId: string;
  orderLabel?: string;
  customer?: string;
  branch?: string;
  initialPaymentId?: string;
  initialDeliveryDate?: string | null;
  onClose: () => void;
  onSaved?: () => void;
};
const methods: Record<string,string> = { cash:'Cash', upi:'UPI / GPay', card:'Card', bank_transfer:'Bank transfer', other:'Other' };
const indiaDay = (date:string) => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(date));

export default function PaymentManagement({inline = false,orderId,orderLabel,customer,branch,initialPaymentId,initialDeliveryDate,onClose,onSaved}:Props) {
  const editorRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (inline && window.matchMedia('(max-width:899px)').matches) {
      editorRef.current?.scrollIntoView({block:'start'});
    }
  }, [inline, orderId]);
  const [data,setData] = useState<Data|null>(null);
  const [paymentId,setPaymentId] = useState(initialPaymentId ?? '');
  const [method,setMethod] = useState('');
  const [date,setDate] = useState('');
  const [delivery,setDelivery] = useState('');
  const [reason,setReason] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [review,setReview] = useState(false);
  const [showAudit,setShowAudit] = useState(false);
  useEffect(()=>{
    let active=true;
    void supabase.rpc('operations_manage_payment',{p_order_id:orderId}).then(({data:result,error:failure})=>{
      if(!active) return;
      if(failure) {setError(failure.message);return;}
      setData(result);
      setPaymentId(initialPaymentId ?? result.payments[0]?.id ?? '');
      setDelivery(result.order.actual_delivery_date ?? initialDeliveryDate ?? '');
    });
    return ()=>{active=false;};
  },[orderId,initialPaymentId,initialDeliveryDate]);
  const payment=data?.payments.find(item=>item.id===paymentId);
  useEffect(()=>{
    setMethod(payment?.payment_method ?? '');
    setDate(payment ? payment.actual_payment_date ?? indiaDay(payment.paid_at) : '');
  },[payment]);
  async function confirmReview() {
    setBusy(true);setError('');setMessage('');
    try {
      const response=await supabase.rpc('operations_manage_payment',{
        p_order_id:orderId,p_payment_id:payment?.id ?? null,p_method:method || null,
        p_payment_date:date || null,p_delivery_date:delivery || null,p_verify:!!payment,p_reason:reason.trim() || (payment ? "Reviewed and verified payment details" : "Corrected delivery date"),p_save:true
      });
      if(response.error) throw Error(response.error.message);
      setData(response.data);setReason('');setReview(false);setMessage(payment?'✔ Payment verified and saved.':'Delivery date saved.');onSaved?.();
    } catch(e) {setError(String(e));} finally {setBusy(false);}
  }
  const canSave=!!data && !busy && (payment ? !!date : !!delivery);
  const editor = <>
    <Box sx={{width:'100%',maxWidth:960,mx:'auto',p:inline ? 2 : {xs:1.5,sm:3},boxSizing:'border-box',overflowWrap:'anywhere',display:'flex',flexDirection:'column',flex:1}}>
    <Stack direction="row" sx={{alignItems:'center',justifyContent:'space-between',mb:1.5}}>
      <Typography id="payment-editor-title" variant="h5" sx={{fontWeight:800}}>Edit payment details</Typography>
      <IconButton aria-label="Close editor" onClick={onClose} disabled={busy}><CloseIcon/></IconButton>
    </Stack>
    <Stack spacing={1.5} sx={{flex:1,justifyContent:inline ? {md:"space-between"} : undefined}}>
      <Box sx={{bgcolor:'#f3f6fa',p:1.5,borderRadius:2}}>
        <Typography sx={{fontWeight:800}}>Order ID: {orderLabel ?? orderId}</Typography>
        {branch && <Typography>Franchise: {branch}</Typography>}{customer && <Typography>Customer: {customer}</Typography>}
        {payment && <Typography sx={{fontWeight:700}}>₹{Number(payment.amount).toLocaleString('en-IN',{minimumFractionDigits:2})} · {payment.verified_at?'✔ Verified by '+(payment.verifier_name??'Operations Manager'):'◷ Awaiting verification'}</Typography>}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}{message && <Alert severity="success">{message}</Alert>}
      {!data && !error && <Typography>Loading payment details…</Typography>}
      <Box sx={{display:'grid',gap:1.5,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,230px),1fr))"}}>
      {initialPaymentId === undefined && data && data.payments.length>1 && <TextField select label="Transaction" value={paymentId} onChange={e=>setPaymentId(e.target.value)}>{data.payments.map(p=><MenuItem key={p.id} value={p.id}>₹{p.amount} · {new Date(p.paid_at).toLocaleString('en-IN')}</MenuItem>)}</TextField>}
      {payment && <TextField select size="small" label="Payment type" value={method} onChange={e=>setMethod(e.target.value)}>{Object.entries(methods).map(([value,label])=><MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField>}
      </Box>
      <Stack spacing={1.25}>
      <Typography sx={{fontWeight:800}}>Date correction</Typography>
      <Box sx={{display:"grid",gap:1.5,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,145px),1fr))"}}>
      {data && <TextField size="small" type="date" label="Delivery date" disabled={busy}
        slotProps={{inputLabel:{shrink:true}, htmlInput:{onInput:(e: React.FormEvent<HTMLInputElement>)=>setDelivery(e.currentTarget.value)}}}
        defaultValue={data.order.actual_delivery_date ?? initialDeliveryDate ?? ''} onChange={e=>setDelivery(e.target.value)}/>}
      {payment && <TextField size="small" type="date" label="Payment date" slotProps={{inputLabel:{shrink:true}}} value={date} onChange={e=>setDate(e.target.value)}/>}
      </Box>
      </Stack>
      <TextField size="small" label="Note (optional)" value={reason} onChange={e=>setReason(e.target.value)}/>
      <Stack direction="row" spacing={1} sx={{alignItems:'center',justifyContent:'space-between'}}>
        <Button disabled={!data?.audit.length} onClick={()=>setShowAudit(true)}>Audit trail ({data?.audit.length ?? 0})</Button>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button variant="contained" disabled={!canSave} onClick={()=>setReview(true)}>Save</Button>
        </Stack>
      </Stack>
    </Stack>
    </Box>
    <Dialog open={showAudit} onClose={()=>setShowAudit(false)} fullWidth aria-labelledby="payment-history-title">
      <DialogTitle id="payment-history-title">Audit trail</DialogTitle>
      <DialogContent><Stack spacing={1}>
      {data?.audit.map(a=><Box key={a.id} sx={{border:'1px solid #dce3eb',p:1.5,borderRadius:2}}><Typography>{a.reason}</Typography><Typography variant="caption">Operations Manager · {new Date(a.recorded_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</Typography></Box>)}
      </Stack></DialogContent>
      <DialogActions><Button onClick={()=>setShowAudit(false)}>Close</Button></DialogActions>
    </Dialog>
    <Dialog open={review} onClose={busy?undefined:()=>setReview(false)} fullWidth maxWidth="xs" aria-labelledby="review-title">
      <DialogTitle id="review-title">Confirm order details</DialogTitle>
      <DialogContent><Stack spacing={1}>
        <Typography>Order ID: <strong>{orderLabel ?? orderId}</strong></Typography>
        <Typography>Paid date: {date || '—'}</Typography>
        <Typography>Payment type: {methods[method] ?? '—'}</Typography>
        <Typography>Delivery date: {delivery || '—'}</Typography>
        {error && <Alert severity="error">{error}</Alert>}
      </Stack></DialogContent>
      <DialogActions><Button disabled={busy} onClick={()=>setReview(false)}>Close</Button><Button variant="contained" color="success" disabled={busy} onClick={()=>void confirmReview()}>{payment?'✔ Confirm and verify':'Confirm changes'}</Button></DialogActions>
    </Dialog>
  </>;
  if (inline) {
    return <Box component="aside" ref={editorRef} aria-labelledby="payment-editor-title" sx={{
      display:'flex', flexDirection:'column', boxSizing:'border-box',
      minWidth:0, order:{xs:-1,md:0},
      bgcolor:'background.paper', border:1, borderColor:'divider', borderRadius:2,
    }}>{editor}</Box>;
  }
  return <Dialog fullScreen open onClose={busy ? undefined : onClose} aria-labelledby="payment-editor-title">{editor}</Dialog>;
}
