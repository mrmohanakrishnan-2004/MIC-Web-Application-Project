import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Paper, Snackbar, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import {
  fetchInProcessBatches,
  fetchInProcessBranches,
  fetchInProcessServices,
} from './inProcessService';
import InProcessAdvancedSearch from './InProcessAdvancedSearch';
import InProcessTable from './InProcessTable';
import ReceiptPreviewDialog from './ReceiptPreviewDialog';
import { OrderEditHistorySection } from '../order-history/OrderEditHistorySection';
import type { BranchFilterOption, InProcessBatch, InProcessFilters } from './inProcessTypes';
import type { ServiceOption } from '../../../types/order';
import { useAuth } from '../../../auth/AuthProvider';
import { PaymentWorkflowDialog } from '../payment/PaymentWorkflowDialog';
import type { ConfirmedOrderBatchResult } from '../payment/paymentTypes';
import { formatCurrency, formatDate, formatTimeFromTimeValue } from './formatters';
import TagGarmentsDialog from '../tagging/TagGarmentsDialog';

const REFRESH_TOKEN_KEY = 'shopkeeper:in-process-refresh-token';

const initialFilters: InProcessFilters = {
  search: '',
  dateFrom: '',
  dateTo: '',
  stage: '',
  serviceId: '',
  paymentStatus: '',
  deliveryType: '',
  branchId: '',
  sortBy: 'placed',
  sortDirection: 'desc',
  page: 1,
  pageSize: 30,
};

const label = (value: string | null | undefined) =>
  value ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Not Available';

const getInProcessRowKey = (batch: InProcessBatch) =>
  `${batch.orderBatchId}:${batch.operationalOrderId ?? batch.orderIds[0] ?? 'batch'}`;

const getEditState = (batch: InProcessBatch) => ({
  editBatch: batch,
  editOrderId: batch.operationalOrderId ?? batch.serviceOrders[0]?.orderId ?? null,
});

const toConfirmedBatch = (batch: InProcessBatch): ConfirmedOrderBatchResult => ({
  orderBatchId: batch.orderBatchId,
  orderBatchNumber: null,
  batch_status: batch.batchStatus,
  confirmed_at: null,
  customer_id: '',
  branch_id: batch.branchId,
  total_operational_orders: batch.serviceOrders.length,
  total_pieces: batch.totalPieces,
  base_subtotal: batch.batchGrandTotal ?? batch.grandTotal,
  express_charge_total: 0,
  grand_total: batch.batchGrandTotal ?? batch.grandTotal,
  child_orders: batch.serviceOrders.map((order) => ({
    order_id: order.orderId,
    order_number: order.orderNumber,
    service_id: order.serviceId,
    service_code: order.serviceCode,
    service_name: order.serviceName,
    is_express: false,
    total_pieces: order.pieceCount,
    base_subtotal: order.subtotal,
    express_charge_total: 0,
    final_total: order.subtotal,
    current_stage: order.currentStage ?? '',
    status: order.status ?? '',
  })),
});

export default function InProcessAdvancedSearchPage() {
  const navigate = useNavigate();
  const { employee } = useAuth();
  const [filters, setFilters] = useState<InProcessFilters>(initialFilters);
  const [rows, setRows] = useState<InProcessBatch[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [branches, setBranches] = useState<BranchFilterOption[]>([]);
  const [metadataLoading, setMetadataLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState('');
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
  const [paymentBatch, setPaymentBatch] = useState<InProcessBatch | null>(null);
  const [receiptBatch, setReceiptBatch] = useState<InProcessBatch | null>(null);
  const [tagBatch, setTagBatch] = useState<InProcessBatch | null>(null);
  const [snack, setSnack] = useState('');
  const selectedBatch = useMemo(
    () => rows.find((batch) => getInProcessRowKey(batch) === selectedRowKey) ?? null,
    [rows, selectedRowKey],
  );

  const canViewMultipleBranches = useMemo(
    () => ['owner', 'admin', 'operations_manager'].includes(employee?.role ?? ''),
    [employee?.role],
  );

  const customerHistory = useMemo(() => {
    if (!selectedBatch) return [];
    const mobile = selectedBatch.customerMobile.trim();
    const name = selectedBatch.customerName.trim().toLowerCase();
    return rows
      .filter((row) => row.customerMobile.trim() === mobile || row.customerName.trim().toLowerCase() === name)
      .sort((left, right) => new Date(right.placedAt).getTime() - new Date(left.placedAt).getTime());
  }, [rows, selectedBatch]);

  const resolveSortDirection = useCallback(
    (nextFilters: InProcessFilters, explicitSortDirection: boolean) => {
      if (explicitSortDirection) return nextFilters.sortDirection;
      if (nextFilters.dateFrom && nextFilters.dateTo) return 'asc';
      return nextFilters.sortDirection;
    },
    [],
  );

  useEffect(() => {
    let mounted = true;
    setMetadataLoading(true);

    Promise.all([
      fetchInProcessServices(),
      canViewMultipleBranches ? fetchInProcessBranches() : Promise.resolve([]),
    ])
      .then(([nextServices, nextBranches]) => {
        if (!mounted) return;
        setServices(nextServices);
        setBranches(nextBranches);
      })
      .catch((nextError: unknown) => {
        if (!mounted) return;
        setError(nextError instanceof Error ? nextError.message : 'Unable to load advanced search filters.');
      })
      .finally(() => {
        if (mounted) setMetadataLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [canViewMultipleBranches]);

  useEffect(() => {
    const refreshToken = window.sessionStorage.getItem(REFRESH_TOKEN_KEY);
    if (!refreshToken) return;
    window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
    setHasSearched(true);
    void runSearch(filters);
  }, []);

  const runSearch = useCallback(async (nextFilters: InProcessFilters) => {
    setLoading(true);
    setError('');
    setHasSearched(true);

    try {
      const result = await fetchInProcessBatches(nextFilters, true);
      setRows(result.rows);
      setTotalCount(result.totalCount);
      setSelectedRowKey(null);
    } catch (nextError: unknown) {
      setRows([]);
      setTotalCount(0);
      setError(nextError instanceof Error ? nextError.message : 'Unable to search in-process orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSearch = (nextFilters: InProcessFilters, explicitSortDirection: boolean) => {
    const resolvedFilters = {
      ...nextFilters,
      sortDirection: resolveSortDirection(nextFilters, explicitSortDirection),
    };
    setFilters(resolvedFilters);
    void runSearch(resolvedFilters);
  };

  const handleClear = () => {
    setFilters(initialFilters);
    setRows([]);
    setTotalCount(0);
    setSelectedRowKey(null);
    setHasSearched(false);
    setError('');
  };

  const updateFiltersAndSearch = (next: Partial<InProcessFilters>) => {
    const nextFilters = { ...filters, ...next };
    setFilters(nextFilters);
    if (hasSearched) void runSearch(nextFilters);
  };

  const handleSortChange = (sortBy: InProcessFilters['sortBy']) => {
    updateFiltersAndSearch({
      sortBy,
      sortDirection: filters.sortBy === sortBy && filters.sortDirection === 'desc' ? 'asc' : 'desc',
      page: 1,
    });
  };

  return (
    <Box sx={{ width: '100%', maxWidth: 'none', minWidth: 0, mx: 0, px: 0, py: 1.5, boxSizing: 'border-box', overflowX: 'hidden' }}>
      <Stack spacing={1.5}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          sx={{ justifyContent: 'space-between', alignItems: { md: 'center' }, gap: 1.5 }}
        >
          <Box>
            <Typography variant="h4" sx={{ fontWeight: 900 }}>
              Advanced Order Search
            </Typography>
            <Typography color="text.secondary">
              Search orders using detailed customer, order, payment, service, and date filters
            </Typography>
          </Box>
          <Button
            variant="outlined"
            startIcon={<ArrowBackRoundedIcon />}
            onClick={() => navigate('/shopkeeper/in-process')}
          >
            Back to In Process
          </Button>
        </Stack>

        <InProcessAdvancedSearch
          filters={filters}
          services={services}
          branches={branches}
          showBranchFilter={canViewMultipleBranches}
          onSearch={handleSearch}
          onClear={handleClear}
          onClose={() => navigate('/shopkeeper/in-process')}
          loading={loading || metadataLoading}
        />

        {error && <Alert severity="error">{error}</Alert>}

        {!hasSearched && !loading && (
          <Alert severity="info">Enter search criteria and click Search.</Alert>
        )}

        {hasSearched && !loading && !error && (
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
            {totalCount} {totalCount === 1 ? 'result' : 'results'} found
          </Typography>
        )}

        {hasSearched && (
          <InProcessTable
            rows={rows}
            loading={loading}
            totalCount={totalCount}
            filters={filters}
            onPageChange={(page) => updateFiltersAndSearch({ page })}
            onPageSizeChange={(pageSize) => updateFiltersAndSearch({ pageSize, page: 1 })}
            onSortChange={handleSortChange}
            onViewDetails={(batch) => setSelectedRowKey(getInProcessRowKey(batch))}
            onTagGarments={setTagBatch}
            onEditOrder={(batch) => navigate(`/shopkeeper/orders/${batch.orderBatchId}/edit`, { state: getEditState(batch) })}
            onRecordPayment={setPaymentBatch}
            onPrintReceipt={setReceiptBatch}
            hasSearch
          />
        )}

        {selectedBatch && (
          <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 1.5 }}>
            <Typography variant="h6" sx={{ fontWeight: 900, mb: 1 }}>
              Customer Details
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' },
                gap: 1,
                mb: 1.5,
              }}
            >
              <Detail label="Customer Name" value={selectedBatch.customerName} />
              <Detail label="Mobile" value={selectedBatch.customerMobile} />
              <Detail label="Address" value={selectedBatch.customerAddress || 'Not Available'} />
            </Box>

            <Typography variant="h6" sx={{ fontWeight: 900, mb: 1 }}>
              Order Summary
            </Typography>
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: 'repeat(4, minmax(0, 1fr))' },
                gap: 1,
                mb: 1.5,
              }}
            >
              <Detail label="Selected Order ID" value={selectedBatch.orderIds.join(', ')} />
              <Detail label="Branch" value={selectedBatch.branchName} />
              <Detail
                label="Created By"
                value={
                  selectedBatch.createdByEmployeeName
                    ? `${selectedBatch.createdByEmployeeName}\n${selectedBatch.createdByEmployeeCode ?? '—'} · ${selectedBatch.createdByEmployeeRole ?? '—'}`
                    : 'Not Available'
                }
              />
              <Detail label="Order Date" value={formatDate(selectedBatch.orderDate || selectedBatch.placedAt)} />
              <Detail label="Total Pieces" value={String(selectedBatch.totalPieces)} />
              <Detail label="Services" value={selectedBatch.services.map((service) => service.serviceName).join(', ')} />
              <Detail label="Current Stage" value={label(selectedBatch.overallStage)} />
              <Detail label="Payment Status" value={label(selectedBatch.paymentStatus)} />
              <Detail label="Delivery Type" value={label(selectedBatch.deliveryType)} />
              <Detail label="Delivery Date" value={`${formatDate(selectedBatch.expectedDeliveryAt)} ${formatTimeFromTimeValue(selectedBatch.expectedDeliveryTime)}`} />
              <Detail label="Grand Total" value={formatCurrency(selectedBatch.grandTotal)} />
              <Detail label="Balance" value={formatCurrency(selectedBatch.balanceAmount)} />
              <Detail label="Notes" value={selectedBatch.notes || 'Not Available'} />
            </Box>

            <Typography variant="h6" sx={{ fontWeight: 900, mb: 1 }}>
              Customer History
            </Typography>
            <Stack spacing={0.75}>
              {customerHistory.map((batch) => (
                <Box
                  key={batch.orderBatchId}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: {
                      xs: '1fr',
                      md: 'minmax(180px, 1.2fr) 110px minmax(160px, 1fr) 90px 120px 120px',
                    },
                    gap: 1,
                    p: 1,
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 1,
                    bgcolor: getInProcessRowKey(batch) === getInProcessRowKey(selectedBatch) ? 'action.hover' : 'background.default',
                  }}
                >
                  <Typography sx={{ fontWeight: 900 }}>{batch.orderIds.join(', ')}</Typography>
                  <Typography>{formatDate(batch.orderDate || batch.placedAt)}</Typography>
                  <Typography noWrap>{batch.services.map((service) => service.serviceName).join(', ')}</Typography>
                  <Typography>{batch.totalPieces} pcs</Typography>
                  <Typography>{label(batch.overallStage)}</Typography>
                  <Typography>{label(batch.paymentStatus)}</Typography>
                </Box>
              ))}
            </Stack>

            <Box sx={{ mt: 1.5 }}>
              <OrderEditHistorySection orderBatchId={selectedBatch.orderBatchId} />
            </Box>
          </Paper>
        )}
      </Stack>

      <PaymentWorkflowDialog
        open={Boolean(paymentBatch)}
        confirmedBatch={paymentBatch ? toConfirmedBatch(paymentBatch) : null}
        customerName={paymentBatch?.customerName ?? 'Customer'}
        customerMobile={paymentBatch?.customerMobile ?? ''}
        branchName={paymentBatch?.branchName ?? ''}
        branchId={paymentBatch?.branchId ?? null}
        orderDate={paymentBatch?.orderDate || paymentBatch?.placedAt || ''}
        onFinish={() => {
          setPaymentBatch(null);
          if (hasSearched) void runSearch(filters);
        }}
      />

      <ReceiptPreviewDialog
        batch={receiptBatch}
        open={Boolean(receiptBatch)}
        onClose={() => setReceiptBatch(null)}
      />

      <TagGarmentsDialog
        batch={tagBatch}
        open={Boolean(tagBatch)}
        onClose={() => setTagBatch(null)}
      />

      <Snackbar open={Boolean(snack)} autoHideDuration={4000} onClose={() => setSnack('')} message={snack} />
    </Box>
  );
}

function Detail({ label: title, value }: { label: string; value: string }) {
  return (
    <Box sx={{ p: 1, borderRadius: 1, bgcolor: 'background.default', minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary">
        {title}
      </Typography>
      <Typography sx={{ fontWeight: 800, whiteSpace: 'pre-line' }}>
        {value || 'Not Available'}
      </Typography>
    </Box>
  );
}
