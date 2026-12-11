import {
  Box,
  Button,
  InputAdornment,
  TextField,
} from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import type { InProcessFilters } from './inProcessTypes';

type Props = {
  filters: InProcessFilters;
  onFiltersChange: (next: Partial<InProcessFilters>) => void;
  onAdvancedSearch: () => void;
  onRefresh: () => void;
  loading: boolean;
};

export default function InProcessToolbar({
  filters,
  onFiltersChange,
  onAdvancedSearch,
  onRefresh,
  loading,
}: Props) {
  return (
    <Box
      sx={{
        p: 1.25,
        width: '100%',
        maxWidth: 'none',
        minWidth: 0,
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'minmax(280px, 1fr) auto auto',
          },
          gap: 1,
          alignItems: 'center',
        }}
      >
        <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
          <TextField
            fullWidth
            size="small"
            placeholder="Search by Order ID, Customer, or Mobile"
            value={filters.search}
            onChange={(event) => onFiltersChange({ search: event.target.value, page: 1 })}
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
        </Box>

        <Button
          fullWidth
          variant="outlined"
          startIcon={<TuneRoundedIcon />}
          onClick={onAdvancedSearch}
          sx={{ height: 40, whiteSpace: 'nowrap' }}
        >
          Advanced Filters
        </Button>

        <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' } }}>
          <Button
            fullWidth
            variant="outlined"
            startIcon={<RefreshRoundedIcon />}
            onClick={onRefresh}
            disabled={loading}
            sx={{ height: 40, whiteSpace: 'nowrap' }}
          >
            Refresh
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
