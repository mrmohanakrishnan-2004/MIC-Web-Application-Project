import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { useStagingIntegrationTest } from './useStagingIntegrationTest';
import type { StagingIntegrationTestRow, StagingIntegrationTestStatus } from './stagingIntegrationTest.types';

type EditState = {
  id: string;
  message: string;
  status: StagingIntegrationTestStatus;
};

const statusOptions: StagingIntegrationTestStatus[] = ['active', 'completed'];

export default function StagingIntegrationTestPage() {
  const { rows, loading, error, success, create, update, remove, refresh, setError, setSuccess } =
    useStagingIntegrationTest();
  const [message, setMessage] = useState('');
  const [creating, setCreating] = useState(false);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StagingIntegrationTestRow | null>(null);

  const trimmedMessage = useMemo(() => message.trim(), [message]);

  const handleCreate = async () => {
    if (creating || loading) return;
    const nextMessage = trimmedMessage;
    if (!nextMessage) {
      setError('Message is required.');
      return;
    }

    setCreating(true);
    try {
      await create(nextMessage);
      setMessage('');
    } catch {
      // handled by hook
    } finally {
      setCreating(false);
    }
  };

  const handleEditSubmit = async () => {
    if (!editState || loading) return;
    const nextMessage = editState.message.trim();
    if (!nextMessage) {
      setError('Message is required.');
      return;
    }
    try {
      await update(editState.id, nextMessage, editState.status);
      setEditState(null);
    } catch {
      // handled by hook
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || loading) return;
    try {
      await remove(deleteTarget.id);
      setDeleteTarget(null);
    } catch {
      // handled by hook
    }
  };

  return (
    <Box sx={{ width: '100%', maxWidth: 1200, mx: 'auto', px: { xs: 1.5, md: 2 }, py: 2 }}>
      <Stack spacing={2}>
        <Box>
          <Typography variant="h4" sx={{ fontWeight: 900 }}>
            Staging Integration Test
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            Isolated staging-only module for verifying authenticated React → Supabase → PostgreSQL/RPC → RLS → UI refresh flow.
          </Typography>
        </Box>

        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack spacing={1.5}>
            <TextField
              label="Message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              fullWidth
              multiline
              minRows={2}
              placeholder="Enter a staging-only test message"
            />
            <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
              <Button
                variant="outlined"
                startIcon={<RefreshRoundedIcon />}
                onClick={() => void refresh()}
                disabled={loading}
              >
                Refresh
              </Button>
              <Button
                variant="contained"
                startIcon={<AddRoundedIcon />}
                onClick={() => void handleCreate()}
                disabled={creating || loading || !trimmedMessage}
              >
                {creating ? 'Creating...' : 'Create'}
              </Button>
            </Stack>
          </Stack>
        </Paper>

        {error && <Alert severity="error">{error}</Alert>}
        {success && <Alert severity="success">{success}</Alert>}

        <Paper variant="outlined" sx={{ p: 2 }}>
          <Stack spacing={1.5}>
            <Typography variant="h6" sx={{ fontWeight: 900 }}>
              Your Test Records
            </Typography>

            {loading && <Alert severity="info">Loading...</Alert>}
            {!loading && rows.length === 0 && <Alert severity="info">No test records yet.</Alert>}

            {rows.length > 0 && (
              <Box sx={{ display: 'grid', gap: 1 }}>
                {rows.map((row) => (
                  <Paper key={row.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack spacing={1}>
                      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} sx={{ justifyContent: 'space-between' }}>
                        <Box>
                          <Typography sx={{ fontWeight: 800 }}>{row.message}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {row.status} · {new Date(row.created_at).toLocaleString()}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={1}>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<EditRoundedIcon />}
                            onClick={() =>
                              setEditState({
                                id: row.id,
                                message: row.message,
                                status: row.status,
                              })
                            }
                            disabled={loading}
                          >
                            Edit
                          </Button>
                          <Button
                            size="small"
                            color="error"
                            variant="outlined"
                            startIcon={<DeleteOutlineRoundedIcon />}
                            onClick={() => setDeleteTarget(row)}
                            disabled={loading}
                          >
                            Delete
                          </Button>
                        </Stack>
                      </Stack>
                    </Stack>
                  </Paper>
                ))}
              </Box>
            )}
          </Stack>
        </Paper>
      </Stack>

      <Dialog open={Boolean(editState)} onClose={() => setEditState(null)} fullWidth maxWidth="sm">
        <DialogTitle>Edit Test Record</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 2, pt: 1 }}>
          <TextField
            label="Message"
            value={editState?.message ?? ''}
            onChange={(event) =>
              setEditState((current) => (current ? { ...current, message: event.target.value } : current))
            }
            fullWidth
            multiline
            minRows={2}
          />
          <TextField
            select
            label="Status"
            value={editState?.status ?? 'active'}
            onChange={(event) =>
              setEditState((current) =>
                current ? { ...current, status: event.target.value as StagingIntegrationTestStatus } : current,
              )
            }
            fullWidth
          >
            {statusOptions.map((option) => (
              <MenuItem key={option} value={option}>
                {option}
              </MenuItem>
            ))}
          </TextField>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditState(null)} disabled={loading}>
            Cancel
          </Button>
          <Button variant="contained" onClick={() => void handleEditSubmit()} disabled={loading}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs">
        <DialogTitle>Delete Test Record?</DialogTitle>
        <DialogContent>
          <Typography>
            This removes the current user's staging test record only. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteTarget(null)} disabled={loading}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={() => void handleDelete()} disabled={loading}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={Boolean(success)} autoHideDuration={3000} onClose={() => setSuccess('')} message={success} />
    </Box>
  );
}
