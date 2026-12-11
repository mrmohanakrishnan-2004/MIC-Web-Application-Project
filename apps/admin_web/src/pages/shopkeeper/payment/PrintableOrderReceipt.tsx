import { Box, Divider, Typography } from '@mui/material';
import type { ReceiptModel } from './paymentTypes';
import { formatCurrency, formatPaymentMethod, formatPaymentStatus, toNumber } from './paymentUtils';

export function PrintableOrderReceipt({ receipt }: { receipt: ReceiptModel }) {
  return (
    <Box
      id="mic-payment-receipt-printable"
      sx={{
        width: 340,
        mx: 'auto',
        p: 1.25,
        bgcolor: '#fff',
        color: '#111',
        border: '1px solid #d8dde6',
        fontFamily: 'Arial, sans-serif',
        '@media print': {
          border: 0,
          width: '72mm',
          p: 0,
        },
      }}
    >
      <Typography sx={{ fontWeight: 900, textAlign: 'center', fontSize: 16 }}>{receipt.companyName}</Typography>
      <Typography sx={{ textAlign: 'center', fontSize: 12 }}>
        {receipt.branchName}{receipt.branchCode ? ` · ${receipt.branchCode}` : ''}
      </Typography>
      <Divider sx={{ my: 0.75 }} />

      <Typography sx={{ fontSize: 12 }}><strong>Order:</strong> {receipt.orderReference}</Typography>
      <Typography sx={{ fontSize: 12 }}><strong>Date:</strong> {receipt.orderDate}</Typography>
      <Typography sx={{ fontSize: 12 }}><strong>Customer:</strong> {receipt.customerName}</Typography>
      <Typography sx={{ fontSize: 12 }}><strong>Mobile:</strong> {receipt.customerMobile}</Typography>

      <Divider sx={{ my: 0.75 }} />
      <Typography sx={{ fontWeight: 900, fontSize: 13 }}>Services</Typography>
      {receipt.confirmedBatch.child_orders.map((order) => (
        <Box key={order.order_id} sx={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 1, fontSize: 12, py: 0.25 }}>
          <Typography sx={{ fontSize: 12 }}>
            {order.service_name} · {order.order_number}
          </Typography>
          <Typography sx={{ fontSize: 12 }}>{toNumber(order.total_pieces)} pcs · {formatCurrency(order.final_total)}</Typography>
        </Box>
      ))}

      <Divider sx={{ my: 0.75 }} />
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 0.5 }}>
        <Typography sx={{ fontSize: 12 }}>Total pieces</Typography>
        <Typography sx={{ fontSize: 12 }}>{toNumber(receipt.confirmedBatch.total_pieces)}</Typography>
        <Typography sx={{ fontSize: 12 }}>Base subtotal</Typography>
        <Typography sx={{ fontSize: 12 }}>{formatCurrency(receipt.confirmedBatch.base_subtotal)}</Typography>
        <Typography sx={{ fontSize: 12 }}>Express charge</Typography>
        <Typography sx={{ fontSize: 12 }}>{formatCurrency(receipt.confirmedBatch.express_charge_total)}</Typography>
        <Typography sx={{ fontSize: 13, fontWeight: 900 }}>Grand total</Typography>
        <Typography sx={{ fontSize: 13, fontWeight: 900 }}>{formatCurrency(receipt.confirmedBatch.grand_total)}</Typography>
        <Typography sx={{ fontSize: 12 }}>Paid now</Typography>
        <Typography sx={{ fontSize: 12 }}>{formatCurrency(receipt.paymentSummary.amountPaidNow)}</Typography>
        <Typography sx={{ fontSize: 12 }}>Total paid</Typography>
        <Typography sx={{ fontSize: 12 }}>{formatCurrency(receipt.paymentSummary.totalPaid)}</Typography>
        <Typography sx={{ fontSize: 12 }}>Balance</Typography>
        <Typography sx={{ fontSize: 12 }}>{formatCurrency(receipt.paymentSummary.balanceAmount)}</Typography>
        <Typography sx={{ fontSize: 12 }}>Payment method</Typography>
        <Typography sx={{ fontSize: 12 }}>{formatPaymentMethod(receipt.paymentSummary.method)}</Typography>
        <Typography sx={{ fontSize: 12 }}>Payment status</Typography>
        <Typography sx={{ fontSize: 12 }}>{formatPaymentStatus(receipt.paymentSummary.paymentStatus)}</Typography>
      </Box>
      {receipt.paymentSummary.transactionReference && (
        <Typography sx={{ fontSize: 12, mt: 0.5 }}>
          <strong>Reference:</strong> {receipt.paymentSummary.transactionReference}
        </Typography>
      )}
    </Box>
  );
}
