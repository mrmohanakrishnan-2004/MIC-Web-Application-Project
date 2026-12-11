import { Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import CameraAltRoundedIcon from '@mui/icons-material/CameraAltRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';

type Props = {
  photoUrl?: string;
  onPick: (file: File | null) => void;
  onRetake?: () => void;
  onRemove?: () => void;
};

export function DeliveryProofPhotoCard({ photoUrl, onPick, onRetake, onRemove }: Props) {
  return (
    <Card sx={{ mb: 1.25 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={1}>
          <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.secondary' }}>Delivery Photo</Typography>
          <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>This is proof of handover.</Typography>
          <Button
            component="label"
            variant="contained"
            startIcon={<CameraAltRoundedIcon />}
            sx={{ minHeight: 44 }}
          >
            Take Delivery Photo
            <input
              hidden
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => onPick(event.target.files?.[0] ?? null)}
            />
          </Button>
          {photoUrl ? (
            <Box sx={{ borderRadius: 2, overflow: 'hidden', border: '1px solid', borderColor: 'divider' }}>
              <Box component="img" src={photoUrl} alt="Delivery proof preview" sx={{ display: 'block', width: '100%' }} />
              <Stack direction="row" spacing={1} sx={{ p: 1 }}>
                <Button startIcon={<ReplayRoundedIcon />} fullWidth variant="outlined" onClick={onRetake} sx={{ minHeight: 44 }}>
                  Retake
                </Button>
                <Button startIcon={<DeleteOutlineRoundedIcon />} fullWidth variant="outlined" color="error" onClick={onRemove} sx={{ minHeight: 44 }}>
                  Remove
                </Button>
              </Stack>
            </Box>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
}
