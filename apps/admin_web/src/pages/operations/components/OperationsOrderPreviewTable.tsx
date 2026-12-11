import {
  Box,
  Button,
  Chip,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Stack,
  Typography,
} from '@mui/material';

import type { ActiveOrder } from '../../../types/operations';
import type { OperationsPreviewColumn } from '../operationsDashboardTypes';
import OperationsEmptyState from './OperationsEmptyState';
import OperationsOrderActionsMenu from './OperationsOrderActionsMenu';
import { isDelayedOrder, isExpressOrder } from './operationsOrderPriority';
import type { ReadyTransition } from '../../../services/orderService';

type Props = {
  columns: OperationsPreviewColumn[];
  rows: ActiveOrder[];
  loading?: boolean;
  maxRows?: number;
  actionLabel?: string;
  emptyMessage?: string;
  onRowClick?: (order: ActiveOrder) => void;
  onOpenDetails?: (order: ActiveOrder) => void;
  onBranchTransfer?: (order: ActiveOrder) => void;
  onEditOrder?: (order: ActiveOrder) => void;
  onMarkReady?: (order: ActiveOrder, readyType: ReadyTransition) => void;
  onWhatsAppOrder?: (order: ActiveOrder) => void | Promise<void>;
  readyOrderId?: string | null;
};

const label = (value: string | null | undefined) =>
  value ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '—';

const stageLabel = (order: ActiveOrder) => {
  const stage = (order.current_stage ?? order.current_stage_name ?? '').trim().toLowerCase();
  if (stage === 'ready') return 'Ironing Ready';
  if (stage === 'waiting_for_ironing' || stage === 'ironing') {
    const service = `${order.service_code ?? ''} ${order.service_name ?? ''}`.toLowerCase();
    if (service.includes('laundry') || service.includes('laundry_iron') || service.includes('laundry + ironing')) {
      return 'Washing Ready';
    }
  }
  return label(order.current_stage_name ?? order.current_stage);
};

const isSareePrePleatingOrder = (order: ActiveOrder) => {
  const serviceCode = (order.service_code ?? '').trim().toUpperCase();
  if (serviceCode === 'SAREE_PREPLEAT') return true;

  const serviceName = (order.service_name ?? '').trim().toLowerCase().replace(/[\s_-]+/g, '');
  return serviceName.includes('sareeprepleat') || serviceName.includes('sareeprepleating');
};

const PrePleatingChip = () => (
  <Chip
    size="small"
    label="PRE-PLEATING"
    variant="filled"
    sx={{
      width: 'fit-content',
      bgcolor: '#1b7f3a',
      color: '#fff',
      fontWeight: 900,
      letterSpacing: 0.3,
      border: '1px solid',
      borderColor: '#145c2a',
      '& .MuiChip-label': { px: 0.9 },
    }}
  />
);

const PrePleatingNotes = ({ notes }: { notes: string | null | undefined }) => {
  const trimmedNotes = notes?.trim();
  if (!trimmedNotes) return null;
  const noteLines = trimmedNotes
    .split(/<br\s*\/?>/i)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <Box
      sx={{
        bgcolor: 'rgba(27, 127, 58, 0.10)',
        border: '1px solid',
        borderColor: 'rgba(27, 127, 58, 0.45)',
        borderRadius: 1,
        px: 0.75,
        py: 0.4,
      }}
    >
      <Typography variant="caption" sx={{ color: '#145c2a', fontWeight: 800 }}>
        Notes:{' '}
      </Typography>
      {noteLines.map((line, index) => (
        <Typography
          key={`${line}-${index}`}
          variant="caption"
          component="span"
          sx={{ color: 'text.primary', fontWeight: 700, display: index === 0 ? 'inline' : 'block' }}
        >
          {line}
        </Typography>
      ))}
    </Box>
  );
};

const deliveryTypeLabel = (value: string | null | undefined) => {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === 'home_delivery') return 'Home Delivery';
  if (normalized === 'customer_pickup') return 'Branch Delivery';
  return '—';
};

const formatDateTime = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
};

const formatMinutes = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value < 60) return `${value}m`;
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
};

const getPriorityBadges = (order: ActiveOrder) => {
  const badges: Array<{ label: string; color: 'default' | 'error' | 'warning'; variant: 'filled' | 'outlined' }> = [];
  if (isDelayedOrder(order)) {
    badges.push({ label: 'DELAYED', color: 'error', variant: 'filled' });
  }
  if (isExpressOrder(order)) {
    badges.push({ label: 'EXPRESS', color: 'warning', variant: isDelayedOrder(order) ? 'outlined' : 'filled' });
  }
  if (!badges.length) {
    badges.push({ label: 'Normal', color: 'default', variant: 'outlined' });
  }
  return badges;
};

const getQueueRowTone = (order: ActiveOrder) => {
  if (isSareePrePleatingOrder(order)) {
    return {
      backgroundColor: 'rgba(46, 125, 50, 0.12)',
      borderColor: '#1b7f3a',
    };
  }
  if (isDelayedOrder(order)) {
    return {
      backgroundColor: 'rgba(211, 47, 47, 0.08)',
      borderColor: 'rgba(211, 47, 47, 0.35)',
    };
  }
  if (isExpressOrder(order)) {
    return {
      backgroundColor: 'rgba(245, 124, 0, 0.10)',
      borderColor: 'rgba(245, 124, 0, 0.35)',
    };
  }
  if ((order.edit_count ?? 0) > 0) {
    return {
      backgroundColor: 'rgba(237, 108, 2, 0.08)',
      borderColor: 'rgba(237, 108, 2, 0.38)',
    };
  }
  return {
    backgroundColor: 'transparent',
    borderColor: 'divider',
  };
};

const renderCell = (
  order: ActiveOrder,
  columnKey: string,
  onMarkReady?: (order: ActiveOrder, readyType: ReadyTransition) => void,
  readyOrderId?: string | null,
) => {
  switch (columnKey) {
    case 'order':
      return (
        <Stack spacing={0.5} sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, color: 'primary.main' }} noWrap>
            {order.order_number}
          </Typography>
          {isExpressOrder(order) ? (
            <Chip
              size="small"
              label="EXPRESS"
              color="warning"
              sx={{ width: 'fit-content', fontWeight: 800 }}
            />
          ) : null}
          {(order.edit_count ?? 0) > 0 && (
            <Chip
              size="small"
              label={(order.edit_count ?? 0) === 1 ? 'Edited' : `Edited ${order.edit_count} times`}
              color="warning"
              variant="outlined"
              sx={{ width: 'fit-content', fontWeight: 600 }}
            />
          )}
        </Stack>
      );
    case 'fromBranch':
    case 'branch':
      return (
        <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
          {order.branch_name}
        </Typography>
      );
    case 'customer':
      return (
        <Stack spacing={0.15} sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap sx={{ fontWeight: 400 }}>
            {order.customer_name || '—'}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ fontWeight: 400 }}>
            {order.customer_mobile || '—'}
          </Typography>
        </Stack>
      );
    case 'summary':
      return (
        <Stack spacing={0.15} sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>
            {order.customer_name}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ fontWeight: 400 }}>
            {[order.branch_name, order.service_name ?? order.service_code ?? '—'].filter(Boolean).join(' • ')}
          </Typography>
          {isSareePrePleatingOrder(order) ? <PrePleatingChip /> : null}
          {isSareePrePleatingOrder(order) ? <PrePleatingNotes notes={order.notes} /> : null}
        </Stack>
      );
    case 'service':
      return (
        <Stack spacing={0.3} sx={{ minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: 400 }}>
            {order.service_name ?? order.service_code ?? '—'}
          </Typography>
          {isSareePrePleatingOrder(order) ? <PrePleatingChip /> : null}
          {isSareePrePleatingOrder(order) ? <PrePleatingNotes notes={order.notes} /> : null}
        </Stack>
      );
    case 'items':
    case 'garments':
      return <Typography variant="body2" sx={{ fontWeight: 500 }}>{order.total_garments}</Typography>;
    case 'receivedAt':
      return <Typography variant="body2" noWrap sx={{ fontWeight: 400 }}>{formatDateTime(order.stage_started_at)}</Typography>;
    case 'currentStage':
    case 'stage':
      return <Chip size="small" label={stageLabel(order)} color="primary" variant="outlined" />;
    case 'staff':
      return <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>{order.assigned_staff_name ?? order.responsible_employee_name ?? 'Unassigned'}</Typography>;
    case 'time':
      return formatMinutes(order.elapsed_minutes ?? 0);
    case 'priority':
      return (
        <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {getPriorityBadges(order).map((badge) => (
            <Chip
              key={badge.label}
              size="small"
              label={badge.label}
              color={badge.color}
              variant={badge.variant}
            />
          ))}
        </Stack>
      );
    case 'delivery':
      return (
          <Typography variant="body2" color={order.is_delayed ? 'error.main' : 'text.primary'} noWrap sx={{ fontWeight: 500 }}>
            {formatDateTime(order.expected_delivery_at)}
          </Typography>
      );
    case 'destination':
      return (
        <Typography variant="body2" color="text.secondary" noWrap sx={{ fontWeight: 400 }}>
          {deliveryTypeLabel(order.delivery_type)}
          </Typography>
      );
    case 'action':
      if (onMarkReady) {
        const stage = String(order.current_stage ?? '').trim().toLowerCase();
        const eligibleStages = new Set([
          'waiting_for_washing',
          'washing',
          'drying',
          'waiting_for_ironing',
          'ironing',
        ]);
        const canMarkReady = eligibleStages.has(stage);
        const isPending = readyOrderId === order.order_id;
        return (
          <Tooltip title={canMarkReady ? 'Mark this service order ready' : 'This service order is not yet eligible for Ready'}>
            <span>
              <Button
                size="small"
                variant="contained"
                disabled={!canMarkReady || isPending}
                onClick={(event) => {
                  event.stopPropagation();
                  onMarkReady(order, 'ironing');
                }}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {isPending ? 'Marking…' : 'Mark Ready'}
              </Button>
            </span>
          </Tooltip>
        );
      }
      return (
        <Tooltip title="Order details will be added in the next phase">
          <span>
            <Button size="small" variant="text" disabled>
              Open
            </Button>
          </span>
        </Tooltip>
      );
    case 'assignAction':
      return (
        <Tooltip title="Assignment workflow is not yet wired">
          <span>
            <Button size="small" variant="contained" disabled>
              Assign
            </Button>
          </span>
        </Tooltip>
      );
    case 'dispatchAction':
      return (
        <Tooltip title="Dispatch workflow is not yet wired">
          <span>
            <Button size="small" variant="contained" disabled>
              Dispatch
            </Button>
          </span>
        </Tooltip>
      );
    default:
      return '—';
  }
};

export default function OperationsOrderPreviewTable({
  columns,
  rows,
  loading = false,
  maxRows = 6,
  actionLabel,
  emptyMessage,
  onRowClick,
  onOpenDetails,
  onBranchTransfer,
  onEditOrder,
  onMarkReady,
  onWhatsAppOrder,
  readyOrderId,
}: Props) {
  const maxHeight = rows.length > maxRows ? 56 * maxRows + 56 : undefined;
  const tableMinWidth = columns.reduce((total, column) => total + (column.minWidth ?? 0), 0);

  if (!loading && rows.length === 0) {
    return <OperationsEmptyState message={emptyMessage} />;
  }

  return (
    <TableContainer
      sx={{
        overflowX: 'auto',
        overflowY: maxHeight ? 'auto' : 'visible',
        flex: '1 1 auto',
        maxHeight,
        minHeight: 0,
      }}
    >
      <Table
        size="small"
        stickyHeader
        aria-label="Operations order preview table"
        sx={{
          tableLayout: 'fixed',
          minWidth: tableMinWidth,
          '& .MuiTableCell-root': {
            px: 1.25,
            py: 1,
            verticalAlign: 'top',
          },
          '& .MuiTableCell-head': {
            bgcolor: 'grey.50',
            color: 'text.secondary',
            fontWeight: 600,
            lineHeight: 1.15,
            whiteSpace: 'nowrap',
          },
          '& .MuiTableRow-root:last-of-type .MuiTableCell-body': {
            borderBottom: 0,
          },
          '& .MuiTableRow-root:hover .MuiTableCell-body': {
            bgcolor: 'rgba(23, 107, 135, 0.02)',
          },
        }}
      >
        <TableHead>
          <TableRow>
            {columns.map((column) => (
              <TableCell
                key={column.key}
                align={column.align}
                sx={{
                  minWidth: column.minWidth,
                  width: column.minWidth ?? 'auto',
                  bgcolor: 'grey.50',
                  whiteSpace: 'nowrap',
                }}
              >
                {column.label}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {loading
            ? Array.from({ length: 4 }).map((_, rowIndex) => (
                <TableRow key={rowIndex}>
                  {columns.map((column) => (
                    <TableCell key={column.key} align={column.align}>
                      <Skeleton height={24} />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : rows.map((order) => {
                const rowTone = getQueueRowTone(order);
                return (
                  <TableRow
                    key={order.order_id}
                    hover
                    onClick={onRowClick ? () => onRowClick(order) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              onRowClick(order);
                            }
                          }
                        : undefined
                    }
                    tabIndex={onRowClick ? 0 : undefined}
                    role={onRowClick ? 'button' : undefined}
                    sx={{
                      cursor: onRowClick ? 'pointer' : 'default',
                      '& > .MuiTableCell-body': {
                        backgroundColor: rowTone.backgroundColor,
                      },
                      '& > .MuiTableCell-body:first-of-type': {
                        borderLeft: '4px solid',
                        borderLeftColor: rowTone.borderColor,
                        pl: 1,
                      },
                      '&:focus-visible': onRowClick
                        ? {
                            outline: '3px solid',
                            outlineColor: 'primary.main',
                            outlineOffset: -3,
                          }
                        : undefined,
                    }}
                  >
                    {columns.map((column) => (
                      <TableCell
                        key={column.key}
                        align={column.align}
                        onClick={column.key === 'action' ? (event) => event.stopPropagation() : undefined}
                        onKeyDown={column.key === 'action' ? (event) => event.stopPropagation() : undefined}
                        className={column.key === 'action' ? 'sticky-action-cell' : undefined}
                        sx={column.key === 'action' ? {
                          overflow: 'visible',
                          position: 'sticky',
                          right: 0,
                          zIndex: 2,
                          minWidth: Math.max(column.minWidth ?? 0, 190),
                          backgroundColor: rowTone.backgroundColor,
                          boxShadow: '-4px 0 10px rgba(15, 23, 42, 0.08)',
                        } : { overflow: 'hidden' }}
                      >
                        {column.key === 'action' && (onOpenDetails || onEditOrder || onMarkReady || onWhatsAppOrder)
                          ? (
                            <OperationsOrderActionsMenu
                              order={order}
                              onOpenDetails={onOpenDetails}
                              onBranchTransfer={onBranchTransfer}
                              onEditOrder={onEditOrder}
                              onMarkReady={onMarkReady}
                              onWhatsAppOrder={onWhatsAppOrder}
                              readyOrderId={readyOrderId}
                            />
                          )
                          : column.key === 'action' && actionLabel
                            ? (
                              <Tooltip title={actionLabel}>
                                <span>
                                  <Button size="small" variant="text" disabled>
                                    {actionLabel}
                                  </Button>
                                </span>
                              </Tooltip>
                            )
                            : renderCell(order, column.key, onMarkReady, readyOrderId)}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
        </TableBody>
      </Table>
      <Box sx={{ px: 2, py: 1, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
        <Typography variant="caption" color="text.secondary">
          {rows.length > maxRows
            ? `Showing first ${maxRows} of ${rows.length} records. Scroll for more.`
            : `Showing all ${rows.length} records.`}
        </Typography>
      </Box>
    </TableContainer>
  );
}

