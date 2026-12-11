import { Button, Card, CardContent, FormControl, FormControlLabel, FormLabel, Radio, RadioGroup, Stack, TextField, Typography } from '@mui/material';
import type { DeliveryTaskType } from '../types/deliveryUiTypes';

export type DeliveryProblemReason =
  | 'Customer Not Available'
  | 'Wrong Address'
  | 'Dress Count Mismatch'
  | 'Wrong Order Scanned'
  | 'QR Not Readable'
  | 'Order Not Ready'
  | 'Vehicle Problem'
  | 'Other';

type Props = {
  reason: DeliveryProblemReason | '';
  note: string;
  onReasonChange: (reason: DeliveryProblemReason) => void;
  onNoteChange: (value: string) => void;
  onSubmit: () => void;
  onAddPhoto?: () => void;
  taskType?: DeliveryTaskType;
};

const reasons: DeliveryProblemReason[] = [
  'Customer Not Available',
  'Wrong Address',
  'Dress Count Mismatch',
  'Wrong Order Scanned',
  'QR Not Readable',
  'Order Not Ready',
  'Vehicle Problem',
  'Other',
];

export function DeliveryProblemCard({ reason, note, onReasonChange, onNoteChange, onSubmit }: Props) {
  return (
    <Card sx={{ mb: 1.25 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={1.25}>
          <Typography sx={{ fontSize: 18, fontWeight: 900 }}>Report a Problem</Typography>
          <FormControl>
            <FormLabel sx={{ fontSize: 12, fontWeight: 800, color: 'text.secondary' }}>Problem Reason</FormLabel>
            <RadioGroup value={reason} onChange={(_, value) => onReasonChange(value as DeliveryProblemReason)}>
              {reasons.map((item) => (
                <FormControlLabel key={item} value={item} control={<Radio />} label={item} />
              ))}
            </RadioGroup>
          </FormControl>
          <TextField
            label="Optional Note"
            value={note}
            onChange={(event) => onNoteChange(event.target.value)}
            multiline
            minRows={3}
          />
          <Button variant="contained" onClick={onSubmit} sx={{ minHeight: 44 }}>
            Submit Problem
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
