import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Stack, Typography } from '@mui/material';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import type { InProcessBatch } from './inProcessTypes';
import { formatCurrency, formatDate, formatLabel, formatTime, formatTimeFromTimeValue } from './formatters';

type Props = {
  batch: InProcessBatch | null;
  open: boolean;
  onClose: () => void;
};

const printableId = 'mic-shopkeeper-order-receipt-printable';

const receiptPrintStyles = `
  @page {
    size: 80mm auto;
    margin: 4mm;
  }

  * {
    box-sizing: border-box;
  }

  body {
    margin: 0;
    background: #fff;
    color: #000;
    font-family: Arial, Helvetica, sans-serif;
  }

  .receipt {
    width: 72mm;
    margin: 0 auto;
    color: #000;
    background: #fff;
    font-size: 11px;
    line-height: 1.28;
  }

  .receipt h1,
  .receipt h2,
  .receipt h3,
  .receipt p {
    margin: 0;
  }

  .receipt-header {
    text-align: center;
    margin-bottom: 6px;
  }

  .receipt-title {
    font-size: 17px;
    font-weight: 800;
    letter-spacing: 0.02em;
  }

  .receipt-muted {
    color: #000;
    opacity: 0.82;
  }

  .receipt-rule {
    border: 0;
    border-top: 1px dashed #000;
    margin: 6px 0;
  }

  .receipt-row {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin: 2px 0;
  }

  .receipt-row span:first-child {
    flex: 1;
  }

  .receipt-row strong,
  .receipt-strong {
    font-weight: 800;
  }

  .receipt-service {
    break-inside: avoid;
    page-break-inside: avoid;
    margin: 7px 0;
  }

  .receipt-service-title {
    font-size: 12px;
    font-weight: 800;
    margin-bottom: 3px;
  }

  .receipt-item {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 18px 38px 44px;
    gap: 4px;
    align-items: start;
    margin: 3px 0;
  }

  .receipt-item-note {
    grid-column: 1 / -1;
    font-size: 10px;
  }

  .receipt-total {
    font-size: 13px;
    font-weight: 900;
  }

  .receipt-footer {
    text-align: center;
    margin-top: 8px;
    font-size: 10px;
  }
`;

const hasReceiptData = (batch: InProcessBatch | null) =>
  Boolean(batch?.orderBatchId && batch.orderIds.length > 0 && batch.serviceOrders.length > 0);

const orderReference = (batch: InProcessBatch) => batch.orderIds.join(', ');

const printReceipt = (batch: InProcessBatch) => {
  const printable = document.getElementById(printableId);
  if (!printable) return;

  const win = window.open('', '_blank', 'noopener,noreferrer,width=420,height=700');
  if (!win) return;

  win.document.write(`
    <html>
      <head>
        <title>${orderReference(batch)}</title>
        <style>${receiptPrintStyles}</style>
      </head>
      <body>${printable.outerHTML}</body>
    </html>
  `);
  win.document.close();
  win.focus();
  win.print();
};

export default function ReceiptPreviewDialog({ batch, open, onClose }: Props) {
  const canPrint = hasReceiptData(batch);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 900 }}>Receipt Preview</DialogTitle>
      <DialogContent dividers sx={{ bgcolor: '#f5f5f5' }}>
        {!batch && <Alert severity="info">Select an order to preview the receipt.</Alert>}
        {batch && !canPrint && (
          <Alert severity="error">Receipt data is incomplete. Please refresh the In Process page and try again.</Alert>
        )}
        {batch && canPrint && (
          <Box sx={{ display: 'flex', justifyContent: 'center' }}>
            <Box
              id={printableId}
              className="receipt"
              sx={{
                width: '80mm',
                maxWidth: '100%',
                bgcolor: '#fff',
                color: '#000',
                px: 2,
                py: 1.5,
                fontFamily: 'Arial, Helvetica, sans-serif',
                fontSize: 12,
                lineHeight: 1.35,
                boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)',
                '@media print': {
                  width: '72mm',
                  boxShadow: 'none',
                  p: 0,
                },
              }}
            >
              <Box className="receipt-header" sx={{ textAlign: 'center', mb: 1 }}>
                <Typography className="receipt-title" sx={{ fontSize: 18, fontWeight: 900 }}>
                  MIC Laundry
                </Typography>
                <Typography sx={{ fontSize: 12, fontWeight: 700 }}>{batch.branchName}</Typography>
              </Box>

              <Divider className="receipt-rule" sx={{ borderStyle: 'dashed', borderColor: '#000', my: 0.75 }} />

              <ReceiptRow label="Order ID" value={orderReference(batch)} strong />
              <ReceiptRow label="Order Date" value={`${formatDate(batch.orderDate || batch.placedAt)} ${formatTime(batch.placedAt)}`.trim()} />
              {(batch.expectedDeliveryAt || batch.expectedDeliveryTime) && (
                <ReceiptRow
                  label="Expected"
                  value={`${formatDate(batch.expectedDeliveryAt)} ${formatTimeFromTimeValue(batch.expectedDeliveryTime)}`.trim()}
                />
              )}
              <ReceiptRow label="Delivery" value={formatLabel(batch.deliveryType)} />

              <Divider className="receipt-rule" sx={{ borderStyle: 'dashed', borderColor: '#000', my: 0.75 }} />

              <ReceiptRow label="Customer" value={batch.customerName} strong />
              <ReceiptRow label="Mobile" value={batch.customerMobile} />

              <Divider className="receipt-rule" sx={{ borderStyle: 'dashed', borderColor: '#000', my: 0.75 }} />

              {batch.serviceOrders.map((order) => (
                <Box key={order.orderId} className="receipt-service" sx={{ breakInside: 'avoid', my: 1 }}>
                  <Typography className="receipt-service-title" sx={{ fontSize: 13, fontWeight: 900 }}>
                    {order.serviceName}
                  </Typography>
                  {order.orderNumber && (
                    <Typography sx={{ fontSize: 11, mb: 0.5 }}>
                      {order.orderNumber}
                    </Typography>
                  )}
                  {(order.items ?? []).map((item) => (
                    <Box
                      key={item.itemId}
                      className="receipt-item"
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) 22px 48px 52px',
                        gap: 0.5,
                        alignItems: 'start',
                        my: 0.35,
                      }}
                    >
                      <Typography sx={{ fontSize: 11.5, fontWeight: 700 }}>{item.garmentName}</Typography>
                      <Typography align="right" sx={{ fontSize: 11.5 }}>{item.quantity}</Typography>
                      <Typography align="right" sx={{ fontSize: 11.5 }}>{formatCurrency(item.unitPrice)}</Typography>
                      <Typography align="right" sx={{ fontSize: 11.5 }}>{formatCurrency(item.amount)}</Typography>
                      {item.notes && (
                        <Typography className="receipt-item-note" sx={{ gridColumn: '1 / -1', fontSize: 10, color: '#000' }}>
                          Note: {item.notes}
                        </Typography>
                      )}
                    </Box>
                  ))}
                  <ReceiptRow label={`${order.serviceName} subtotal`} value={formatCurrency(order.subtotal)} />
                </Box>
              ))}

              <Divider className="receipt-rule" sx={{ borderStyle: 'dashed', borderColor: '#000', my: 0.75 }} />

              <ReceiptRow label="Total Pieces" value={String(batch.totalPieces)} />
              <ReceiptRow label="Bag Count" value={String(batch.bagCount)} />
              <ReceiptRow label="Subtotal" value={formatCurrency(batch.grandTotal)} />
              <ReceiptRow label="Grand Total" value={formatCurrency(batch.grandTotal)} strong />
              <ReceiptRow label="Amount Paid" value={formatCurrency(batch.totalPaid)} />
              <ReceiptRow label="Balance" value={formatCurrency(batch.balanceAmount)} />
              <ReceiptRow label="Payment" value={formatLabel(batch.paymentStatus)} />

              {batch.notes && (
                <>
                  <Divider className="receipt-rule" sx={{ borderStyle: 'dashed', borderColor: '#000', my: 0.75 }} />
                  <Typography sx={{ fontSize: 11 }}>Notes: {batch.notes}</Typography>
                </>
              )}

              <Divider className="receipt-rule" sx={{ borderStyle: 'dashed', borderColor: '#000', my: 0.75 }} />

              <Stack className="receipt-footer" spacing={0.35} sx={{ textAlign: 'center', mt: 1 }}>
                <Typography sx={{ fontSize: 10 }}>Please verify garment count at drop-off and delivery.</Typography>
                <Typography sx={{ fontSize: 10, fontWeight: 800 }}>Thank you for choosing MIC Laundry.</Typography>
                <Typography sx={{ fontSize: 9 }}>Software ref: {batch.orderBatchId}</Typography>
              </Stack>
            </Box>
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button
          variant="contained"
          startIcon={<PrintRoundedIcon />}
          disabled={!batch || !canPrint}
          onClick={() => batch && printReceipt(batch)}
        >
          Print
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ReceiptRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  if (!value || value === 'â€”') return null;

  return (
    <Box className="receipt-row" sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, my: 0.25 }}>
      <Typography component="span" sx={{ fontSize: 11.5, fontWeight: strong ? 900 : 600 }}>
        {label}
      </Typography>
      <Typography component="span" align="right" sx={{ fontSize: 11.5, fontWeight: strong ? 900 : 700 }}>
        {value}
      </Typography>
    </Box>
  );
}
