import { Box, Button, Divider, Paper, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';

import type { FabCustomer, FabSearchMode } from './fabUiTypes';

export function FabCustomerToolbar({
  searchMode,
  searchValue,
  onSearchModeChange,
  onSearchValueChange,
  onSearch,
  onAddNew,
  onEditCustomer,
  onClear,
  onOpenCustomerSearch,
  customer,
  hideSearchModes = false,
  searchPlaceholder,
  onSearchKeyDown,
}: {
  branchName?: string;
  orderId?: string;
  orderDateLabel?: string;
  customer?: FabCustomer | null;
  searchMode: FabSearchMode;
  searchValue: string;
  onSearchModeChange: (mode: FabSearchMode) => void;
  onSearchValueChange: (value: string) => void;
  onSearch: () => void;
  onAddNew: () => void;
  onEditCustomer?: () => void;
  onClear: () => void;
  onOpenCustomerSearch?: () => void;
  hideSearchModes?: boolean;
  searchPlaceholder?: string;
  onSearchKeyDown?: (key: string) => void;
}) {
  return (
    <Paper
      variant="outlined"
      sx={{
        p: 0.5,
        borderRadius: 0.75,
        width: '100%',
        minWidth: 0,
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'auto minmax(0, 1fr) auto',
          },
          gridTemplateAreas: {
            xs: `${hideSearchModes ? '' : "'modes' "}'search' 'actions'`,
            md: hideSearchModes
              ? `'search actions'`
              : `'modes search actions'`,
          },
          gap: 0.5,
          alignItems: 'center',
          minWidth: 0,
        }}
      >
        {!hideSearchModes && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={searchMode}
            onChange={(_, next) => {
              if (next) {
                onSearchModeChange(next);
              }
            }}
            sx={{
              whiteSpace: 'nowrap',
              height: 38,
              width: 'max-content',
              maxWidth: 'none',
              minWidth: 0,
              gridArea: 'modes',
              '& .MuiToggleButton-root': {
                borderRadius: 0.5,
                px: 1.25,
                py: 0.5,
                minWidth: 0,
                fontWeight: 800,
              },
            }}
          >
            <ToggleButton value="mobile">Mobile</ToggleButton>
            <ToggleButton value="name">Name</ToggleButton>
            <ToggleButton value="customerId">Customer ID</ToggleButton>
          </ToggleButtonGroup>
        )}

        <TextField
          size="small"
          label={
            searchPlaceholder ??
            (searchMode === 'mobile'
              ? 'Mobile Number'
              : searchMode === 'name'
                ? 'Customer Name'
                : 'Customer ID / Order ID')
          }
          placeholder={searchPlaceholder}
          value={searchValue}
          onChange={(event) => {
            onSearchValueChange(event.target.value);
          }}
          onKeyDown={(event) => {
            const input = event.target as HTMLInputElement;

            /*
             * Explicitly allow the final character to be removed.
             *
             * Examples:
             * ABC -> AB -> A -> ""
             * 123 -> 12 -> 1 -> ""
             */
            if (
              (event.key === 'Backspace' || event.key === 'Delete') &&
              input.value.length === 1
            ) {
              const selectionStart = input.selectionStart ?? 0;
              const selectionEnd = input.selectionEnd ?? 0;

              const wholeValueSelected =
                selectionStart === 0 && selectionEnd === input.value.length;

              const backspaceRemovesLastCharacter =
                event.key === 'Backspace' &&
                selectionStart === input.value.length &&
                selectionEnd === input.value.length;

              const deleteRemovesLastCharacter =
                event.key === 'Delete' &&
                selectionStart === 0 &&
                selectionEnd === 0;

              if (
                wholeValueSelected ||
                backspaceRemovesLastCharacter ||
                deleteRemovesLastCharacter
              ) {
                event.preventDefault();
                onSearchValueChange('');
                return;
              }
            }

            if (event.key === 'Enter') {
              onSearchKeyDown?.(event.key);
            }
          }}
          autoComplete="off"
          slotProps={{
            htmlInput: {
              inputMode:
                !hideSearchModes && searchMode === 'mobile'
                  ? 'numeric'
                  : 'text',
              autoComplete: 'off',
            },
          }}
          fullWidth
          sx={{
            '& .MuiInputBase-root': {
              height: 38,
            },
            '& .MuiInputBase-input': {
              color: 'text.primary',
              minWidth: 0,
            },
            minWidth: 0,
            width: '100%',
            gridArea: 'search',
          }}
        />

        <Box
          sx={{
            display: 'flex',
            gap: 0.5,
            gridArea: 'actions',
            minWidth: 0,
            alignItems: 'center',
          }}
        >
          <Button
            variant="contained"
            onClick={onSearch}
            sx={{
              height: 38,
              px: 1.25,
              minWidth: 68,
            }}
          >
            Search
          </Button>

          <Button
            variant="outlined"
            onClick={onAddNew}
            sx={{
              height: 38,
              px: 1.25,
              whiteSpace: 'nowrap',
              minWidth: 82,
            }}
          >
            Add New
          </Button>

          {customer && onEditCustomer && (
            <Button
              variant="outlined"
              onClick={onEditCustomer}
              sx={{
                height: 38,
                px: 1.25,
                whiteSpace: 'nowrap',
                minWidth: 72,
              }}
            >
              Edit
            </Button>
          )}

          <Button
            variant="outlined"
            onClick={onClear}
            sx={{
              height: 38,
              px: 1.25,
              minWidth: 60,
            }}
          >
            Clear
          </Button>

          {onOpenCustomerSearch && (
            <>
              <Divider
                orientation="vertical"
                flexItem
                sx={{
                  mx: { xs: 1, md: 1.5, xl: 2 },
                  my: 0.35,
                }}
              />

              <Button
                variant="outlined"
                startIcon={<SearchRoundedIcon />}
                onClick={onOpenCustomerSearch}
                sx={{
                  height: 38,
                  px: 1.25,
                  whiteSpace: 'nowrap',
                  minWidth: { xs: 0, md: 120, xl: 150 },
                }}
              >
                Advanced Search
              </Button>
            </>
          )}
        </Box>
      </Box>
    </Paper>
  );
}
