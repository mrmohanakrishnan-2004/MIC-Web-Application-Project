import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import type { BranchFilterOption, InProcessBatch } from './inProcessTypes';
import { requestBranchTransfer } from './inProcessService';

type Props = {
  open: boolean;
  batch: InProcessBatch | null;
  branches: BranchFilterOption[];
  currentBranchId?: string | null;
  onClose: () => void;
  onSuccess?: (message: string) => void;
  branchesLoading?: boolean;
  branchesError?: string;
};

const getCurrentBranchId = (batch: InProcessBatch | null, currentBranchId?: string | null) =>
  batch?.currentLocationBranchId ?? batch?.originBranchId ?? batch?.branchId ?? currentBranchId ?? null;

export default function BranchTransferDialog({ open, batch, branches, currentBranchId, onClose, onSuccess, branchesLoading = false, branchesError = '' }: Props) {
  const currentId = getCurrentBranchId(batch, currentBranchId);
  const destinationBranches = useMemo(
    () => branches.filter((branch) => branch.id && branch.id !== currentId),
    [branches, currentId],
  );
  const [toBranchId, setToBranchId] = useState('');
  const [reason, setReason] = useState('');
  const [transferType, setTransferType] = useState<'processing' | 'return_to_origin'>('processing');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setReason('');
    setTransferType('processing');
    setToBranchId(destinationBranches[0]?.id ?? '');
  }, [destinationBranches, open]);

  const handleSubmit = async () => {
    if (!batch || submitting || !toBranchId) return;
    setSubmitting(true);
    setError('');

    try {
      const result = await requestBranchTransfer({
        orderBatchId: batch.orderBatchId,
        toBranchId,
        transferType,
        transferReason: reason.trim() || null,
      });
      onSuccess?.(
        `Transfer requested to ${branches.find((branch) => branch.id === toBranchId)?.branchName ?? 'selected branch'}.`,
      );
      onClose();
      return result;
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to request branch transfer.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 900 }}>Request Branch Transfer</DialogTitle>
      <DialogContent dividers sx={{ display: 'grid', gap: 1.25 }}>
        {batch && (
          <Box sx={{ display: 'grid', gap: 0.5 }}>
            <Typography variant="body2" color="text.secondary">
              Order ID
            </Typography>
            <Typography sx={{ fontWeight: 900 }}>{batch.orderIds.join(', ')}</Typography>
            <Typography variant="body2" color="text.secondary">
              Current Location: {batch.currentLocationBranchName ?? batch.currentLocationBranchId ?? 'In Transit'}
            </Typography>
          </Box>
        )}

        {error && <Alert severity="error">{error}</Alert>}

        <TextField
          select
          fullWidth
          label="Transfer To"
          value={toBranchId}
          onChange={(event) => setToBranchId(event.target.value)}
          disabled={branchesLoading || Boolean(branchesError)}
          helperText={branchesLoading ? 'Loading active branches…' : branchesError || (!destinationBranches.length ? 'No eligible destination branches available.' : undefined)}
          error={Boolean(branchesError)}
        >
          {destinationBranches.map((branch) => (
            <MenuItem key={branch.id} value={branch.id}>
              {branch.branchCode} / {branch.branchName}
            </MenuItem>
          ))}
        </TextField>

        <TextField
          select
          fullWidth
          label="Transfer Type"
          value={transferType}
          onChange={(event) => setTransferType(event.target.value as 'processing' | 'return_to_origin')}
        >
          <MenuItem value="processing">Processing Transfer</MenuItem>
          <MenuItem value="return_to_origin">Return to Origin</MenuItem>
        </TextField>

        <TextField
          fullWidth
          multiline
          minRows={3}
          label="Reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Optional reason for transfer"
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button variant="contained" onClick={() => void handleSubmit()} disabled={submitting || !toBranchId}>
          {submitting ? 'Requesting...' : 'Request Transfer'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
