import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@mui/material';

export function FabNewCustomerDialog({
  open,
  customerName,
  mobile,
  alternateMobile,
  address,
  notes,
  onClose,
  onCancel,
  onCustomerNameChange,
  onMobileChange,
  onAlternateMobileChange,
  onAddressChange,
  onNotesChange,
  onSave,
}: {
  open: boolean;
  customerName: string;
  mobile: string;
  alternateMobile: string;
  address: string;
  notes: string;
  onClose: () => void;
  onCancel: () => void;
  onCustomerNameChange: (value: string) => void;
  onMobileChange: (value: string) => void;
  onAlternateMobileChange: (value: string) => void;
  onAddressChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>New Customer</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 1.25, pt: 1 }}>
          <TextField label="Customer Name" value={customerName} onChange={(e) => onCustomerNameChange(e.target.value)} />
          <TextField label="Mobile Number" value={mobile} onChange={(e) => onMobileChange(e.target.value)} />
          <TextField label="Alternate Mobile" value={alternateMobile} onChange={(e) => onAlternateMobileChange(e.target.value)} />
          <TextField label="Address" value={address} onChange={(e) => onAddressChange(e.target.value)} multiline minRows={2} />
          <TextField label="Notes" value={notes} onChange={(e) => onNotesChange(e.target.value)} multiline minRows={2} />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button
          type="button"
          onClick={(event) => {
            event.preventDefault();
            onCancel();
          }}
        >
          Cancel
        </Button>
        <Button type="button" variant="contained" onClick={onSave}>Save Customer</Button>
      </DialogActions>
    </Dialog>
  );
}
