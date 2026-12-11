import { useEffect, useState } from 'react';
import { Box, IconButton, Stack, TextField, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';

type Props = {
  label: string;
  value: number;
  min?: number;
  error?: string;
  onChange: (nextValue: number) => void;
};

export function DeliveryQuantityControl({ label, value, min = 1, error, onChange }: Props) {
  const [draftValue, setDraftValue] = useState(String(value));

  useEffect(() => {
    setDraftValue(String(value));
  }, [value]);

  const normalize = (rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, '');
    if (!digitsOnly) return '';
    return String(Math.max(min, Math.floor(Number(digitsOnly))));
  };

  const commit = (rawValue: string) => {
    const normalized = normalize(rawValue);
    if (!normalized) {
      setDraftValue('');
      return;
    }

    const nextValue = Math.max(min, Number(normalized));
    setDraftValue(String(nextValue));
    onChange(nextValue);
  };

  const decrement = () => onChange(Math.max(min, value - 1));
  const increment = () => onChange(value + 1);

  return (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      <Typography sx={{ fontSize: 15, fontWeight: 600, color: '#0B1C30', mb: 0.75 }}>{label} *</Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'stretch' }}>
        <IconButton
          aria-label={`Decrease ${label.toLowerCase()}`}
          onClick={decrement}
          disabled={value <= min}
          sx={{
            width: 56,
            height: 56,
            flexShrink: 0,
            borderRadius: 2,
            border: '1px solid',
            borderColor: '#C3C6D7',
            color: '#0051D5',
            bgcolor: '#FFFFFF',
            opacity: value <= min ? 0.45 : 1,
          }}
        >
          <RemoveRoundedIcon />
        </IconButton>

        <TextField
          value={draftValue}
          onChange={(event) => {
            const nextValue = event.target.value.replace(/\D/g, '');
            setDraftValue(nextValue);
            if (!nextValue) return;
            onChange(Math.max(min, Math.floor(Number(nextValue))));
          }}
          onBlur={(event) => commit(event.target.value)}
          aria-label={label}
          type="text"
          fullWidth
          sx={{
            flex: 1,
            minWidth: 0,
            '& .MuiInputBase-root': {
              minHeight: 56,
              height: 56,
              borderRadius: 2,
              bgcolor: '#FFFFFF',
              borderColor: '#C3C6D7',
            },
            '& .MuiInputBase-input': {
              textAlign: 'center',
              fontSize: 21,
              fontWeight: 600,
              color: '#0B1C30',
              py: 0,
              MozAppearance: 'textfield',
            },
            '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button': {
              WebkitAppearance: 'none',
              margin: 0,
            },
          }}
        />

        <IconButton
          aria-label={`Increase ${label.toLowerCase()}`}
          onClick={increment}
          sx={{
            width: 56,
            height: 56,
            flexShrink: 0,
            borderRadius: 2,
            border: '1px solid',
            borderColor: '#C3C6D7',
            color: '#0051D5',
            bgcolor: '#FFFFFF',
          }}
        >
          <AddRoundedIcon />
        </IconButton>
      </Stack>
      <Box sx={{ minHeight: 20, mt: 0.5 }}>
        {error ? (
          <Typography sx={{ fontSize: 12, color: 'error.main', fontWeight: 600 }}>{error}</Typography>
        ) : (
          <Typography sx={{ fontSize: 12, color: 'transparent' }}>.</Typography>
        )}
      </Box>
    </Box>
  );
}
