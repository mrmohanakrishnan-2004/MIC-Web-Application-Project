import {
  Box,
  Chip,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import type {
  InProcessBatch,
  InProcessFilters,
} from './inProcessTypes';
import {
  formatCurrency,
  formatDate,
  formatExpectedDeliveryDate,
  formatServiceStage,
  formatTime,
  formatTimeFromTimeValue,
  hasCompletedDelivery,
  isOverdue,
} from './formatters';
import InProcessActionsMenu from './InProcessActionsMenu';
import { resolveExpectedDelivery } from './expectedDelivery';
import { shopkeeperDebugEnabled } from '../shopkeeperDebug';
import type { InProcessService } from './inProcessTypes';
type Props = {
  rows: InProcessBatch[];
  loading: boolean;
  totalCount: number;
  filters: InProcessFilters;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onSortChange: (sortBy: InProcessFilters['sortBy']) => void;
  onViewDetails: (batch: InProcessBatch) => void;
  onTagGarments?: (batch: InProcessBatch) => void;
  onEditOrder?: (batch: InProcessBatch) => void;
  onRecordPayment?: (batch: InProcessBatch) => void;
  onPrintReceipt?: (batch: InProcessBatch) => void;
  onMarkReady?: (orderId: string) => void;
  onWhatsAppOrder?: (batch: InProcessBatch) => void;
  onMarkDelivered?: (batch: InProcessBatch) => void;
  onRequestTransfer?: (batch: InProcessBatch) => void;
  canRequestTransfer?: (batch: InProcessBatch) => boolean;
  currentRole?: string | null;
  hasSearch: boolean;
};
const stickyActionCellSx = {
  position: 'sticky',
  right: 0,
  bgcolor: 'background.paper',
  borderLeft: '1px solid',
  borderColor: 'divider',
  boxShadow: '-6px 0 10px rgba(15, 23, 42, 0.04)',
};
const columnWidths = [
  '110px',
  '89px',
  '110px',
  '135px',
  '80px',
  '101px',
  '190px',
  '190px',
  '125px',
  '150px',
] as const;
const getOrderReference = (batch: InProcessBatch) =>
  batch.orderIds[0] ?? 'Items Pending';
const getInProcessRowKey = (batch: InProcessBatch) =>
  `${batch.isHistorical ? 'historical' : 'operational'}:${batch.historicalOrderId ?? batch.orderBatchId}:${batch.operationalOrderId ?? batch.orderIds[0] ?? 'batch'}`;
const getServiceItems = (service: InProcessService) =>
  (service.items ?? []).filter((item) => item.quantity > 0);
const serviceHasItemDetails = (service: InProcessService) =>
  getServiceItems(service).length > 0;
const formatStageText = (value: string) =>
  value
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const getBatchStageLabel = (batch: InProcessBatch) => {
  const services = batch.serviceOrders.length > 0 ? batch.serviceOrders : batch.services;
  const serviceText = services.map((service) => `${service.serviceCode ?? ''} ${service.serviceName ?? ''}`).join(' ');
  const serviceStage = services[0]?.currentStage ?? services[0]?.status ?? batch.overallStage;
  return formatServiceStage(serviceStage, batch.overallStage, serviceText) || formatStageText(batch.overallStage);
};
const renderOrderGarments = (batch: InProcessBatch) => {
  const services = batch.serviceOrders.length > 0 ? batch.serviceOrders : batch.services;
  return (
    <Stack spacing={0.75}>
      {services.map((service) => {
        const items = getServiceItems(service);
        return (
          <Box key={service.orderId}>
            <Stack
              direction="row"
              spacing={0.75}
              sx={{
                alignItems: 'center',
                justifyContent: 'center',
                flexWrap: 'wrap',
                rowGap: 0.25,
              }}
            >
              <Typography
                variant="body2"
                sx={{ fontWeight: 900, lineHeight: 1.2 }}
                title={service.serviceName}
              >
                {service.serviceName}
              </Typography>
              {batch.isExpress ? (
                <Chip
                  size="small"
                  color="warning"
                  label="EXPRESS"
                  sx={{
                    width: 'fit-content',
                    height: 20,
                    fontSize: '0.66rem',
                    fontWeight: 900,
                    '& .MuiChip-label': { px: 0.75 },
                  }}
                />
              ) : null}
            </Stack>
            {items.length > 0 ? (
              <Stack spacing={0.15} sx={{ mt: 0.25 }}>
                {items.map((item) => (
                  <Typography
                    key={item.itemId}
                    variant="caption"
                    sx={{
                      display: 'block',
                      color: 'text.primary',
                      fontWeight: 750,
                      lineHeight: 1.18,
                      overflowWrap: 'anywhere',
                    }}
                    title={`${item.garmentName} ×${item.quantity}`}
                  >
                    {item.garmentName.toUpperCase()} ×{item.quantity}
                  </Typography>
                ))}
              </Stack>
            ) : (
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: 'block', fontWeight: 700, mt: 0.25 }}
              >
                {service.pieceCount} {service.pieceCount === 1 ? 'pc' : 'pcs'}
              </Typography>
            )}
          </Box>
        );
      })}
      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 900 }}>
        Qty: {batch.totalPieces}, Pcs: {batch.totalPieces}
        {!services.some(serviceHasItemDetails) ? ' · item details unavailable' : ''}
      </Typography>
    </Stack>
  );
};
export default function InProcessTable({
  rows,
  loading,
  totalCount,
  filters,
  onPageChange,
  onPageSizeChange,
  onSortChange,
  onViewDetails,
  onTagGarments,
  onEditOrder,
  onRecordPayment,
  onPrintReceipt,
  onMarkReady,
  onWhatsAppOrder,
  onMarkDelivered,
  onRequestTransfer,
  canRequestTransfer,
  currentRole,
  hasSearch,
}: Props) {
  if (shopkeeperDebugEnabled) {
    const counts = rows.reduce<Record<string, number>>((accumulator, row) => {
      const rowKey = getInProcessRowKey(row);
      accumulator[rowKey] = (accumulator[rowKey] ?? 0) + 1;
      return accumulator;
    }, {});
    console.debug('[SHOPKEEPER DEBUG] TABLE INPUT', {
      rowCount: rows.length,
      rows: rows.map((row) => ({
        orderBatchId: row.orderBatchId,
        operationalOrderId: row.operationalOrderId,
        displayOrderNumber: row.orderIds[0] ?? 'Items Pending',
      })),
      duplicateBatchCounts: Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 1)),
    });
  }
  const sortLabel = (
    label: string,
    key: InProcessFilters['sortBy'],
  ) => (
    <Box
      component="button"
      type="button"
      onClick={() => onSortChange(key)}
      sx={{
        appearance: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        height: '100%',
        m: 0,
        p: 0,
        border: 0,
        minWidth: 0,
        bgcolor: 'transparent',
        cursor: 'pointer',
        textAlign: 'center',
        color: 'inherit',
        fontSize: '0.75rem',
        fontWeight: 900,
        lineHeight: 1.2,
        fontFamily: 'inherit',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </Box>
  );
  return (
    <Paper
      variant="outlined"
      sx={{
        width: '100%',
        maxWidth: 'none',
        minWidth: 0,
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'background.paper',
      }}
    >
      <TableContainer
        sx={{
          width: '100%',
          maxWidth: 'none',
          minWidth: 0,
          overflowX: 'auto',
          overflowY: 'auto',
          maxHeight: 'calc(100vh - 275px)',
          minHeight: 420,
          '&::-webkit-scrollbar': {
            height: 8,
            width: 8,
          },
          '&::-webkit-scrollbar-thumb': {
            bgcolor: 'action.disabled',
            borderRadius: 999,
          },
          '&::-webkit-scrollbar-track': {
            bgcolor: 'background.default',
          },
        }}
      >
        <Table
          stickyHeader
          size="small"
          sx={{
            width: '100%',
            minWidth: 1280,
            tableLayout: 'fixed',
            '& .MuiTableCell-root': {
              px: 1,
              py: 0.625,
              borderColor: 'divider',
              verticalAlign: 'middle',
              textAlign: 'center',
            },
            '& .MuiTableCell-head': {
              bgcolor: 'grey.50',
              color: 'text.secondary',
              fontSize: '0.72rem',
              fontWeight: 900,
              letterSpacing: '0.035em',
              lineHeight: 1.2,
              whiteSpace: 'nowrap',
              verticalAlign: 'middle',
              height: 36,
            },
            '& .MuiTableRow-root:last-of-type .MuiTableCell-body': {
              borderBottom: 0,
            },
          }}
        >
          <colgroup>
            {columnWidths.map((width, index) => (
              <col key={`${width}-${index}`} style={{ width }} />
            ))}
          </colgroup>
          <TableHead>
            <TableRow>
              <TableCell>
                ORDER ID
              </TableCell>
              <TableCell>
                {sortLabel('PLACED', 'placed')}
              </TableCell>
              <TableCell>
                {sortLabel('CUSTOMER', 'customer')}
              </TableCell>
              <TableCell>
                ORDER / GARMENTS
              </TableCell>
              <TableCell>
                {sortLabel('DELIVERY', 'delivery')}
              </TableCell>
              <TableCell sx={{ '&&': { whiteSpace: 'normal', px: 0.5, letterSpacing: 0 } }}>
                EXPECTED DELIVERY DATE
              </TableCell>
              <TableCell>
                NOTES
              </TableCell>
              <TableCell>
                {sortLabel('STATUS', 'stage')}
              </TableCell>
              <TableCell>
                {sortLabel('TOTAL', 'total')}
              </TableCell>
              <TableCell
                align="center"
                sx={{
                  ...stickyActionCellSx,
                  zIndex: 5,
                  bgcolor: 'grey.50',
                }}
              >
                UPDATE
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading &&
              Array.from({ length: 8 }).map((_, index) => (
                <TableRow key={`skeleton-${index}`}>
                  {Array.from({ length: columnWidths.length }).map(
                    (__, cellIndex) => (
                      <TableCell key={cellIndex}>
                        <Skeleton
                          variant="rounded"
                          height={28}
                        />
                      </TableCell>
                    ),
                  )}
                </TableRow>
              ))}
            {!loading &&
              rows.map((batch) => {
                const isDelivered = hasCompletedDelivery(batch);
                const deliveryDate = isDelivered
                  ? (batch.actualDeliveryDate || batch.deliveredAt)
                  : batch.expectedDeliveryAt;
                const overdue = isOverdue(
                  batch.expectedDeliveryAt,
                  batch.expectedDeliveryTime,
                  batch.batchStatus,
                );
                return (
                  <TableRow
                    key={getInProcessRowKey(batch)}
                    hover
                    onClick={() => onViewDetails(batch)}
                    sx={(theme) => ({
                      cursor: 'pointer',
                      verticalAlign: 'top',
                      bgcolor:
                        batch.editCount > 0
                          ? 'rgba(255, 193, 7, 0.05)'
                          : 'transparent',
                      boxShadow:
                        batch.editCount > 0
                          ? `inset 3px 0 0 ${theme.palette.warning.main}`
                          : 'none',
                      '&:hover': {
                        bgcolor:
                          batch.editCount > 0
                            ? 'rgba(255, 193, 7, 0.1)'
                            : 'action.hover',
                      },
                      '&:hover .sticky-action-cell': {
                        bgcolor:
                          batch.editCount > 0
                            ? 'rgba(255, 193, 7, 0.1)'
                            : 'action.hover',
                      },
                    })}
                  >
                    <TableCell sx={{ overflow: 'hidden' }}>
                      <Stack spacing={0.3} sx={{ alignItems: 'center' }}>
                        <Tooltip
                          title={batch.orderIds.join(', ') || getOrderReference(batch)}
                          placement="top-start"
                        >
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: 950,
                              color: 'primary.main',
                              lineHeight: 1.25,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {getOrderReference(batch)}
                          </Typography>
                        </Tooltip>
                        {batch.orderIds.slice(1).map((orderId) => (
                          <Typography
                            key={orderId}
                            variant="caption"
                            color="primary.main"
                            sx={{
                              fontWeight: 800,
                              lineHeight: 1.2,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {orderId}
                          </Typography>
                        ))}
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          noWrap
                        >
                          {batch.orderIds.length}{' '}
                          {batch.orderIds.length === 1
                            ? 'Order'
                            : 'Orders'}
                        </Typography>
                        {batch.editCount > 0 && (
                          <Chip
                            size="small"
                            variant="outlined"
                            color="warning"
                            label={batch.editCount === 1 ? 'Edited' : `Edited ${batch.editCount} times`}
                            sx={{ maxWidth: '100%', height: 22, fontWeight: 800 }}
                          />
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{ fontWeight: 'fontWeightRegular' }}
                      >
                        {formatDate(batch.placedAt)}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        noWrap
                      >
                        {formatTime(batch.placedAt)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ overflow: 'hidden' }}>
                      <Tooltip
                        title={`${batch.customerName} · ${batch.customerMobile}`}
                        placement="top-start"
                      >
                        <Stack spacing={0.25}>
                          <Typography
                            variant="body2"
                            noWrap
                            sx={{ fontWeight: 800 }}
                          >
                            {batch.customerName}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            noWrap
                          >
                            {batch.customerMobile}
                          </Typography>
                        </Stack>
                      </Tooltip>
                    </TableCell>
                    <TableCell sx={{ overflow: 'hidden' }}>
                      {renderOrderGarments(batch)}
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 800,
                          color: overdue && !isDelivered
                            ? 'error.main'
                            : 'text.primary',
                        }}
                      >
                        {formatDate(deliveryDate)}
                      </Typography>
                      {!isDelivered && batch.expectedDeliveryTime && (
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{
                            color: overdue ? 'error.main' : 'text.secondary',
                            fontWeight: overdue ? 700 : 400,
                          }}
                        >
                          {formatTimeFromTimeValue(batch.expectedDeliveryTime)}
                        </Typography>
                      )}
                      {isDelivered && batch.deliveredAt && (
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                          {formatTime(batch.deliveredAt)}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ '&&': { px: 0.75 } }}>
                      <Typography variant="body2">
                        {batch.isServiceOrderRow
                          ? formatDate(resolveExpectedDelivery(batch.expectedDeliveryAt, batch.placedAt || batch.orderDate))
                          : formatExpectedDeliveryDate(batch.placedAt)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ overflow: 'hidden' }}>
                      <Tooltip
                        title={batch.notes || 'No notes'}
                        placement="top-start"
                      >
                        <Typography
                          variant="body2"
                          color={
                            batch.notes
                              ? 'text.primary'
                              : 'text.disabled'
                          }
                          sx={{
                            whiteSpace: 'pre-line',
                            overflowWrap: 'anywhere',
                            lineHeight: 1.35,
                          }}
                        >
                          {batch.notes || '—'}
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.4} sx={{ alignItems: 'center' }}>
                        <Chip
                          size="small"
                          label={getBatchStageLabel(batch)}
                          color={batch.overallStage.toLowerCase() === 'ready' || getBatchStageLabel(batch).toLowerCase().includes('ready') ? 'success' : 'primary'}
                          sx={{
                            width: 'fit-content',
                            maxWidth: 'none',
                            fontWeight: 900,
                            whiteSpace: 'nowrap',
                            '& .MuiChip-label': {
                              px: 1,
                              overflow: 'visible',
                              textOverflow: 'clip',
                              whiteSpace: 'nowrap',
                            },
                          }}
                        />
                        {batch.currentLocationBranchName && (
                          <Typography variant="caption" color="text.secondary" noWrap>
                            {batch.currentLocationBranchName}
                          </Typography>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.2} sx={{ alignItems: 'center', minWidth: 0 }}>
                        <Typography
                          variant="body2"
                          noWrap
                          sx={{ display: 'block', fontWeight: 950, lineHeight: 1.25 }}
                        >
                          {formatCurrency(batch.grandTotal)}
                        </Typography>
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{
                            display: 'block',
                            fontWeight: 900,
                            lineHeight: 1.25,
                            color:
                              batch.paymentStatus === 'paid'
                                ? 'success.main'
                                : 'warning.dark',
                          }}
                        >
                          {batch.paymentUnavailable
                            ? batch.paymentStatus === 'allocation_unknown'
                              ? 'SERVICE ALLOCATION UNKNOWN'
                              : 'PAYMENT UNAVAILABLE'
                            : batch.paymentStatus === 'paid'
                            ? 'PAID'
                            : 'PENDING'}
                        </Typography>
                        {batch.paymentUnavailable && batch.paymentStatus === 'allocation_unknown' && (
                          <Typography
                            variant="caption"
                            sx={{ display: 'block', fontWeight: 800, lineHeight: 1.25, color: 'text.secondary' }}
                          >
                            Batch received: {formatCurrency(batch.batchTotalPaid ?? batch.totalPaid)}
                          </Typography>
                        )}
                        {!batch.paymentUnavailable && batch.balanceAmount > 0 && (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            noWrap
                            sx={{ display: 'block', fontWeight: 700, lineHeight: 1.25 }}
                          >
                            Due: {formatCurrency(batch.balanceAmount)}
                          </Typography>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell
                      className="sticky-action-cell"
                      align="center"
                      onClick={(event) =>
                        event.stopPropagation()
                      }
                      sx={{
                        zIndex: 3,
                        py: 0.75,
                        transition:
                          'background-color 150ms ease',
                        ...stickyActionCellSx,
                      }}
                    >
                      <InProcessActionsMenu
                        batch={batch}
                        onViewDetails={onViewDetails}
                        onTagGarments={onTagGarments}
                        onEditOrder={onEditOrder}
                        onRecordPayment={onRecordPayment}
                        onPrintReceipt={onPrintReceipt}
                        onMarkReady={onMarkReady}
                        onWhatsAppOrder={onWhatsAppOrder}
                        onMarkDelivered={onMarkDelivered}
                        onRequestTransfer={onRequestTransfer}
                        canRequestTransfer={canRequestTransfer}
                        currentRole={currentRole}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={columnWidths.length}
                  align="center"
                  sx={{ py: 8 }}
                >
                  <Typography
                    variant="h6"
                    sx={{ fontWeight: 800 }}
                  >
                    {hasSearch
                      ? 'No active batch found for this search.'
                      : 'No active orders found.'}
                  </Typography>
                  <Typography color="text.secondary">
                    {hasSearch
                      ? 'Try changing the search text or use Advanced Search.'
                      : 'New confirmed orders will appear here.'}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination
        component="div"
        count={totalCount}
        page={Math.max(filters.page - 1, 0)}
        onPageChange={(_, nextPage) =>
          onPageChange(nextPage + 1)
        }
        rowsPerPage={filters.pageSize}
        onRowsPerPageChange={(event) =>
          onPageSizeChange(Number(event.target.value))
        }
        rowsPerPageOptions={[15, 30, 50, 100]}
        sx={{
          width: '100%',
          minHeight: 52,
          borderTop: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          '& .MuiTablePagination-toolbar': {
            minHeight: 52,
            px: 2,
          },
        }}
      />
    </Paper>
  );
}
