import { Alert, Box, Button, Paper, Typography } from '@mui/material';
import type { ReceiptModel } from './paymentTypes';
import { PrintableOrderReceipt } from './PrintableOrderReceipt';
import { normalizeWhatsAppMobile } from './whatsappShare';

export function PaymentReceiptStep({
  receipt,
  alternateMobile,
  sharing,
  onPrint,
  onWhatsApp,
  onFinish,
}: {
  receipt: ReceiptModel | null;
  alternateMobile?: string | null;
  sharing: boolean;
  onPrint: () => void;
  onWhatsApp: (mobile: string) => void;
  onFinish: () => void;
}) {
  if (!receipt) {
    return <Alert severity="error">Receipt data unavailable. Please reopen the payment dialog.</Alert>;
  }

  const contact = normalizeWhatsAppMobile(receipt.customerMobile);
  const alternate = normalizeWhatsAppMobile(alternateMobile ?? '');
  const recipients = [
    { label: 'Contact number', display: receipt.customerMobile, mobile: contact },
    { label: 'Alternate number', display: alternateMobile, mobile: alternate === contact ? null : alternate },
  ];

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '380px 1fr' }, gap: 1.25 }}>
      <PrintableOrderReceipt receipt={receipt} />
      <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 1.25, alignSelf: 'start' }}>
        <Box sx={{ display: 'grid', gap: 1 }}>
          <Button variant="contained" onClick={onPrint}>
            View / Download Receipt PDF
          </Button>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>Send receipt via WhatsApp</Typography>
          {recipients.map(({ label, display, mobile }) => (
            <Button
              key={label}
              variant="outlined"
              disabled={sharing || !mobile}
              onClick={() => { if (mobile) onWhatsApp(mobile); }}
              sx={{ justifyContent: 'flex-start', textAlign: 'left' }}
            >
              {label} · {display?.trim() || 'Unavailable'}
            </Button>
          ))}
          <Button variant="contained" color="success" onClick={onFinish}>
            Finish Order
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}
