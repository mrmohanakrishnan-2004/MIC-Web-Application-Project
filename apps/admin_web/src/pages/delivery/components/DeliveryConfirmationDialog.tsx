import { Dialog, DialogActions, DialogContent, DialogTitle, Button, Typography, Stack } from '@mui/material';

type Props = {
  open: boolean;
  title: string;
  confirmationText: string;
  highlightText?: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeliveryConfirmationDialog({ open, title, confirmationText, highlightText, onCancel, onConfirm }: Props) {
  return (
    <Dialog open={open} onClose={onCancel} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 900 }}>{title}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1}>
          <Typography sx={{ fontSize: 16 }}>{confirmationText}</Typography>
          {highlightText && (
            <Typography sx={{ fontSize: 18, fontWeight: 900, color: 'primary.main' }}>{highlightText}</Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="contained" onClick={onConfirm}>
          Confirm Pickup
        </Button>
      </DialogActions>
    </Dialog>
  );
}
