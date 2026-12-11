import {
  AppBar,
  Avatar,
  Box,
  Button,
  IconButton,
  TextField,
  Toolbar,
  Typography,
} from '@mui/material';

import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';

const SIDEBAR_WIDTH = 72;

export default function LegacyTopBar() {
  return (
    <AppBar
      position="fixed"
      elevation={0}
      sx={{
        height: 60,
        left: SIDEBAR_WIDTH,
        width: `calc(100% - ${SIDEBAR_WIDTH}px)`,

        backgroundColor: 'background.paper',
        color: 'text.primary',

        borderBottom: '1px solid',
        borderColor: 'divider',

        zIndex: 1100,
      }}
    >
      <Toolbar
        sx={{
          minHeight: 60,
          px: 2,

          display: 'flex',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Box sx={{ minWidth: 170 }}>
          <Typography
            sx={{
              fontWeight: 800,
              lineHeight: 1.1,
            }}
          >
            MIC Laundry
          </Typography>

          <Typography
            variant="caption"
            color="text.secondary"
          >
            Main Branch
          </Typography>
        </Box>

        <Box
          sx={{
            flex: 1,

            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',

            gap: 1.5,
          }}
        >
          <Button
            size="small"
            variant="text"
          >
            NEW ORDER
          </Button>

          <TextField
            size="small"
            placeholder="Order ID / Phone / Name"
            sx={{
              width: 360,
            }}
          />
        </Box>

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
          }}
        >
          <IconButton>
            <NotificationsNoneRoundedIcon />
          </IconButton>

          <Avatar
            sx={{
              width: 34,
              height: 34,
            }}
          >
            M
          </Avatar>

          <Box>
            <Typography
              variant="body2"
              sx={{
                fontWeight: 700,
              }}
            >
              MIC Shopkeeper
            </Typography>

            <Typography
              variant="caption"
              color="text.secondary"
            >
              Shopkeeper • Main Branch
            </Typography>
          </Box>
        </Box>
      </Toolbar>
    </AppBar>
  );
}