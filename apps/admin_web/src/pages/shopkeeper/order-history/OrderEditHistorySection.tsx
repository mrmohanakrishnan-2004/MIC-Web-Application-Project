import { useEffect, useMemo, useState } from 'react';
import { alpha } from '@mui/material/styles';
import { Alert, Box, Chip, Divider, Paper, Skeleton, Stack, Typography } from '@mui/material';

import { fetchOrderEditHistory } from '../../../services/orderService';
import type { OrderEditHistoryRow } from '../../../types/order';
import {
  groupRowsByEventTxid,
  hasMeaningfulHumanChange,
  isCreationFinalizationRow,
  formatValue,
  getItemName,
  getServiceName,
  normalizeSnapshot,
} from '../orderEditHistoryUtils';

type Props = {
  orderBatchId: string | null | undefined;
};

type ChangeLine = {
  key: string;
  label: string;
  before: string;
  after: string;
  derived?: boolean;
};

type ItemBlock = {
  key: string;
  title: string;
  details: string[];
};

const humanizeEnum = (value: string) =>
  value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

const formatMoney = (value: unknown) => {
  const numeric = typeof value === 'number' ? value : Number(value ?? 0);
  if (!Number.isFinite(numeric)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(numeric);
};

const formatDateTime = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const dateText = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
  const timeText = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${dateText} • ${timeText}`;
};

const getChangeTone = (itemBlocks: ItemBlock[], changeLines: ChangeLine[]) => {
  const hasRemoval = itemBlocks.some((block) => /removed$/i.test(block.title));
  const hasAddition = itemBlocks.some((block) => /added$/i.test(block.title));
  const hasItemChange = changeLines.some((line) =>
    /Quantity changed|Price changed|Service changed|Notes changed/i.test(line.label),
  );

  if (hasRemoval) return 'error';
  if (hasAddition) return 'success';
  if (hasItemChange) return 'warning';
  return 'info';
};

const getActorDisplayName = (employeeName: string | null | undefined, employeeCode: string | null | undefined) => {
  const trimmedName = employeeName?.trim();
  if (trimmedName) return trimmedName;
  const trimmedCode = employeeCode?.trim();
  return trimmedCode ? `Employee ${trimmedCode}` : 'Employee';
};

export function OrderEditHistorySection({ orderBatchId }: Props) {
  const [rows, setRows] = useState<OrderEditHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    if (!orderBatchId) {
      setRows([]);
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    void fetchOrderEditHistory(orderBatchId)
      .then((nextRows) => {
        if (mounted) setRows(nextRows);
      })
      .catch((nextError: unknown) => {
        if (mounted) {
          setRows([]);
          setError(nextError instanceof Error ? nextError.message : 'Unable to load order history.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [orderBatchId]);

  const groups = useMemo(() => groupRowsByEventTxid(rows), [rows]);
  const creationBoundaryIndex = useMemo(
    () => groups.findIndex((group) => group.rows.some(isCreationFinalizationRow)),
    [groups],
  );
  const editGroups = creationBoundaryIndex === -1
    ? []
    : groups.slice(creationBoundaryIndex + 1).filter((group) =>
      group.rows.some((row) => hasMeaningfulHumanChange(row)
        || /operations[ _-]?manager/i.test(row.actorRole ?? '')),
    );
  if (!orderBatchId) return null;

  return (
    <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5, display: 'grid', gap: 1.25 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <Box>
          <Typography sx={{ fontWeight: 900 }}>History</Typography>
        </Box>
        {editGroups.length > 0 && (
          <Chip size="small" variant="outlined" color="warning" label={editGroups.length === 1 ? 'Edited' : `Edited ${editGroups.length} times`} />
        )}
      </Box>

      {loading && (
        <Stack spacing={0.75}>
          <Skeleton variant="rounded" height={72} />
          <Skeleton variant="rounded" height={72} />
        </Stack>
      )}

      {error && <Alert severity="warning">{error}</Alert>}

      {!loading && !error && groups.length === 0 && <Alert severity="info">No audit history recorded yet.</Alert>}

      {!loading && !error && groups.length > 0 && editGroups.length === 0 && (
        <Box
          sx={{
            px: 1.25,
            py: 0.75,
            borderRadius: 1,
            bgcolor: 'action.hover',
          }}
        >
          <Typography variant="body2" color="text.secondary">
            No changes made after order creation.
          </Typography>
        </Box>
      )}

      {!loading && !error && groups.length > 0 && (
        <Stack spacing={1}>
          {editGroups.map((group) => {
            const itemBlocks: ItemBlock[] = [];
            const changeLines: ChangeLine[] = [];

            group.rows.forEach((row) => {
              const before = normalizeSnapshot(row.beforeSnapshot);
              const after = normalizeSnapshot(row.afterSnapshot);

              if (row.sourceTable === 'order_items' && (row.operation === 'INSERT' || row.operation === 'DELETE')) {
                const itemName = getItemName(row.operation === 'DELETE' ? row.beforeSnapshot : row.afterSnapshot);
                const service = getServiceName(row.operation === 'DELETE' ? row.beforeSnapshot : row.afterSnapshot);
                const quantity = row.operation === 'DELETE' ? before.quantity ?? before.piece_count : after.quantity ?? after.piece_count;
                const unitPrice = row.operation === 'DELETE' ? before.unit_price ?? before.final_unit_price : after.unit_price ?? after.final_unit_price;
                const amount = row.operation === 'DELETE' ? before.amount ?? before.total_amount : after.amount ?? after.total_amount;

                itemBlocks.push({
                  key: `${group.txid}-${row.id}`,
                  title: row.operation === 'INSERT' ? `${itemName} added` : `${itemName} removed`,
                  details: [
                    service ? `${humanizeEnum(service)}` : '',
                    quantity !== undefined ? `${formatValue('quantity', quantity)} pieces` : '',
                    unitPrice !== undefined ? `${formatMoney(unitPrice)} each` : '',
                    amount !== undefined ? row.operation === 'DELETE' ? `${formatMoney(amount)} removed` : formatMoney(amount) : '',
                  ].filter(Boolean),
                });
                return;
              }

              if (row.sourceTable === 'order_items' && row.operation === 'UPDATE') {
                const itemName = getItemName(row.afterSnapshot ?? row.beforeSnapshot);
                if (before.quantity !== after.quantity) {
                  changeLines.push({ key: `${itemName}-quantity`, label: `${itemName} — Quantity changed`, before: formatValue('quantity', before.quantity), after: formatValue('quantity', after.quantity) });
                }
                if ((before.unit_price ?? before.final_unit_price) !== (after.unit_price ?? after.final_unit_price)) {
                  changeLines.push({
                    key: `${itemName}-price`,
                    label: `${itemName} — Price changed`,
                    before: formatMoney(before.unit_price ?? before.final_unit_price),
                    after: formatMoney(after.unit_price ?? after.final_unit_price),
                  });
                }
                if (getServiceName(row.beforeSnapshot) !== getServiceName(row.afterSnapshot)) {
                  changeLines.push({
                    key: `${itemName}-service`,
                    label: `${itemName} — Service changed`,
                    before: humanizeEnum(getServiceName(row.beforeSnapshot) ?? String(before.service_name ?? before.service_code ?? '—')),
                    after: humanizeEnum(getServiceName(row.afterSnapshot) ?? String(after.service_name ?? after.service_code ?? '—')),
                  });
                }
                if (before.notes !== after.notes) {
                  changeLines.push({ key: `${itemName}-notes`, label: `${itemName} — Notes changed`, before: formatValue('notes', before.notes), after: formatValue('notes', after.notes) });
                }
                if ((before.amount ?? before.total_amount) !== (after.amount ?? after.total_amount)) {
                  changeLines.push({
                    key: 'Order Amount',
                    label: 'Order Amount',
                    before: formatMoney(before.amount ?? before.total_amount ?? before.grand_total ?? before.subtotal ?? before.base_subtotal),
                    after: formatMoney(after.amount ?? after.total_amount ?? after.grand_total ?? after.subtotal ?? after.base_subtotal),
                    derived: true,
                  });
                }
                if ((before.piece_count ?? before.total_pieces) !== (after.piece_count ?? after.total_pieces)) {
                  changeLines.push({
                    key: 'Total Pieces',
                    label: 'Total Pieces',
                    before: formatValue('total_pieces', before.piece_count ?? before.total_pieces),
                    after: formatValue('total_pieces', after.piece_count ?? after.total_pieces),
                    derived: true,
                  });
                }
                return;
              }

              if (row.sourceTable === 'orders' || row.sourceTable === 'order_batches') {
                if (before.bag_count !== after.bag_count) {
                  changeLines.push({ key: 'Bag Count', label: 'Bag Count', before: formatValue('bag_count', before.bag_count), after: formatValue('bag_count', after.bag_count) });
                }
                if (before.delivery_type !== after.delivery_type) {
                  changeLines.push({ key: 'Delivery Type', label: 'Delivery Type', before: humanizeEnum(String(before.delivery_type ?? '—')), after: humanizeEnum(String(after.delivery_type ?? '—')) });
                }
                if (before.customer_name !== after.customer_name) {
                  changeLines.push({ key: 'Customer Name', label: 'Customer Name', before: formatValue('customer_name', before.customer_name), after: formatValue('customer_name', after.customer_name) });
                }
                if (before.customer_mobile !== after.customer_mobile) {
                  changeLines.push({ key: 'Mobile', label: 'Mobile', before: formatValue('customer_mobile', before.customer_mobile), after: formatValue('customer_mobile', after.customer_mobile) });
                }
                if (before.customer_address !== after.customer_address) {
                  changeLines.push({ key: 'Address', label: 'Address', before: formatValue('customer_address', before.customer_address), after: formatValue('customer_address', after.customer_address) });
                }
                if (before.notes !== after.notes) {
                  changeLines.push({ key: 'Notes', label: 'Notes', before: formatValue('notes', before.notes), after: formatValue('notes', after.notes) });
                }
                if (before.discount !== after.discount) {
                  changeLines.push({ key: 'Discount', label: 'Discount', before: formatValue('discount', before.discount), after: formatValue('discount', after.discount) });
                }

                const beforePieces = before.total_pieces ?? before.piece_count ?? before.total_dress_count;
                const afterPieces = after.total_pieces ?? after.piece_count ?? after.total_dress_count;
                if (beforePieces !== afterPieces) {
                  changeLines.push({ key: 'Total Pieces', label: 'Total Pieces', before: formatValue('total_pieces', beforePieces), after: formatValue('total_pieces', afterPieces), derived: true });
                }

                const beforeAmount = before.grand_total ?? before.total_amount ?? before.order_total ?? before.subtotal ?? before.base_subtotal ?? before.amount;
                const afterAmount = after.grand_total ?? after.total_amount ?? after.order_total ?? after.subtotal ?? after.base_subtotal ?? after.amount;
                if (beforeAmount !== afterAmount) {
                  changeLines.push({ key: 'Order Amount', label: 'Order Amount', before: formatMoney(beforeAmount), after: formatMoney(afterAmount), derived: true });
                }

                const beforePending = before.balance_amount;
                const afterPending = after.balance_amount;
                if (beforePending !== afterPending) {
                  changeLines.push({ key: 'Pending Amount', label: 'Pending Amount', before: formatMoney(beforePending), after: formatMoney(afterPending), derived: true });
                }
              }
            });

            const uniqueChangeLines = Array.from(
              new Map(changeLines.map((line) => [line.key, line])).values(),
            ).sort((left, right) => {
              if (left.derived !== right.derived) return left.derived ? 1 : -1;
              return left.label.localeCompare(right.label);
            });

            const tone = getChangeTone(itemBlocks, uniqueChangeLines);

            if (itemBlocks.length === 0 && uniqueChangeLines.length === 0) {
              return null;
            }

            return (
              <Paper
                key={`${group.txid}`}
                variant="outlined"
                sx={(theme) => ({
                  p: 1.25,
                  borderRadius: 1.25,
                  bgcolor:
                    tone === 'error'
                      ? alpha(theme.palette.error.main, 0.05)
                      : tone === 'success'
                        ? alpha(theme.palette.success.main, 0.05)
                        : tone === 'warning'
                          ? alpha(theme.palette.warning.main, 0.06)
                          : alpha(theme.palette.info.main, 0.05),
                  borderLeft: '4px solid',
                  borderLeftColor:
                    tone === 'error'
                      ? theme.palette.error.main
                      : tone === 'success'
                        ? theme.palette.success.main
                        : tone === 'warning'
                          ? theme.palette.warning.main
                          : theme.palette.info.main,
                })}
              >
                <Stack spacing={0.75}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                    <Box>
                      <Typography sx={{ fontWeight: 900 }}>Order Edited</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {formatDateTime(group.occurredAt)}
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', justifyContent: 'flex-end' }} useFlexGap>
                      {(group.paymentStateSnapshot === 'paid' || group.paymentStateSnapshot === 'partially_paid') && <Chip size="small" color="warning" label="Edited after payment" />}
                      {group.deliveryStateSnapshot === 'delivered' && <Chip size="small" color="info" label="Edited after delivery" />}
                    </Stack>
                  </Box>

                  <Typography variant="subtitle2" sx={{ fontWeight: 900 }}>
                    Edited by {getActorDisplayName(group.actorEmployeeName, group.actorEmployeeCode)}
                  </Typography>

                  <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
                    {group.actorEmployeeCode} · {humanizeEnum(group.actorRole)}
                  </Typography>

                  <Typography variant="caption" color="text.secondary">
                    Payment: {humanizeEnum(group.paymentStateSnapshot)} · Delivery: {humanizeEnum(group.deliveryStateSnapshot)}
                  </Typography>

                  <Divider />

                  {itemBlocks.length > 0 && (
                    <Stack spacing={0.75}>
                      {itemBlocks.map((block) => (
                        <Box key={block.key}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                            {block.title}
                          </Typography>
                          <Stack spacing={0.25} sx={{ mt: 0.25 }}>
                            {block.details.map((detail) => (
                              <Typography key={detail} variant="body2" color="text.secondary">
                                {detail}
                              </Typography>
                            ))}
                          </Stack>
                        </Box>
                      ))}
                    </Stack>
                  )}

                  {uniqueChangeLines.length > 0 && (
                    <Stack spacing={0.5}>
                      {uniqueChangeLines.map((line) => (
                        <Box key={line.key}>
                          <Typography variant="body2" sx={{ fontWeight: 800 }}>
                            {line.label}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {line.before} → {line.after}
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Stack>
      )}
    </Paper>
  );
}
