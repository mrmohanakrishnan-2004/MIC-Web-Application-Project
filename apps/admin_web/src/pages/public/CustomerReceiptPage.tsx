import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  GlobalStyles,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { fetchCustomerReceiptByToken, type CustomerReceipt } from '../shopkeeper/payment/customerReceiptService';
import { resolveExpectedDelivery } from '../shopkeeper/in-process/expectedDelivery';

const formatDate = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', weekday: 'short' });
};

const formatTime = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
};

const formatDueDate = (dateValue: string | null, timeValue: string | null) => {
  const date = formatDate(dateValue);
  if (!timeValue) return date;
  return date === '—' ? timeValue : `${date} ${timeValue}`;
};

const formatPaymentStatus = (value: string) =>
  value.replaceAll('_', ' ').toUpperCase();

const formatOrderStatus = (value: string) =>
  value.replaceAll('_', ' ').toUpperCase();

const paymentStatusColor = (value: string) => {
  const normalized = value.toLowerCase();
  if (normalized === 'paid') return '#166534';
  if (normalized === 'partially_paid') return '#a16207';
  return '#b91c1c';
};

const formatInvoiceAmount = (value: number) =>
  Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatItemQuantity = (value: number) =>
  Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const compactServiceLabel = (service: CustomerReceipt['services'][number]) => {
  const code = service.serviceCode?.trim().toUpperCase();
  if (code === 'IRON') return 'I';
  if (code === 'LAUNDRY_IRON') return 'W&I';
  if (code === 'DRY_CLEAN') return 'DC/M';
  if (code === 'SAREE_PREPLEAT') return 'PP';
  return service.serviceCode || service.serviceName;
};

export default function CustomerReceiptPage() {
  const { token = '' } = useParams();
  const [receipt, setReceipt] = useState<CustomerReceipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    void fetchCustomerReceiptByToken(token)
      .then((nextReceipt) => {
        if (!mounted) return;
        setReceipt(nextReceipt);
        if (!nextReceipt) setError('This receipt link is invalid or no longer available.');
      })
      .catch((nextError) => {
        if (!mounted) return;
        setReceipt(null);
        setError(nextError instanceof Error ? nextError.message : 'Unable to load receipt.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [token]);

  const hasItems = useMemo(
    () => Boolean(receipt?.services.some((service) => service.items.length > 0)),
    [receipt],
  );
  const subtotal = useMemo(
    () => receipt?.services.reduce((sum, service) => sum + service.subtotal, 0) ?? 0,
    [receipt],
  );
  const expectedDeliveryAt = receipt
    ? resolveExpectedDelivery(receipt.expectedDeliveryAt, receipt.placedAt || receipt.orderDate)
    : null;

  if (loading) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', bgcolor: '#f3f3f3', p: 2 }}>
        <Stack spacing={1.5} sx={{ alignItems: 'center' }}>
          <CircularProgress />
          <Typography>Loading bill…</Typography>
        </Stack>
      </Box>
    );
  }

  if (!receipt || error) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', bgcolor: '#f3f3f3', p: 2 }}>
        <Alert severity="error" sx={{ maxWidth: 420 }}>{error || 'Receipt not found.'}</Alert>
      </Box>
    );
  }

  return (
    <>
      <GlobalStyles
        styles={{
          '@media print': {
            body: { background: '#fff !important' },
            '.no-print': { display: 'none !important' },
            '.receipt-page': { padding: '0 !important', background: '#fff !important' },
            '.receipt-card': {
              boxShadow: 'none !important',
              border: '1px solid #000 !important',
              maxWidth: '600px !important',
              marginLeft: 'auto !important',
              marginRight: 'auto !important',
            },
          },
        }}
      />
      <Box className="receipt-page" sx={{ minHeight: '100vh', bgcolor: '#f3f3f3', p: { xs: 1, sm: 2 } }}>
        <Box sx={{ width: '100%', maxWidth: 600, mx: 'auto', mb: 0.5, display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center' }}>
          <Box />
          <Typography sx={{ textAlign: 'center', fontWeight: 900, fontSize: 17 }}>
            {receipt.orderReference}
          </Typography>
          <Box sx={{ textAlign: 'right' }}>
            <Button size="small" variant="outlined" onClick={() => window.print()} className="no-print" sx={{ minWidth: 74, py: 0.25 }}>
              Print
            </Button>
          </Box>
        </Box>
        <Paper
          className="receipt-card"
          elevation={0}
          sx={{
            width: '100%',
            maxWidth: 600,
            mx: 'auto',
            p: { xs: 1.25, sm: 1.75 },
            borderRadius: 0,
            border: '1px solid #222',
            bgcolor: '#fff',
            color: '#111',
            boxShadow: 'none',
            fontFamily: 'Arial, sans-serif',
          }}
        >
          <Stack spacing={0.85}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'start', gap: 1 }}>
              <Box />
              <Box sx={{ textAlign: 'center' }}>
                <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: 0.2, lineHeight: 1.05, fontSize: { xs: 19, sm: 22 } }}>
                {receipt.companyName}
                </Typography>
                {receipt.branchAddress && <Typography sx={{ fontSize: 11.5, lineHeight: 1.2 }}>{receipt.branchAddress}</Typography>}
                <Typography sx={{ fontSize: 11.5, lineHeight: 1.2 }}>www.madrasironingcompany.com</Typography>
                {receipt.branchPhone && <Typography sx={{ fontSize: 12 }}>{receipt.branchPhone}</Typography>}
              </Box>
              <Box />
            </Box>

            <Box sx={{ borderTop: '1px solid #111', borderBottom: '1px solid #111' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr 1fr', sm: '1fr 1fr 1fr' } }}>
                <InfoBlock label="Order Date" value={formatDate(receipt.orderDate || receipt.placedAt)} />
                <InfoBlock label="Created Time" value={`${formatDate(receipt.placedAt)}\n${formatTime(receipt.placedAt)}`} multiline />
                <InfoBlock
                  label="Expected Delivery Date"
                  value={formatDueDate(expectedDeliveryAt, receipt.expectedDeliveryTime)}
                  valueColor="#dc2626"
                />
              </Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '0.85fr 1.4fr', sm: '0.8fr 1.6fr' }, borderTop: '1px solid #111' }}>
                <StatusBlock
                  paymentStatus={receipt.paymentStatus}
                  orderStatus={receipt.orderStatus}
                />
                <InfoBlock
                  label="Address"
                  value={[
                    [receipt.customerName, receipt.customerMobile].filter(Boolean).join('-'),
                    receipt.customerAddress,
                  ].filter(Boolean).join('\n') || '—'}
                  strong
                  multiline
                />
              </Box>
            </Box>

            <Box>
              <TableContainer sx={{ borderTop: '1px solid #111', borderBottom: '1px solid #111', borderRadius: 0 }}>
                <Table size="small" aria-label="Garment bill details">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={invoiceHeaderCellSx}>Qty / Particular</TableCell>
                      <TableCell align="right" sx={{ ...invoiceHeaderCellSx, width: 104 }}>Amount</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {receipt.services.map((service) => (
                      <ServiceRows key={service.orderId || service.orderNumber || service.serviceName} service={service} />
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              {!hasItems && <Alert severity="info" sx={{ mt: 1 }}>This bill has service-level totals only.</Alert>}
            </Box>

            <Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: '1fr 1fr' }, gap: 2, alignItems: 'start' }}>
                <Box>
                  <InlineReceiptRow label="Total Pcs :" value={formatInvoiceAmount(receipt.totalPieces)} />
                  <Box sx={{ height: 12 }} />
                  <InlineReceiptRow label="Type :" value={receipt.isExpress ? 'Express' : 'Regular'} />
                </Box>
                <Box>
                  <ReceiptRow label="Sub Total :" value={formatInvoiceAmount(receipt.baseSubtotal || subtotal)} />
                  {receipt.expressChargeTotal > 0 && <ReceiptRow label="Express Charge :" value={formatInvoiceAmount(receipt.expressChargeTotal)} />}
                  <ReceiptRow label="Total :" value={formatInvoiceAmount(receipt.grandTotal)} strong />
                  <ReceiptRow label="Advance:" value={formatInvoiceAmount(receipt.totalPaid)} />
                  <ReceiptRow label="Current Due :" value={formatInvoiceAmount(receipt.balanceAmount)} />
                </Box>
              </Box>
              <Box sx={{ borderTop: '1px solid #111', mt: 0.7, pt: 0.45, display: 'flex', justifyContent: 'flex-end' }}>
                <Box sx={{ width: { xs: '50%', sm: '50%' }, minWidth: 220 }}>
                  <ReceiptRow label="Total Due :" value={formatInvoiceAmount(receipt.balanceAmount)} strong />
                </Box>
              </Box>
            </Box>

            <Box sx={{ borderTop: '1px solid #111', pt: 0.6 }}>
              <Typography sx={{ textAlign: 'center', fontWeight: 900, fontSize: 12.5 }}>Terms and Conditions</Typography>
              <Typography component="ol" sx={{ pl: 2.25, m: 0, fontSize: 11.5, lineHeight: 1.35 }}>
                <li>All garments/linen/fabrics are handled with greatest care but owing to the conditions of the articles or non apparent/non-visible defects in its material there is a POSSIBILITY OF DISCOLOURING OR SHRINKAGE. Such garments are accepted for cleaning at OWNER'S RISK and company will not accept any responsibility for it.</li>
                <li>Company shall not be held responsible for any ornaments/jewellery fittings on the garment.</li>
                <li>In case of any loss or damage Company can reimburse up to a maximum of three (3) times of its processing (laundry / dryclean) cost (decision remains with Company if any reimbursement has to be done) only if Customer is able to produce the bills. Compensation shall be provided in form of services and no cash will be given to customer.</li>
              </Typography>
            </Box>
            {(receipt.bookedBy || receipt.notes) && (
              <Box sx={{ pt: 0.2 }}>
                {receipt.bookedBy && <Typography sx={{ fontSize: 12 }}><strong>Booked by :</strong> {receipt.bookedBy}</Typography>}
                {receipt.notes && <Typography sx={{ fontSize: 12 }}><strong>Notes :</strong> {receipt.notes}</Typography>}
              </Box>
            )}
          </Stack>
        </Paper>
      </Box>
    </>
  );
}

function StatusBlock({ paymentStatus, orderStatus }: { paymentStatus: string; orderStatus: string }) {
  return (
    <Box sx={{ borderRight: '1px solid #111', p: 0.55, minHeight: 42 }}>
      <Typography variant="caption" sx={{ fontWeight: 900, textTransform: 'uppercase', display: 'block', color: '#15803d', lineHeight: 1.05, fontSize: 10.5 }}>
        Status
      </Typography>
      <Typography sx={{ fontWeight: 900, fontSize: 12.25, lineHeight: 1.2, color: paymentStatusColor(paymentStatus) }}>
        {formatPaymentStatus(paymentStatus)}
      </Typography>
      <Typography sx={{ fontWeight: 700, fontSize: 12.25, lineHeight: 1.2, color: '#111' }}>
        {formatOrderStatus(orderStatus)}
      </Typography>
    </Box>
  );
}

function InfoBlock({ label, value, strong = false, multiline = false, valueColor }: { label: string; value: string; strong?: boolean; multiline?: boolean; valueColor?: string }) {
  return (
    <Box sx={{ borderRight: '1px solid #111', p: 0.55, minHeight: 42 }}>
      <Typography variant="caption" sx={{ fontWeight: 900, textTransform: 'uppercase', display: 'block', color: '#111', lineHeight: 1.05, fontSize: 10.5 }}>
        {label}
      </Typography>
      <Typography sx={{ fontWeight: strong ? 900 : 700, fontSize: 12.25, lineHeight: 1.2, whiteSpace: multiline ? 'pre-line' : 'normal', color: valueColor ?? '#111' }}>
        {value || '—'}
      </Typography>
    </Box>
  );
}

const invoiceHeaderCellSx = {
  borderBottom: '1px solid #111',
  fontWeight: 900,
  color: '#15803d',
  py: 0.45,
  px: 0.75,
  fontSize: 12,
};

const invoiceBodyCellSx = {
  borderBottom: '0',
  py: 0.28,
  px: 0.75,
  verticalAlign: 'top',
  color: '#111',
  fontSize: 12,
};

function ServiceRows({ service }: { service: CustomerReceipt['services'][number] }) {
  if (service.items.length === 0) {
    return (
      <TableRow>
        <TableCell sx={invoiceBodyCellSx}>
          <Typography sx={{ fontWeight: 700, fontSize: 12, lineHeight: 1.2 }}>
            {formatInvoiceAmount(service.pieceCount || 0)}/{service.serviceName}
          </Typography>
        </TableCell>
        <TableCell align="right" sx={{ ...invoiceBodyCellSx, fontWeight: 700 }}>{formatInvoiceAmount(service.subtotal)}</TableCell>
      </TableRow>
    );
  }

  return (
    <>
      {service.items.map((item, index) => (
        <TableRow key={`${service.orderId}-${item.garmentName}-${index}`}>
          <TableCell sx={invoiceBodyCellSx}>
            <Typography sx={{ fontWeight: 700, lineHeight: 1.2, fontSize: 12 }}>
              {formatItemQuantity(item.quantity)}/{item.garmentName.toUpperCase()} ({compactServiceLabel(service)}) @{formatInvoiceAmount(item.unitPrice)}
            </Typography>
          </TableCell>
          <TableCell align="right" sx={{ ...invoiceBodyCellSx, fontWeight: 700 }}>{formatInvoiceAmount(item.amount)}</TableCell>
        </TableRow>
      ))}
    </>
  );
}

function ReceiptRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.16 }}>
      <Typography sx={{ fontWeight: strong ? 900 : 700, fontSize: 12.5 }}>{label}</Typography>
      <Typography align="right" sx={{ fontWeight: strong ? 900 : 700, fontSize: 12.5 }}>{value}</Typography>
    </Box>
  );
}

function InlineReceiptRow({ label, value }: { label: string; value: string }) {
  return (
    <Box sx={{ display: 'flex', gap: 1.2, py: 0.16 }}>
      <Typography sx={{ fontWeight: 700, fontSize: 12.5 }}>{label}</Typography>
      <Typography sx={{ fontWeight: 700, fontSize: 12.5 }}>{value}</Typography>
    </Box>
  );
}
