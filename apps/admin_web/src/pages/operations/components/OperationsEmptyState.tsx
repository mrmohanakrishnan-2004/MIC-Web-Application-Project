import { Paper, Typography } from '@mui/material';
import InboxRoundedIcon from '@mui/icons-material/InboxRounded';

type Props = {
  message?: string;
};

export default function OperationsEmptyState({
  message = 'No orders are available in this queue.',
}: Props) {
  return (
    <Paper
      variant="outlined"
      sx={{
        minHeight: 220,
        py: 4,
        px: 2,
        display: 'grid',
        placeItems: 'center',
        textAlign: 'center',
        color: 'text.secondary',
        bgcolor: 'grey.50',
        borderRadius: 0,
      }}
    >
      <InboxRoundedIcon color="disabled" sx={{ mb: 1 }} />
      <Typography variant="body2">{message}</Typography>
    </Paper>
  );
}
