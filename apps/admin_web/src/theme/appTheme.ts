import { createTheme } from '@mui/material/styles';

export const appTheme = createTheme({
  palette: {
    mode: 'light',

    primary: {
      main: '#176B87',
      dark: '#0F4C5C',
      light: '#64CCC5',
      contrastText: '#FFFFFF',
    },

    secondary: {
      main: '#FFB000',
      dark: '#CC8D00',
      light: '#FFD166',
      contrastText: '#1F2937',
    },

    background: {
      default: '#F5F7FA',
      paper: '#FFFFFF',
    },

    text: {
      primary: '#1F2937',
      secondary: '#6B7280',
    },

    divider: '#E5E7EB',

    success: {
      main: '#2E7D32',
    },

    warning: {
      main: '#ED6C02',
    },

    error: {
      main: '#D32F2F',
    },

    info: {
      main: '#0288D1',
    },
  },

  typography: {
    fontFamily: [
      'Inter',
      'Roboto',
      'Arial',
      'sans-serif',
    ].join(','),

    h1: {
      fontSize: '2rem',
      fontWeight: 700,
    },

    h2: {
      fontSize: '1.75rem',
      fontWeight: 700,
    },

    h3: {
      fontSize: '1.5rem',
      fontWeight: 700,
    },

    h4: {
      fontSize: '1.25rem',
      fontWeight: 600,
    },

    h5: {
      fontSize: '1.1rem',
      fontWeight: 600,
    },

    h6: {
      fontSize: '1rem',
      fontWeight: 600,
    },

    button: {
      textTransform: 'none',
      fontWeight: 600,
    },
  },

  shape: {
    borderRadius: 10,
  },

  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          paddingLeft: 18,
          paddingRight: 18,
          minHeight: 40,
        },
      },
    },

    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
          border: '1px solid #E5E7EB',
        },
      },
    },

    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },

    MuiTextField: {
      defaultProps: {
        size: 'small',
      },
    },
  },
});