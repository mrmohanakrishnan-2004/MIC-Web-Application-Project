import { useState } from 'react';
import type { ReactNode } from 'react';
import { IconButton, InputAdornment, TextField } from '@mui/material';
import { Visibility, VisibilityOff } from '@mui/icons-material';

type PasswordFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: boolean;
  helperText?: ReactNode;
  autoComplete?: string;
  required?: boolean;
  fullWidth?: boolean;
  margin?: 'none' | 'dense' | 'normal';
};

export function PasswordField({
  label,
  value,
  onChange,
  error,
  helperText,
  autoComplete,
  required,
  fullWidth = true,
  margin = 'normal',
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <TextField
      fullWidth={fullWidth}
      required={required}
      label={label}
      type={visible ? 'text' : 'password'}
      margin={margin}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      error={error}
      helperText={helperText}
      autoComplete={autoComplete}
      slotProps={{
        input: {
          endAdornment: (
            <InputAdornment position="end">
              <IconButton
                type="button"
                aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible((current) => !current)}
                edge="end"
              >
                {visible ? <VisibilityOff /> : <Visibility />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
