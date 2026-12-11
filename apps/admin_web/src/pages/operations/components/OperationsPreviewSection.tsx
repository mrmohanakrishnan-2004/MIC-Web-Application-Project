import { Alert, Box, Button, Card, CardContent, Stack, Tooltip, Typography } from '@mui/material';
import type { OperationsPreviewColumn } from '../operationsDashboardTypes';
import type { ActiveOrder } from '../../../types/operations';
import OperationsOrderPreviewTable from './OperationsOrderPreviewTable';

type Props = {
  title: string;
  subtitle: string;
  count: number;
  columns: OperationsPreviewColumn[];
  rows: ActiveOrder[];
  loading?: boolean;
  error?: string;
  maxRows?: number;
  actionLabel?: string;
  actionTooltip?: string;
  summaryLabel?: string;
  footerNote?: string;
  onClick?: () => void;
};

export default function OperationsPreviewSection({
  title,
  subtitle,
  count,
  columns,
  rows,
  loading = false,
  error,
  maxRows = 6,
  actionLabel = 'View All',
  actionTooltip = 'Full list page will be added in the next phase',
  summaryLabel,
  footerNote,
  onClick,
}: Props) {
  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 2,
        overflow: 'hidden',
        cursor: onClick ? 'pointer' : 'default',
        transition: 'transform 140ms ease, box-shadow 140ms ease, border-color 140ms ease',
        '&:hover': onClick
          ? {
              transform: 'translateY(-1px)',
              boxShadow: '0 10px 24px rgba(15, 23, 42, 0.08)',
            }
          : undefined,
      }}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
    >
      <CardContent sx={{ p: 0, flex: '1 1 auto', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{
            justifyContent: 'space-between',
            alignItems: { sm: 'flex-start' },
            p: 2,
            borderBottom: '1px solid',
            borderColor: 'divider',
            bgcolor: 'grey.50',
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Typography variant="h6" sx={{ fontWeight: 900 }}>
                {title}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                {summaryLabel ?? `${count} records`}
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {subtitle}
            </Typography>
          </Box>

          <Tooltip title={actionTooltip}>
            <span>
              <Button
                size="small"
                variant="outlined"
                disabled={!onClick}
                onClick={onClick}
                sx={{ whiteSpace: 'nowrap', minWidth: 92 }}
              >
                {actionLabel}
              </Button>
            </span>
          </Tooltip>
        </Stack>

        {error ? (
          <Alert severity="error" sx={{ m: 2 }}>
            {error}
          </Alert>
        ) : (
          <OperationsOrderPreviewTable columns={columns} rows={rows} loading={loading} maxRows={maxRows} />
        )}

        {footerNote ? (
          <Box sx={{ px: 2, py: 1.25, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
            <Typography variant="caption" color="text.secondary">
              {footerNote}
            </Typography>
          </Box>
        ) : null}
      </CardContent>
    </Card>
  );
}
