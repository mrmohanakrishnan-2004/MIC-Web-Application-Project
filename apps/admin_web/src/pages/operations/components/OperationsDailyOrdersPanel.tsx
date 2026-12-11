
import { useEffect, useMemo, useState } from 'react';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Popper,
  type PopperProps,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  fetchBranches,
  fetchOperationsOrderExportRows,
  type OperationsOrderExportRow,
} from '../../../services/operationsService';
import { downloadXlsx } from '../../../utils/xlsxExport';
import { fetchInProcessServices } from '../../shopkeeper/in-process/inProcessService';
import { formatCurrency } from '../../shopkeeper/in-process/formatters';
import type { ServiceOption } from '../../../types/order';

type BranchOption = { id: string; branchName: string };
type DailyPriorityFilter = '' | 'express' | 'normal';
type DailyPaymentFilter = '' | 'paid' | 'partially_paid' | 'unpaid' | 'allocation_unknown';
type DailyDeliveryFilter = '' | 'customer_pickup' | 'home_delivery';
type ImportPreviewRow = { rowNumber: number; values: string[]; errors: string[] };

export type OperationsDailyOrdersListFilters = {
  fromDate: string;
  toDate: string;
  branchId: string;
  serviceId: string;
  stage: string;
  priority: DailyPriorityFilter;
  paymentStatus: DailyPaymentFilter;
  deliveryType: DailyDeliveryFilter;
  search: string;
};

type OperationsDailyOrdersPanelProps = {
  onApplyToList?: (filters: OperationsDailyOrdersListFilters) => void;
  onResetList?: () => void;
};

const IST_TIME_ZONE = 'Asia/Kolkata';

const stageOptions = [
  { value: 'received', label: 'Received' },
  { value: 'sorting', label: 'Sorting' },
  { value: 'tagging', label: 'Tagging' },
  { value: 'waiting_for_washing', label: 'Waiting for Washing' },
  { value: 'washing', label: 'Washing' },
  { value: 'drying', label: 'Drying' },
  { value: 'waiting_for_ironing', label: 'Waiting for Ironing' },
  { value: 'ironing', label: 'Ironing' },
  { value: 'quality_check', label: 'Quality Check' },
  { value: 'packing', label: 'Packing' },
  { value: 'ready', label: 'Ready' },
  { value: 'delivered', label: 'Delivered' },
];

const isoDate = (date: Date) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const indiaDate = (offsetDays = 0) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const year = Number(parts.find((part) => part.type === 'year')?.value ?? new Date().getFullYear());
  const month = Number(parts.find((part) => part.type === 'month')?.value ?? new Date().getMonth() + 1);
  const day = Number(parts.find((part) => part.type === 'day')?.value ?? new Date().getDate());

  return isoDate(new Date(Date.UTC(year, month - 1, day + offsetDays)));
};

const formatIndiaDateTime = (value: string | null | undefined) => {
  if (!value) return '';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const istDateBoundaryMs = (value: string, offsetDays = 0) => {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return Number.NaN;
  return Date.UTC(year, month - 1, day + offsetDays, -5, -30);
};

const placedTimestampMs = (row: OperationsOrderExportRow) => {
  const value = row.orderDate ?? row.confirmedAt;
  if (!value) return Number.NaN;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return istDateBoundaryMs(value);
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : istDateBoundaryMs(value.slice(0, 10));
};

const toNumber = (value: unknown) => {
  const next = Number(value ?? 0);
  return Number.isFinite(next) ? next : 0;
};

const itemSummary = (row: OperationsOrderExportRow) =>
  row.serviceName ?? 'Service item details unavailable';

const matchesClientFilters = (
  row: OperationsOrderExportRow,
  filters: {
    fromDate: string;
    toDate: string;
    paymentStatus: DailyPaymentFilter;
    deliveryType: DailyDeliveryFilter;
  },
) => {
  const placedMs = placedTimestampMs(row);
  const startDate = filters.fromDate || filters.toDate;
  const endDate = filters.toDate || filters.fromDate;

  if (startDate && endDate) {
    const fromMs = istDateBoundaryMs(startDate);
    const toExclusiveMs = istDateBoundaryMs(endDate, 1);
    if (
      !Number.isFinite(placedMs) ||
      !Number.isFinite(fromMs) ||
      !Number.isFinite(toExclusiveMs)
    ) {
      return false;
    }
    if (placedMs < fromMs || placedMs >= toExclusiveMs) return false;
  }

  if (filters.paymentStatus && row.paymentStatus !== filters.paymentStatus) return false;
  if (filters.deliveryType === 'home_delivery' && row.orderType !== 'home_delivery') return false;
  if (filters.deliveryType === 'customer_pickup' && row.orderType === 'home_delivery') return false;

  return true;
};

const compareDailyOrdersNewestFirst = (
  left: OperationsOrderExportRow,
  right: OperationsOrderExportRow,
) => {
  const leftTime = placedTimestampMs(left);
  const rightTime = placedTimestampMs(right);
  const safeLeftTime = Number.isFinite(leftTime) ? leftTime : 0;
  const safeRightTime = Number.isFinite(rightTime) ? rightTime : 0;

  if (safeLeftTime !== safeRightTime) return safeRightTime - safeLeftTime;
  return right.orderId.localeCompare(left.orderId);
};

const exportRows = (rows: OperationsOrderExportRow[]) =>
  rows.map((row) => ({
    orderNumber: row.orderNumber,
    batchId: row.orderBatchId,
    placedAt: formatIndiaDateTime(row.orderDate ?? row.confirmedAt),
    branch: row.branchName,
    customer: row.customerName,
    mobile: '',
    service: row.serviceName ?? '',
    garments: itemSummary(row),
    totalPieces: toNumber(row.totalPieces),
    serviceTotal: toNumber(row.grandTotal),
    servicePaid: toNumber(row.totalPaid),
    serviceBalance: toNumber(row.balanceAmount),
    batchPaid: toNumber(row.batchTotalPaid),
    unallocatedBatchPaid: toNumber(row.unallocatedBatchPaid),
    paymentStatus: row.paymentStatus ?? '',
    stage: row.currentStage ?? '',
    deliveryType: row.orderType === 'home_delivery' ? 'home delivery' : 'customer pickup',
    expectedDelivery: formatIndiaDateTime(row.expectedDeliveryAt),
    actualDeliveryDate: row.actualDeliveryDate,
    deliveredAt: row.deliveredAt,
    latestPaymentDate: row.latestPaymentDate,
    status: row.status ?? '',
  }));

const readZipEntries = async (file: File) => {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocdOffset = -1;

  for (let offset = bytes.length - 22; offset >= 0; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      eocdOffset = offset;
      break;
    }
  }

  if (eocdOffset < 0) throw new Error('Invalid .xlsx file.');

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const centralDirectoryOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();
  const entries: Record<string, string> = {};

  for (let index = 0, offset = centralDirectoryOffset; index < entryCount; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;

    const compression = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const fileName = decoder.decode(bytes.slice(offset + 46, offset + 46 + fileNameLength));
    const localNameLength = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLength = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLength + localExtraLength;
    const compressed = bytes.slice(dataStart, dataStart + compressedSize);

    if (compression === 0) {
      entries[fileName] = decoder.decode(compressed);
    } else if (compression === 8) {
      const DecompressionCtor = (
        globalThis as typeof globalThis & {
          DecompressionStream?: new (format: string) => TransformStream;
        }
      ).DecompressionStream;

      if (!DecompressionCtor) {
        throw new Error('This browser cannot preview compressed .xlsx files.');
      }

      const stream = new Blob([compressed])
        .stream()
        .pipeThrough(new DecompressionCtor('deflate-raw'));

      entries[fileName] = decoder.decode(
        await new Response(stream).arrayBuffer(),
      );
    }

    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  return entries;
};

const decodeXmlText = (value: string) =>
  value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

const parsePreviewWorkbook = async (
  file: File,
): Promise<ImportPreviewRow[]> => {
  const entries = await readZipEntries(file);
  const sheetXml = entries['xl/worksheets/sheet1.xml'];

  if (!sheetXml) {
    throw new Error('Unable to find the first worksheet in this workbook.');
  }

  const sharedXml = entries['xl/sharedStrings.xml'];

  const sharedStrings = sharedXml
    ? Array.from(
        sharedXml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g),
      ).map((match) => decodeXmlText(match[1]))
    : [];

  const rows = Array.from(
    sheetXml.matchAll(/<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g),
  ).slice(0, 26);

  return rows.map((rowMatch) => {
    const values = Array.from(
      rowMatch[2].matchAll(
        /<c[^>]*(?:t="(\w+)")?[^>]*>[\s\S]*?(?:<v>([\s\S]*?)<\/v>)?[\s\S]*?<\/c>/g,
      ),
    ).map((cellMatch) => {
      const raw = cellMatch[2] ?? '';
      if (cellMatch[1] === 's') {
        return sharedStrings[Number(raw)] ?? '';
      }
      return decodeXmlText(raw);
    });

    return {
      rowNumber: Number(rowMatch[1]),
      values,
      errors: values.length === 0 ? ['Empty row'] : [],
    };
  });
};

// Keep Service and Stage lists anchored below their fields.
const BottomOnlyPopper = (props: PopperProps) => (
  <Popper
    {...props}
    placement="bottom-start"
    modifiers={[
      { name: 'flip', enabled: false },
      { name: 'preventOverflow', enabled: false },
    ]}
  />
);

export default function OperationsDailyOrdersPanel({
  onApplyToList,
  onResetList,
}: OperationsDailyOrdersPanelProps) {
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [branchId, setBranchId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [stage, setStage] = useState('');
  const [priority, setPriority] = useState<DailyPriorityFilter>('');
  const [paymentStatus, setPaymentStatus] = useState<DailyPaymentFilter>('');
  const [deliveryType, setDeliveryType] = useState<DailyDeliveryFilter>('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<OperationsOrderExportRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [lastAppliedLabel, setLastAppliedLabel] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [importRows, setImportRows] = useState<ImportPreviewRow[]>([]);
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);

  const dateInvalid = Boolean(fromDate && toDate && fromDate > toDate);

  useEffect(() => {
    let mounted = true;
    setMetadataLoading(true);

    Promise.all([
      fetchBranches().then((branchRows) =>
        branchRows.map((branch) => ({
          id: String(branch.id),
          branchName: String(branch.branch_name ?? 'Branch'),
        })),
      ),
      fetchInProcessServices(),
    ])
      .then(([nextBranches, nextServices]) => {
        if (!mounted) return;
        setBranches(nextBranches);
        setServices(nextServices);
      })
      .catch((nextError) => {
        if (!mounted) return;
        setError(
          nextError instanceof Error
            ? nextError.message
            : 'Unable to load Daily Orders filters.',
        );
      })
      .finally(() => {
        if (mounted) setMetadataLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const currentListFilters = (): OperationsDailyOrdersListFilters => ({
    fromDate,
    toDate,
    branchId,
    serviceId,
    stage,
    priority,
    paymentStatus,
    deliveryType,
    search,
  });

  const fetchRows = async () => {
    if (dateInvalid) {
      setError('From Date cannot be after To Date.');
      setRows([]);
      setLoaded(true);
      return [];
    }

    setLoading(true);
    setError('');

    try {
      const allRows = await fetchOperationsOrderExportRows({
        startDate: fromDate || toDate || '2000-01-01',
        endDate: toDate || fromDate || indiaDate(),
        branchId: branchId || undefined,
        service: serviceId || undefined,
        stage: stage || undefined,
        priority: priority || undefined,
        search: search || undefined,
      });

      const filtered = allRows
        .filter((row) =>
          matchesClientFilters(row, {
            fromDate,
            toDate,
            paymentStatus,
            deliveryType,
          }),
        )
        .sort(compareDailyOrdersNewestFirst);

      setRows(filtered);
      setLoaded(true);
      setLastAppliedLabel(
        fromDate && toDate
          ? `${fromDate} to ${toDate}`
          : fromDate
            ? `On ${fromDate}`
            : toDate
              ? `On ${toDate}`
              : 'All dates',
      );

      return filtered;
    } catch (nextError) {
      const message =
        nextError instanceof Error
          ? nextError.message
          : 'Unable to load Daily Orders.';

      setRows([]);
      setLoaded(true);
      setError(message);
      throw nextError;
    } finally {
      setLoading(false);
    }
  };

  const resetFilters = () => {
    setFromDate('');
    setToDate('');
    setBranchId('');
    setServiceId('');
    setStage('');
    setPriority('');
    setPaymentStatus('');
    setDeliveryType('');
    setSearch('');
    setRows([]);
    setLoaded(false);
    setLastAppliedLabel('');
    setError('');
  };

  const handleExport = async () => {
    if (dateInvalid) {
      setError('From Date cannot be after To Date.');
      return;
    }

    setExporting(true);
    setError('');

    try {
      const matchingRows = await fetchRows();

      downloadXlsx(
        `daily-orders-${fromDate || toDate || 'all'}-to-${toDate || fromDate || 'today'}.xlsx`,
        [
          { header: 'Order Number', value: (row) => row.orderNumber },
          { header: 'Batch ID', value: (row) => row.batchId },
          { header: 'Placed At', value: (row) => row.placedAt },
          { header: 'Branch', value: (row) => row.branch },
          { header: 'Customer', value: (row) => row.customer },
          { header: 'Mobile', value: (row) => row.mobile },
          { header: 'Service', value: (row) => row.service },
          { header: 'Garments', value: (row) => row.garments },
          { header: 'Pieces', value: (row) => row.totalPieces },
          { header: 'Service Total', value: (row) => row.serviceTotal.toFixed(2) },
          { header: 'Service Paid', value: (row) => row.servicePaid.toFixed(2) },
          { header: 'Service Balance', value: (row) => row.serviceBalance.toFixed(2) },
          { header: 'Batch Paid', value: (row) => row.batchPaid.toFixed(2) },
          { header: 'Unallocated Batch Paid', value: (row) => row.unallocatedBatchPaid.toFixed(2) },
          { header: 'Payment Allocation', value: (row) => row.paymentStatus },
          { header: 'Stage', value: (row) => row.stage },
          { header: 'Delivery Type', value: (row) => row.deliveryType },
          { header: 'Due Date', value: (row) => row.expectedDelivery },
          { header: 'Actual Delivery Date', value: (row) => row.actualDeliveryDate ?? '' },
          { header: 'Delivery Recorded At', value: (row) => row.deliveredAt ?? '' },
          { header: 'Latest Payment Date', value: (row) => row.latestPaymentDate ?? '' },
          { header: 'Status', value: (row) => row.status },
        ],
        exportRows(matchingRows),
      );
    } catch (nextError) {
      setError(
        nextError instanceof Error
          ? nextError.message
          : 'Unable to export Daily Orders.',
      );
    } finally {
      setExporting(false);
    }
  };

  const handleImport = async (file: File | null) => {
    if (!file) return;

    setImporting(true);
    setImportError('');
    setImportRows([]);

    try {
      if (!file.name.toLowerCase().endsWith('.xlsx')) {
        throw new Error('Select an .xlsx file.');
      }

      setImportRows(await parsePreviewWorkbook(file));
    } catch (nextError) {
      setImportError(
        nextError instanceof Error
          ? nextError.message
          : 'Unable to preview workbook.',
      );
    } finally {
      setImporting(false);
    }
  };

  const dropdownMenuProps = {
    anchorOrigin: {
      vertical: 'bottom' as const,
      horizontal: 'left' as const,
    },
    transformOrigin: {
      vertical: 'top' as const,
      horizontal: 'left' as const,
    },
    PaperProps: {
      sx: {
        maxHeight: 280,
        overflowY: 'auto' as const,
      },
    },
  };

  const summary = useMemo(() => {
    const batchIds = new Set(rows.map((row) => row.orderBatchId));

    return {
      orders: rows.length,
      batches: batchIds.size,
      total: rows.reduce((sum, row) => sum + toNumber(row.grandTotal), 0),
      paid: rows.reduce((sum, row) => sum + toNumber(row.totalPaid), 0),
    };
  }, [rows]);

  return (
    <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
      <Stack spacing={1.25}>
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={1}
          sx={{
            justifyContent: 'space-between',
            alignItems: { md: 'center' },
          }}
        >
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 900 }}>
              Daily Orders
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Orders by placed date using the authorized Operations export data.
            </Typography>
          </Box>

          <Stack
            direction="row"
            spacing={1}
            sx={{ flexWrap: 'wrap', rowGap: 1 }}
          >
            <Button
              component="label"
              variant="outlined"
              size="small"
              startIcon={<UploadFileRoundedIcon />}
              disabled={importing}
            >
              Import Excel Preview Only
              <input
                hidden
                type="file"
                accept=".xlsx"
                onChange={(event) =>
                  void handleImport(event.target.files?.[0] ?? null)
                }
              />
            </Button>

            <Button
              variant="contained"
              size="small"
              startIcon={<FileDownloadRoundedIcon />}
              onClick={() => void handleExport()}
              disabled={exporting || loading || dateInvalid}
            >
              {exporting ? 'Exporting...' : 'Export Excel'}
            </Button>
          </Stack>
        </Stack>

        <Box
          sx={{
            display: 'grid',
            gap: 1,
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, minmax(0, 1fr))',
              lg: 'repeat(5, minmax(0, 1fr))',
            },
          }}
        >
          <TextField
            size="small"
            type="date"
            label="From Date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            error={dateInvalid}
          />

          <TextField
            size="small"
            type="date"
            label="To Date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
            slotProps={{ inputLabel: { shrink: true } }}
            error={dateInvalid}
          />

          <FormControl size="small">
            <InputLabel>Branch</InputLabel>
            <Select
              MenuProps={dropdownMenuProps}
              value={branchId}
              label="Branch"
              onChange={(event) => setBranchId(event.target.value)}
              disabled={metadataLoading}
            >
              <MenuItem value="">All Branches</MenuItem>
              {branches.map((branch) => (
                <MenuItem key={branch.id} value={branch.id}>
                  {branch.branchName}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Autocomplete
            size="small"
            disablePortal={false}
            slots={{ popper: BottomOnlyPopper }}
            options={[{ id: '', service_name: 'All Services' }, ...services]}
            getOptionLabel={(option) => option.service_name}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            value={services.find((service) => service.id === serviceId) ?? { id: '', service_name: 'All Services' }}
            onChange={(_event, option) => setServiceId(option?.id ?? '')}
            disabled={metadataLoading}
            disableClearable
            slotProps={{ listbox: { sx: { maxHeight: 180, overflowY: 'auto' } } }}
            renderInput={(params) => <TextField {...params} label="Service" />}
          />

          <Autocomplete
            size="small"
            disablePortal={false}
            slots={{ popper: BottomOnlyPopper }}
            options={[{ value: '', label: 'All Stages' }, ...stageOptions]}
            getOptionLabel={(option) => option.label}
            isOptionEqualToValue={(option, value) => option.value === value.value}
            value={stageOptions.find((option) => option.value === stage) ?? { value: '', label: 'All Stages' }}
            onChange={(_event, option) => setStage(option?.value ?? '')}
            disableClearable
            slotProps={{ listbox: { sx: { maxHeight: 180, overflowY: 'auto' } } }}
            renderInput={(params) => <TextField {...params} label="Stage" />}
          />

          <FormControl size="small">
            <InputLabel>Priority</InputLabel>
            <Select
              MenuProps={dropdownMenuProps}
              value={priority}
              label="Priority"
              onChange={(event) =>
                setPriority(event.target.value as DailyPriorityFilter)
              }
            >
              <MenuItem value="">All Priorities</MenuItem>
              <MenuItem value="express">Express</MenuItem>
              <MenuItem value="normal">Normal</MenuItem>
            </Select>
          </FormControl>

          <FormControl size="small">
            <InputLabel>Payment</InputLabel>
            <Select
              MenuProps={dropdownMenuProps}
              value={paymentStatus}
              label="Payment"
              onChange={(event) =>
                setPaymentStatus(event.target.value as DailyPaymentFilter)
              }
            >
              <MenuItem value="">All Payments</MenuItem>
              <MenuItem value="paid">Paid</MenuItem>
              <MenuItem value="partially_paid">Partially Paid</MenuItem>
              <MenuItem value="unpaid">Unpaid</MenuItem>
              <MenuItem value="allocation_unknown">
                Allocation Unknown
              </MenuItem>
            </Select>
          </FormControl>

          <FormControl size="small">
            <InputLabel>Delivery</InputLabel>
            <Select
              MenuProps={dropdownMenuProps}
              value={deliveryType}
              label="Delivery"
              onChange={(event) =>
                setDeliveryType(event.target.value as DailyDeliveryFilter)
              }
            >
              <MenuItem value="">All Delivery</MenuItem>
              <MenuItem value="customer_pickup">Customer Pickup</MenuItem>
              <MenuItem value="home_delivery">Home Delivery</MenuItem>
            </Select>
          </FormControl>

          <TextField
            size="small"
            label="Order / Customer"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />

          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              size="small"
              onClick={() => {
                onApplyToList?.(currentListFilters());
                void fetchRows();
              }}
              disabled={loading || dateInvalid}
            >
              {loading ? <CircularProgress size={18} /> : 'Apply Filters'}
            </Button>

            <Button
              variant="outlined"
              size="small"
              startIcon={<RestartAltRoundedIcon />}
              onClick={() => {
                resetFilters();
                onResetList?.();
              }}
            >
              Reset
            </Button>
          </Stack>
        </Box>

        {dateInvalid ? (
          <Alert severity="warning">
            From Date cannot be after To Date.
          </Alert>
        ) : null}

        {error ? <Alert severity="error">{error}</Alert> : null}

        {search.trim() ? (
          <Alert severity="info">
            Daily Orders search supports order number, batch number, and customer
            name from the current export RPC. Mobile search needs a backend
            export RPC extension.
          </Alert>
        ) : null}

        {importError ? (
          <Alert severity="error">{importError}</Alert>
        ) : null}

        {importRows.length > 0 ? (
          <Alert severity="info">
            Import preview only. {importRows.length} row(s) parsed; no database
            records were changed.
          </Alert>
        ) : null}

        {loaded ? (
          <Stack
            direction="row"
            spacing={1}
            sx={{ flexWrap: 'wrap', rowGap: 1 }}
          >
            <Chip
              size="small"
              color="info"
              variant="outlined"
              label={
                lastAppliedLabel
                  ? `Placed orders: ${lastAppliedLabel}`
                  : 'Placed orders'
              }
            />
            <Chip size="small" label={`${summary.orders} service orders`} />
            <Chip size="small" label={`${summary.batches} batches`} />
            <Chip
              size="small"
              label={`Total ${formatCurrency(summary.total)}`}
            />
            <Chip
              size="small"
              label={`Service paid ${formatCurrency(summary.paid)}`}
            />
          </Stack>
        ) : null}

        {loaded ? (
          <Alert severity="info">
            The Shopkeeper-style order list below is filtered from active OM In
            Process data. Export Excel uses the broader authorized order-export
            data for the same selected filters.
          </Alert>
        ) : null}
      </Stack>
    </Paper>
  );
}
