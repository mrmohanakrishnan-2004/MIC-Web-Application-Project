import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import type { InProcessBatch } from '../in-process/inProcessTypes';
import { ensureGarmentPieceTags } from './garmentTagService';
import { ensureOrderBagTags } from './orderBagTagService';
import type { GarmentPieceTag } from './garmentTagTypes';
import type { OrderBagTag } from './orderBagTagTypes';
import GarmentTagPrintView from './GarmentTagPrintView';
import OrderBagTagPrintView from './OrderBagTagPrintView';
import {
  buildBagServiceSummaryRows,
  buildDressTagPrintRows,
} from './dressTagPrintHelpers';
import { openThermalTagPdfPreview } from './thermalTagPdf';

type Props = {
  batch: InProcessBatch | null;
  open: boolean;
  onClose: () => void;
};

const getErrorField = (error: unknown, field: 'code' | 'message' | 'details' | 'hint') => {
  if (!error || typeof error !== 'object' || !(field in error)) return null;
  const value = (error as Record<typeof field, unknown>)[field];
  return typeof value === 'string' ? value : value == null ? null : JSON.stringify(value);
};

export default function TagGarmentsDialog({ batch, open, onClose }: Props) {
  const [bagTags, setBagTags] = useState<OrderBagTag[]>([]);
  const [dressTags, setDressTags] = useState<GarmentPieceTag[]>([]);
  const [bagLoading, setBagLoading] = useState(false);
  const [dressLoading, setDressLoading] = useState(false);
  const [includeDressTags, setIncludeDressTags] = useState(true);
  const [includeBagTags, setIncludeBagTags] = useState(false);
  const [error, setError] = useState('');

  const expectedBagCount = batch?.bagCount ?? 0;
  const requiresCapabilities = Boolean(batch?.isGlobalSearch || batch?.isHistorical);
  const canPrintGarmentTags = !requiresCapabilities || batch?.actionCapabilities?.canPrintGarmentTags === true;
  const canPrintBagTags = !requiresCapabilities || batch?.actionCapabilities?.canPrintBagTags === true;

  const activeBagTags = useMemo(() => bagTags.filter((tag) => tag.tagStatus === 'active'), [bagTags]);
  const activeDressTags = useMemo(
    () => dressTags.filter((tag) =>
      tag.tagStatus === 'active' &&
      (!batch?.operationalOrderId || tag.orderId === batch.operationalOrderId),
    ),
    [batch?.operationalOrderId, dressTags],
  );
  const activeDressTagRows = useMemo(() => buildDressTagPrintRows(activeDressTags), [activeDressTags]);
  const bagServiceSummaryRows = useMemo(() => buildBagServiceSummaryRows(batch?.services ?? []), [batch?.services]);
  const isBagSynced = expectedBagCount > 0 && activeBagTags.length === expectedBagCount;

  const loadBagTags = useCallback(async () => {
    if (!batch || !canPrintBagTags) return;
    setBagTags([]);
    setBagLoading(true);
    setError('');
    try {
      const nextTags = await ensureOrderBagTags(batch.orderBatchId);
      setBagTags(nextTags);
    } catch (nextError) {
      console.error('[tags][bag] prepare failed', {
        orderBatchId: batch.orderBatchId,
        errorCode: nextError && typeof nextError === 'object' && 'code' in nextError ? String((nextError as { code?: unknown }).code ?? '') : null,
        errorMessage: nextError instanceof Error ? nextError.message : String(nextError),
        errorDetails: nextError && typeof nextError === 'object' && 'details' in nextError ? String((nextError as { details?: unknown }).details ?? '') : null,
        errorHint: nextError && typeof nextError === 'object' && 'hint' in nextError ? String((nextError as { hint?: unknown }).hint ?? '') : null,
      });
      setError(nextError instanceof Error ? nextError.message : 'Unable to prepare tags. Please retry.');
    } finally {
      setBagLoading(false);
    }
  }, [batch, canPrintBagTags]);

  const loadDressTags = useCallback(async () => {
    if (!batch || !canPrintGarmentTags) return;
    setDressTags([]);
    setDressLoading(true);
    setError('');
    try {
      const nextTags = await ensureGarmentPieceTags(batch.orderBatchId, batch.operationalOrderId);
      setDressTags(nextTags);
    } catch (nextError) {
      console.error('[tags][dress] prepare failed', {
        orderBatchId: batch.orderBatchId,
        operationalOrderId: batch.operationalOrderId ?? null,
        errorCode: getErrorField(nextError, 'code'),
        errorMessage: nextError instanceof Error ? nextError.message : getErrorField(nextError, 'message'),
        errorDetails: getErrorField(nextError, 'details'),
        errorHint: getErrorField(nextError, 'hint'),
        rawError: nextError,
      });
      const message = getErrorField(nextError, 'message');
      setError(message?.includes('transfer pending')
        ? 'Garment tags are unavailable while a branch transfer is pending.'
        : 'Unable to prepare tags. Please retry.');
    } finally {
      setDressLoading(false);
    }
  }, [batch, canPrintGarmentTags]);

  useEffect(() => {
    if (!open || !batch) return;
    setIncludeDressTags(canPrintGarmentTags);
    setIncludeBagTags(!canPrintGarmentTags && canPrintBagTags);
  }, [batch, canPrintBagTags, canPrintGarmentTags, open]);

  useEffect(() => {
    if (!open || !includeBagTags || !batch) return;
    void loadBagTags();
  }, [batch, includeBagTags, loadBagTags, open]);

  useEffect(() => {
    if (!open || !includeDressTags || !batch) return;
    void loadDressTags();
  }, [batch, includeDressTags, loadDressTags, open]);

  if (!batch) return null;

  const canPrint =
    !bagLoading &&
    !dressLoading &&
    (
      (includeDressTags && canPrintGarmentTags && activeDressTags.length > 0) ||
      (includeBagTags && canPrintBagTags && isBagSynced)
    ) &&
    (!includeBagTags || (canPrintBagTags && isBagSynced)) &&
    (!includeDressTags || canPrintGarmentTags);

  const triggerPrint = () => {
    const opened = openThermalTagPdfPreview({
      bagTags: activeBagTags,
      totalBags: expectedBagCount,
      serviceSummaryRows: bagServiceSummaryRows,
      dressRows: includeDressTags ? activeDressTagRows : [],
      includeBagTags,
    });

    if (!opened) {
      setError('Unable to open the print window. Please allow popups and retry.');
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={bagLoading || dressLoading ? undefined : onClose}
        fullWidth
        maxWidth="md"
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle className="tags-dialog-header" sx={{ pb: 1, fontWeight: 900 }}>
          <Stack spacing={0.5}>
            <Typography variant="h5" sx={{ fontWeight: 900 }}>
              Tags
            </Typography>
            <Typography color="text.secondary">
              Print dress tags for each physical garment. Bag tags are optional.
            </Typography>
          </Stack>
        </DialogTitle>

        <DialogContent dividers sx={{ bgcolor: 'grey.50', pt: 1.5 }}>
          <Stack spacing={1.25}>
            <Paper variant="outlined" sx={{ borderRadius: 2, p: 1.5, bgcolor: 'common.white' }}>
              <Stack spacing={1}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  sx={{ justifyContent: 'space-between', alignItems: { sm: 'center' } }}
                >
                  <Box>
                    <Typography sx={{ fontWeight: 900, fontSize: '1rem' }}>
                      {batch.orderIds.length > 1 ? `${batch.orderIds.length} Orders` : `Order ${batch.orderIds[0] ?? '—'}`}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {batch.customerName}
                    </Typography>
                  </Box>

                  <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
                    <Alert severity="info" sx={{ py: 0, px: 1.25, alignItems: 'center' }}>
                      <Typography variant="body2" sx={{ fontWeight: 800 }}>
                        {batch.totalPieces} pieces · {batch.bagCount} bags
                      </Typography>
                    </Alert>
                  </Stack>
                </Stack>

                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  className="tags-controls"
                  sx={{ flexWrap: 'wrap', alignItems: { sm: 'center' } }}
                >
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={includeDressTags}
                        onChange={(event) => setIncludeDressTags(event.target.checked)}
                        disabled={dressLoading || !canPrintGarmentTags}
                      />
                    }
                    label="Print Dress Tags"
                  />

                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={includeBagTags}
                        onChange={(event) => setIncludeBagTags(event.target.checked)}
                        disabled={bagLoading || !canPrintBagTags}
                      />
                    }
                    label="Also print Bag Tag"
                  />

                  {includeBagTags && (
                    <Button
                      variant="outlined"
                      startIcon={<RefreshRoundedIcon />}
                      onClick={() => void loadBagTags()}
                      disabled={bagLoading || !canPrintBagTags}
                    >
                      Refresh Bag Tag
                    </Button>
                  )}

                  <Button
                    variant="contained"
                    startIcon={<PrintRoundedIcon />}
                    onClick={triggerPrint}
                    disabled={!canPrint}
                  >
                    Print Tags
                  </Button>

                  <Button variant="text" startIcon={<CloseRoundedIcon />} onClick={onClose} disabled={bagLoading || dressLoading}>
                    Close
                  </Button>
                </Stack>

                {error && <Alert severity="warning">{error}</Alert>}
                {includeBagTags && !isBagSynced && !bagLoading && !error && (
                  <Alert severity="warning">Unable to prepare tags. Please retry.</Alert>
                )}
                {includeDressTags && !dressLoading && activeDressTags.length === 0 && !error && (
                  <Alert severity="info">No dress tag details are available for this order. Use bag tags if needed.</Alert>
                )}
                <Typography variant="body2" color="text.secondary" className="tags-preview-help">
                  Dress tags are the primary garment tags. Bag tags are optional. Turn off browser headers and footers for the cleanest printout.
                </Typography>
              </Stack>
            </Paper>

            <Box
              className="tags-preview-root"
              sx={{
                maxHeight: '62vh',
                overflowY: 'auto',
                pr: 0.5,
              }}
            >
              <Stack spacing={1.25}>
                {includeDressTags && <GarmentTagPrintView rows={activeDressTagRows} loading={dressLoading} />}
                {includeBagTags && (
                  <OrderBagTagPrintView
                    tags={bagTags}
                    totalBags={expectedBagCount}
                    serviceSummaryRows={bagServiceSummaryRows}
                    loading={bagLoading}
                  />
                )}
              </Stack>
            </Box>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
}
