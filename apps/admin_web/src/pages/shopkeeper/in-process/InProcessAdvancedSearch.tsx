import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Box,
  Button,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AlignedSelect from '../../../components/AlignedSelect';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import type { ServiceOption } from '../../../types/order';
import type { BranchFilterOption, InProcessFilters } from './inProcessTypes';

type Props = {
  filters: InProcessFilters;
  services: ServiceOption[];
  branches: BranchFilterOption[];
  showBranchFilter: boolean;
  onSearch: (next: InProcessFilters, sortDirectionExplicit: boolean) => void;
  onClear: () => void;
  onClose: () => void;
  loading: boolean;
  mode?: 'shopkeeper' | 'operations';
};

const stageOptions = [
  { value: 'draft', label: 'Draft' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'received', label: 'Received' },
  { value: 'sorting', label: 'Sorting' },
  { value: 'tagging', label: 'Tagging' },
  { value: 'waiting_for_washing', label: 'Waiting For Washing' },
  { value: 'washing', label: 'Washing' },
  { value: 'drying', label: 'Drying' },
  { value: 'waiting_for_ironing', label: 'Waiting For Ironing' },
  { value: 'ironing', label: 'Ironing' },
  { value: 'quality_check', label: 'Quality Check' },
  { value: 'packing', label: 'Packing' },
  { value: 'ready', label: 'Ready' },
  { value: 'out_for_delivery', label: 'Out For Delivery' },
  { value: 'dry_cleaning', label: 'Dry Cleaning' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

type DateMode = 'all' | 'today' | 'yesterday' | 'custom' | 'range';

const toLocalDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getTodayValue = () => toLocalDateInputValue(new Date());

const getYesterdayValue = () => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return toLocalDateInputValue(yesterday);
};

const resolveDateMode = (filters: InProcessFilters): DateMode => {
  if (!filters.dateFrom && !filters.dateTo) return 'all';
  const today = getTodayValue();
  const yesterday = getYesterdayValue();
  if (filters.dateFrom === today && filters.dateTo === today) return 'today';
  if (filters.dateFrom === yesterday && filters.dateTo === yesterday) return 'yesterday';
  if (filters.dateFrom && filters.dateTo && filters.dateFrom === filters.dateTo) return 'custom';
  return 'range';
};

export default function InProcessAdvancedSearch({
  filters,
  services,
  branches,
  showBranchFilter,
  onSearch,
  onClear,
  onClose,
  loading,
  mode = 'shopkeeper',
}: Props) {
  const [draft, setDraft] = useState<InProcessFilters>(filters);
  const [dateMode, setDateMode] = useState<DateMode>(() => resolveDateMode(filters));
  const [sortDirectionExplicit, setSortDirectionExplicit] = useState(false);
  const dateRangeInvalid = dateMode === 'range' && Boolean(draft.dateFrom && draft.dateTo && draft.dateFrom > draft.dateTo);
  const isOperationsMode = mode === 'operations';

  useEffect(() => {
    setDraft(filters);
    setDateMode(resolveDateMode(filters));
  }, [filters]);

  const updateDraft = (next: Partial<InProcessFilters>) => {
    setDraft((previous) => ({ ...previous, ...next }));
  };

  const updateDateMode = (nextMode: DateMode) => {
    setDateMode(nextMode);
    const clearOperationsNarrowingFilters = isOperationsMode
      ? {
          search: '',
          stage: '',
          serviceId: '',
          branchId: '',
          paymentStatus: '',
          deliveryType: '',
        }
      : {};
    if (nextMode === 'all') {
      updateDraft({ ...clearOperationsNarrowingFilters, dateFrom: '', dateTo: '' });
      return;
    }
    if (nextMode === 'today') {
      const today = getTodayValue();
      updateDraft({ ...clearOperationsNarrowingFilters, dateFrom: today, dateTo: today });
      return;
    }
    if (nextMode === 'yesterday') {
      const yesterday = getYesterdayValue();
      updateDraft({ ...clearOperationsNarrowingFilters, dateFrom: yesterday, dateTo: yesterday });
      return;
    }
    if (nextMode === 'custom') {
      const date = draft.dateFrom || draft.dateTo || getTodayValue();
      updateDraft({ ...clearOperationsNarrowingFilters, dateFrom: date, dateTo: date });
      return;
    }
    const start = draft.dateFrom || getTodayValue();
    const end = draft.dateTo || start;
    updateDraft({ ...clearOperationsNarrowingFilters, dateFrom: start, dateTo: end });
  };

  const submit = () => {
    if (dateRangeInvalid) return;
    onSearch(
      {
        ...draft,
        paymentStatus: isOperationsMode ? '' : draft.paymentStatus,
        deliveryType: isOperationsMode ? '' : draft.deliveryType,
        sortBy: isOperationsMode ? 'placed' : draft.sortBy,
        sortDirection: isOperationsMode ? 'desc' : draft.sortDirection,
        search: draft.search.trim(),
        page: 1,
      },
      isOperationsMode ? false : sortDirectionExplicit,
    );
  };

  return (
    <Box
      sx={{
        p: 2,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.06)',
        width: '100%',
        maxWidth: 'none',
        minWidth: 0,
        boxSizing: 'border-box',
      }}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} sx={{ justifyContent: 'space-between', gap: 1, mb: 1.5 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 900, lineHeight: 1.15 }}>
            Advanced Filters
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {isOperationsMode
              ? 'Filter active service orders using supported server-side fields.'
              : 'Filter active customer batches using supported server-side fields.'}
          </Typography>
        </Box>
      </Stack>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'repeat(2, minmax(0, 1fr))',
            xl: 'repeat(3, minmax(0, 1fr))',
          },
          gap: 1.5,
        }}
      >
        <Section title="Customer and Order">
          <TextField
            fullWidth
            size="small"
            label="Order ID / Customer Name / Mobile Number"
            placeholder="Example: T-NAGAR-DC0009, murali, 9551242812"
            value={draft.search}
            onChange={(event) => updateDraft({ search: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit();
            }}
          />
        </Section>

        <Section title="Order Status">
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Current Stage</InputLabel>
              <AlignedSelect label="Current Stage" value={draft.stage} onChange={(event) => updateDraft({ stage: event.target.value })}>
                <MenuItem value="">All</MenuItem>
                {stageOptions.map((stage) => (
                  <MenuItem key={stage.value} value={stage.value}>
                    {stage.label}
                  </MenuItem>
                ))}
              </AlignedSelect>
            </FormControl>
            <FormControl fullWidth size="small">
              <InputLabel>Service</InputLabel>
              <AlignedSelect label="Service" value={draft.serviceId} onChange={(event) => updateDraft({ serviceId: event.target.value })}>
                <MenuItem value="">All</MenuItem>
                {services.map((service) => (
                  <MenuItem key={service.id} value={service.id}>
                    {service.service_name}
                  </MenuItem>
                ))}
              </AlignedSelect>
            </FormControl>
            {!isOperationsMode && (
              <>
                <FormControl fullWidth size="small">
                  <InputLabel>Payment Status</InputLabel>
                  <AlignedSelect label="Payment Status" value={draft.paymentStatus} onChange={(event) => updateDraft({ paymentStatus: event.target.value })}>
                    <MenuItem value="">All</MenuItem>
                    <MenuItem value="unpaid">Unpaid</MenuItem>
                    <MenuItem value="partially_paid">Partially Paid</MenuItem>
                    <MenuItem value="paid">Paid</MenuItem>
                  </AlignedSelect>
                </FormControl>
                <FormControl fullWidth size="small">
                  <InputLabel>Delivery Type</InputLabel>
                  <AlignedSelect label="Delivery Type" value={draft.deliveryType} onChange={(event) => updateDraft({ deliveryType: event.target.value })}>
                    <MenuItem value="">All</MenuItem>
                    <MenuItem value="customer_pickup">Customer Pickup</MenuItem>
                    <MenuItem value="home_delivery">Home Delivery</MenuItem>
                  </AlignedSelect>
                </FormControl>
              </>
            )}
          </Box>
        </Section>

        <Section title={isOperationsMode ? 'Expected Delivery Date' : 'Date'}>
            <Stack spacing={1}>
              <RadioGroup
                value={dateMode}
                onChange={(event) => updateDateMode(event.target.value as DateMode)}
              >
                <FormControlLabel value="all" control={<Radio size="small" />} label="All Active Dates" />
                <FormControlLabel value="today" control={<Radio size="small" />} label="Today" />
                <FormControlLabel value="yesterday" control={<Radio size="small" />} label="Yesterday" />
                <FormControlLabel value="custom" control={<Radio size="small" />} label="Custom Date" />
                <FormControlLabel value="range" control={<Radio size="small" />} label="Date Range" />
              </RadioGroup>
              {dateMode === 'custom' && (
                <TextField
                  fullWidth
                  size="small"
                  type="date"
                  label={isOperationsMode ? 'Expected Delivery Date' : 'Placed Date'}
                  slotProps={{ inputLabel: { shrink: true } }}
                  value={draft.dateFrom}
                  onChange={(event) => updateDraft({ dateFrom: event.target.value, dateTo: event.target.value })}
                />
              )}
              {dateMode === 'range' && (
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
                  <TextField
                    fullWidth
                    size="small"
                    type="date"
                    label={isOperationsMode ? 'Expected Delivery From' : 'Placed Date From'}
                    slotProps={{ inputLabel: { shrink: true } }}
                    value={draft.dateFrom}
                    onChange={(event) => updateDraft({ dateFrom: event.target.value })}
                  />
                  <TextField
                    fullWidth
                    size="small"
                    type="date"
                    label={isOperationsMode ? 'Expected Delivery To' : 'Placed Date To'}
                    slotProps={{ inputLabel: { shrink: true } }}
                    value={draft.dateTo}
                    onChange={(event) => updateDraft({ dateTo: event.target.value })}
                  />
                </Box>
              )}
              {dateRangeInvalid && (
                <Typography variant="caption" color="error">
                  Start date must be on or before end date.
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary">
                {isOperationsMode
                  ? 'All Active Dates applies no expected-delivery restriction. Older unfinished orders remain visible by default.'
                  : 'All Active Dates applies no date restriction. Older unfinished orders remain visible by default.'}
              </Typography>
            </Stack>
          </Section>

        <Section title="Results Controls">
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1 }}>
            {!isOperationsMode && (
              <>
                <FormControl fullWidth size="small">
                  <InputLabel>Sort By</InputLabel>
                  <AlignedSelect label="Sort By" value={draft.sortBy} onChange={(event) => updateDraft({ sortBy: event.target.value as InProcessFilters['sortBy'] })}>
                    <MenuItem value="placed">Placed Date</MenuItem>
                    <MenuItem value="delivery">Delivery Date</MenuItem>
                    <MenuItem value="customer">Customer</MenuItem>
                    <MenuItem value="total">Total</MenuItem>
                    <MenuItem value="stage">Stage</MenuItem>
                  </AlignedSelect>
                </FormControl>
                <FormControl fullWidth size="small">
                  <InputLabel>Sort Direction</InputLabel>
                  <AlignedSelect
                    label="Sort Direction"
                    value={draft.sortDirection}
                    onChange={(event) => {
                      setSortDirectionExplicit(true);
                      updateDraft({ sortDirection: event.target.value as InProcessFilters['sortDirection'] });
                    }}
                  >
                    <MenuItem value="desc">Descending</MenuItem>
                    <MenuItem value="asc">Ascending</MenuItem>
                  </AlignedSelect>
                </FormControl>
              </>
            )}
            <FormControl fullWidth size="small">
              <InputLabel>Page Size</InputLabel>
              <AlignedSelect label="Page Size" value={String(draft.pageSize)} onChange={(event) => updateDraft({ pageSize: Number(event.target.value), page: 1 })}>
                {[15, 30, 50, 100].map((size) => (
                  <MenuItem key={size} value={String(size)}>
                    {size}
                  </MenuItem>
                ))}
              </AlignedSelect>
            </FormControl>
            {showBranchFilter && (
              <FormControl fullWidth size="small">
                <InputLabel>Branch</InputLabel>
                <AlignedSelect label="Branch" value={draft.branchId} onChange={(event) => updateDraft({ branchId: event.target.value })}>
                  <MenuItem value="">All</MenuItem>
                  {branches.map((branch) => (
                    <MenuItem key={branch.id} value={branch.id}>
                      {branch.branchName}
                    </MenuItem>
                  ))}
                </AlignedSelect>
              </FormControl>
            )}
          </Box>
        </Section>
      </Box>

      {!isOperationsMode && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
          Not included yet: Customer Code, Address, Notes, Source Type, Priority, and Expected Delivery date range. The current In Process RPC does not support those fields as separate filters.
        </Typography>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'flex-end', mt: 1.5 }}>
        <Button variant="contained" startIcon={<SearchRoundedIcon />} onClick={submit} disabled={loading || dateRangeInvalid}>
          Apply Filters
        </Button>
        <Button variant="outlined" startIcon={<ClearRoundedIcon />} onClick={onClear} disabled={loading}>
          Clear Filters
        </Button>
        <Button variant="text" startIcon={<ArrowBackRoundedIcon />} onClick={onClose}>
          Back to In Process
        </Button>
      </Stack>
    </Box>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5, p: 1.25, minWidth: 0 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 900, mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}
