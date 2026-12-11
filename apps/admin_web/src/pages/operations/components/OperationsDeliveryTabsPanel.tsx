import { Box, Paper, Stack, Tab, Tabs, Typography } from '@mui/material';
import { useMemo, useState } from 'react';

import type { ActiveOrder } from '../../../types/operations';
import type { OperationsPreviewColumn } from '../operationsDashboardTypes';
import OperationsOrderPreviewTable from './OperationsOrderPreviewTable';

type Props = {
  rows: ActiveOrder[];
  loading?: boolean;
  onClick?: () => void;
};

const deliveryColumns: OperationsPreviewColumn[] = [
  { key: 'order', label: 'Order ID', minWidth: 130 },
  { key: 'customer', label: 'Customer', minWidth: 164 },
  { key: 'destination', label: 'To Branch / Delivery Type', minWidth: 180 },
  { key: 'items', label: 'Items', align: 'right', minWidth: 90 },
  { key: 'dispatchAction', label: 'Action', minWidth: 110 },
];

const isHomeDelivery = (value: string | null | undefined) => (value ?? '').trim().toLowerCase() === 'home_delivery';

export default function OperationsDeliveryTabsPanel({ rows, loading = false, onClick }: Props) {
  const [tab, setTab] = useState(0);

  const branchRows = useMemo(
    () => rows.filter((row) => !isHomeDelivery(row.delivery_type)),
    [rows],
  );
  const homeRows = useMemo(
    () => rows.filter((row) => isHomeDelivery(row.delivery_type)),
    [rows],
  );

  const tabRows = tab === 0 ? branchRows : homeRows;
  const tabLabel = tab === 0 ? 'Deliver to Branch' : 'Deliver to Home';

  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: 3,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 360,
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
      <Box sx={{ px: 2, pt: 2, pb: 1.5, bgcolor: 'grey.50', borderBottom: '1px solid', borderColor: 'divider' }}>
        <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 900 }}>
              Ready for Delivery / Return
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {tabLabel} is filtered from the live ready queue using the backend delivery type.
            </Typography>
          </Box>

          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            {tabRows.length} records
          </Typography>
        </Stack>

        <Tabs
          value={tab}
          onChange={(_, next) => setTab(next)}
          sx={{
            mt: 1.5,
            minHeight: 38,
            '& .MuiTab-root': {
              minHeight: 38,
              textTransform: 'none',
              fontWeight: 800,
            },
          }}
        >
          <Tab label="Deliver to Branch" />
          <Tab label="Deliver to Home" />
        </Tabs>
      </Box>

      <Box sx={{ px: 2, pb: 2, flex: '1 1 auto' }}>
        <OperationsOrderPreviewTable
          columns={deliveryColumns}
          rows={tabRows}
          loading={loading}
          maxRows={5}
          actionLabel="Dispatch"
          emptyMessage={`No records are available for ${tabLabel.toLowerCase()}.`}
        />
      </Box>
    </Paper>
  );
}
