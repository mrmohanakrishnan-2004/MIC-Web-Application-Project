import { Box, Button, Paper } from '@mui/material';
import { useNavigate } from 'react-router-dom';

import LegacySidebar from './legacy/LegacySidebar';
import LegacyTopBar from './legacy/LegacyTopBar';
import NewOrderPage from './NewOrderPage';

const COLLAPSED_SIDEBAR_WIDTH = 72;
const TOP_BAR_HEIGHT = 60;

export default function LegacyNewOrderPage() {
  const navigate = useNavigate();

  return (
    <Box
      sx={{
        minHeight: '100vh',
        bgcolor: 'background.default',
        overflowX: 'hidden',
      }}
    >
      <LegacyTopBar />

      <LegacySidebar />

      <Box
        component="main"
        sx={{
          pt: `${TOP_BAR_HEIGHT}px`,
          ml: `${COLLAPSED_SIDEBAR_WIDTH}px`,
          width: `calc(100% - ${COLLAPSED_SIDEBAR_WIDTH}px)`,
          minWidth: 0,
          boxSizing: 'border-box',
          overflowX: 'hidden',
        }}
      >
        <Paper
          sx={{
            p: 1,
            borderRadius: 0,
            boxShadow: 'none',
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Button
            variant="outlined"
            onClick={() => navigate('/shopkeeper/legacy-dashboard')}
          >
            Back to Current Dashboard
          </Button>
        </Paper>

        <NewOrderPage />
      </Box>
    </Box>
  );
}