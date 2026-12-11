import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  FormControl,
  FormControlLabel,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AlignedSelect from '../../../components/AlignedSelect';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import { useState, type ReactNode } from 'react';

import type { OperationsBranchOption } from '../operationsDashboardTypes';
import type { ServiceOption } from '../../../types/order';

export type OperationsDashboardFilterState = {
  dateScope: 'today' | 'all';
  branchId: string;
  service: string;
  stage: string;
  priority: string;
  search: string;
};

type Props = OperationsDashboardFilterState & {
  branches: OperationsBranchOption[];
  services: ServiceOption[];
  loadingBranches?: boolean;
  loadingServices?: boolean;
  servicesError?: string | null;
  stageOptions: string[];
  priorityOptions: string[];
  onChange: (patch: Partial<OperationsDashboardFilterState>) => void;
  onReset: () => void;
};

const controlSx = {
  '& .MuiInputBase-root': {
    minHeight: 42,
  },
};

const filterControlSx = {
  ...controlSx,
  flex: { xs: '1 1 100%', sm: '1 1 calc(50% - 10px)', md: '1 1 168px' },
  minWidth: { md: 160 },
};

const searchControlSx = {
  ...controlSx,
  flex: { xs: '1 1 100%', md: '2 1 280px' },
  minWidth: { md: 240 },
};

const actionButtonSx = {
  minHeight: 42,
  justifyContent: 'center',
  whiteSpace: 'nowrap',
  flex: { xs: '1 1 100%', sm: '1 1 calc(50% - 10px)', md: '0 0 auto' },
  minWidth: { md: 148 },
};

export default function OperationsFilterToolbar({
  dateScope,
  branchId,
  service,
  stage,
  priority,
  search,
  branches,
  services,
  loadingBranches = false,
  loadingServices = false,
  servicesError = null,
  stageOptions,
  priorityOptions,
  onChange,
  onReset,
}: Props) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [draftDateScope, setDraftDateScope] = useState<OperationsDashboardFilterState['dateScope']>(dateScope);
  const selectedServiceName =
    service
      ? services.find((item) => item.id === service)?.service_name ?? service
      : 'All Services';
  const advancedFiltersActive = dateScope === 'today';

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 1.5,
        borderRadius: 3,
        borderColor: 'divider',
        boxShadow: '0 8px 18px rgba(15, 23, 42, 0.04)',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 1.25,
          alignItems: 'stretch',
          minWidth: 0,
        }}
      >
        <FormControl size="small" sx={filterControlSx}>
          <InputLabel id="operations-branch-filter-label">All Locations</InputLabel>
          <AlignedSelect
            labelId="operations-branch-filter-label"
            label="All Locations"
            value={branchId}
            autoWidth={false}
            disabled={loadingBranches}
            onChange={(event) => onChange({ branchId: String(event.target.value) })}
          >
            <MenuItem value="">All Locations</MenuItem>
            {branches.map((branch) => (
              <MenuItem key={branch.id} value={branch.id}>
                {branch.branch_name}
              </MenuItem>
            ))}
            </AlignedSelect>
        </FormControl>

        <FormControl size="small" sx={filterControlSx}>
          <InputLabel id="operations-service-filter-label">All Services</InputLabel>
          <AlignedSelect
            labelId="operations-service-filter-label"
            label="All Services"
            value={service}
            autoWidth={false}
            disabled={loadingServices}
            onChange={(event) => onChange({ service: String(event.target.value) })}
          >
            <MenuItem value="">All Services</MenuItem>
            {services.length === 0 ? (
              <MenuItem value="services-empty" disabled>
                {servicesError ? 'Services unavailable' : 'No active services'}
              </MenuItem>
            ) : null}
            {services.map((item) => (
              <MenuItem key={item.id} value={item.id}>
                {item.service_name}
              </MenuItem>
            ))}
            </AlignedSelect>
        </FormControl>

        <FormControl size="small" sx={filterControlSx}>
          <InputLabel id="operations-stage-filter-label">All Stages</InputLabel>
          <AlignedSelect
            labelId="operations-stage-filter-label"
            label="All Stages"
            value={stage}
            autoWidth={false}
            onChange={(event) => onChange({ stage: String(event.target.value) })}
          >
            <MenuItem value="">All Stages</MenuItem>
            {stageOptions.map((option) => (
              <MenuItem key={option} value={option}>
                {option}
              </MenuItem>
            ))}
            </AlignedSelect>
        </FormControl>

        <FormControl size="small" sx={filterControlSx}>
          <InputLabel id="operations-priority-filter-label">All Priority</InputLabel>
          <AlignedSelect
            labelId="operations-priority-filter-label"
            label="All Priority"
            value={priority}
            autoWidth={false}
            onChange={(event) => onChange({ priority: String(event.target.value) })}
          >
            <MenuItem value="">All Priority</MenuItem>
            {priorityOptions.map((option) => (
              <MenuItem key={option} value={option}>
                {option}
              </MenuItem>
            ))}
            </AlignedSelect>
        </FormControl>

        <TextField
          size="small"
          label="Search"
          placeholder="Order ID or Customer"
          value={search}
          onChange={(event) => onChange({ search: event.target.value })}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
          sx={searchControlSx}
          fullWidth
        />

        <Button
          variant={advancedFiltersActive ? 'contained' : 'outlined'}
          startIcon={<TuneRoundedIcon />}
          onClick={() => {
            setDraftDateScope(dateScope);
            setAdvancedOpen(true);
          }}
          sx={actionButtonSx}
        >
          Advanced Filters
        </Button>

        <Button
          variant="outlined"
          startIcon={<RestartAltRoundedIcon />}
          onClick={onReset}
          sx={actionButtonSx}
        >
          Reset Filters
        </Button>
      </Box>

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        sx={{ mt: 1.25, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}
      >
        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
          Showing: {dateScope === 'today' ? 'Today' : 'All Active Dates'} •{' '}
          {branchId ? branches.find((branch) => branch.id === branchId)?.branch_name ?? 'Selected location' : 'All Locations'} •{' '}
          {selectedServiceName}
        </Typography>

        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
          {advancedFiltersActive ? <Chip size="small" label="Date: Today" color="primary" variant="outlined" /> : null}
          {stage ? <Chip size="small" label={`Stage: ${stage}`} variant="outlined" /> : null}
          {priority ? <Chip size="small" label={`Priority: ${priority}`} variant="outlined" /> : null}
          {search ? <Chip size="small" label={`Search: ${search}`} color="primary" variant="outlined" /> : null}
        </Stack>
      </Stack>
      <Dialog open={advancedOpen} onClose={() => setAdvancedOpen(false)} maxWidth="lg" fullWidth>
        <DialogContent sx={{ p: 1.5 }}>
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
                  Narrow the Operations Manager view without changing active queue membership rules.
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
              <Section title="Date">
                <Stack spacing={1}>
                  <RadioGroup
                    value={draftDateScope}
                    onChange={(event) => setDraftDateScope(event.target.value as OperationsDashboardFilterState['dateScope'])}
                  >
                    <FormControlLabel value="all" control={<Radio size="small" />} label="All Active Dates" />
                    <FormControlLabel value="today" control={<Radio size="small" />} label="Today" />
                    <FormControlLabel disabled control={<Radio size="small" />} label={<ComingSoonLabel label="Yesterday" />} />
                    <FormControlLabel disabled control={<Radio size="small" />} label={<ComingSoonLabel label="Custom Date" />} />
                    <FormControlLabel disabled control={<Radio size="small" />} label={<ComingSoonLabel label="Date Range" />} />
                  </RadioGroup>
                  <Typography variant="caption" color="text.secondary">
                    All Active Dates is the default and keeps unfinished work visible across dates. Today is an explicit view filter.
                  </Typography>
                </Stack>
              </Section>
            </Box>

            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
              Current location, service, exact stage, priority, and search remain in the main toolbar and continue using existing server-side filtering.
            </Typography>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'flex-end', mt: 1.5 }}>
              <Button
                variant="contained"
                startIcon={<TuneRoundedIcon />}
                onClick={() => {
                  onChange({ dateScope: draftDateScope });
                  setAdvancedOpen(false);
                }}
              >
                Apply Filters
              </Button>
              <Button
                variant="outlined"
                startIcon={<ClearRoundedIcon />}
                onClick={() => {
                  onChange({ dateScope: 'all' });
                  setDraftDateScope('all');
                  setAdvancedOpen(false);
                }}
              >
                Clear Filters
              </Button>
              <Button variant="text" onClick={() => setAdvancedOpen(false)}>
                Cancel
              </Button>
            </Stack>
          </Box>
        </DialogContent>
      </Dialog>
    </Paper>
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

function ComingSoonLabel({ label }: { label: string }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
      <span>{label}</span>
      <Chip size="small" label="Coming soon" variant="outlined" />
    </Stack>
  );
}
