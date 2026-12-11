import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack } from '@mui/material';
import { fetchReceiptCustomerPhones } from './customerReceiptService';
import { normalizeWhatsAppMobile } from './whatsappShare';

export function WhatsAppRecipientDialog({
  batchId,
  contactMobile,
  buildUrl,
  onClose,
  onOpened,
}: {
  batchId: string;
  contactMobile?: string | null;
  buildUrl: (mobile: string) => Promise<string>;
  onClose: () => void;
  onOpened?: () => void;
}) {
  const [phones, setPhones] = useState<Awaited<ReturnType<typeof fetchReceiptCustomerPhones>>>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const sharingRef = useRef(false);

  useEffect(() => {
    let active = true;
    void fetchReceiptCustomerPhones(batchId)
      .then((data) => { if (active) setPhones(data); })
      .catch(() => { if (active) setLoadError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [batchId]);

  const share = async (mobile: string) => {
    if (sharingRef.current) return;
    setError('');
    const tab = window.open('about:blank', '_blank');
    if (!tab) {
      setError('Unable to open WhatsApp. Allow pop-ups and try again.');
      return;
    }
    tab.opener = null;
    sharingRef.current = true;
    setSharing(true);
    try {
      tab.location.replace(await buildUrl(mobile));
      onOpened?.();
      onClose();
    } catch (nextError) {
      tab.close();
      setError(nextError instanceof Error ? nextError.message : 'Unable to prepare the WhatsApp receipt. Please try again.');
    } finally {
      sharingRef.current = false;
      setSharing(false);
    }
  };

  const primary = phones?.mobile || contactMobile;
  const alternate = phones?.alternate_mobile;
  const contactNumber = normalizeWhatsAppMobile(primary ?? '');
  const alternateNumber = normalizeWhatsAppMobile(alternate ?? '');
  const choices = [
    { label: 'Contact number', display: primary, number: contactNumber },
    { label: 'Alternate number', display: alternate, number: alternateNumber === contactNumber ? null : alternateNumber },
  ];

  return (
    <Dialog open onClose={sharing ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="whatsapp-recipient-title">
      <DialogTitle id="whatsapp-recipient-title">Choose WhatsApp number</DialogTitle>
      <DialogContent>
        <Stack spacing={1} sx={{ pt: 0.5 }}>
          {loadError && <Alert severity="warning">Could not load the saved alternate number.</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          {choices.map(({ label, display, number }) => (
            <Button
              key={label}
              variant="outlined"
              disabled={!number || sharing}
              onClick={() => { if (number) void share(number); }}
              sx={{ justifyContent: 'flex-start', textAlign: 'left' }}
            >
              {label} · {display?.trim() || (loading ? 'Loading…' : 'Unavailable')}
            </Button>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={sharing}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}
