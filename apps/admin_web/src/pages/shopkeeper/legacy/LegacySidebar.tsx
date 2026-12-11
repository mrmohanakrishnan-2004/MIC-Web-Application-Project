import { useState } from 'react';
import {
  Box,
  Divider,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';

import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import PeopleAltRoundedIcon from '@mui/icons-material/PeopleAltRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import IronRoundedIcon from '@mui/icons-material/IronRounded';
import LocalShippingRoundedIcon from '@mui/icons-material/LocalShippingRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';

const items = [
  ['THIS IS TEST', DashboardRoundedIcon],
  ['Customers', PeopleAltRoundedIcon],
  ['Orders', ReceiptLongRoundedIcon],
  ['Garments', IronRoundedIcon],
  ['Delivery', LocalShippingRoundedIcon],
  ['Reports', AssessmentRoundedIcon],
  ['Settings', SettingsRoundedIcon],
] as const;

export default function LegacySidebar() {
  const [expanded, setExpanded] = useState(false);

  return (
    <Box
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      sx={{
        position: 'fixed',
        left: 0,
        top: 64,
        bottom: 0,

        width: expanded ? 240 : 72,

        transition: 'width .2s ease',

        overflow: 'hidden',

        borderRight: '1px solid',
        borderColor: 'divider',

        bgcolor: 'background.paper',

        display: 'flex',
        flexDirection: 'column',

        zIndex: 1200,
      }}
    >
      <Box
        sx={{
          height: 60,
          display: 'flex',
          alignItems: 'center',
          px: 2,
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Typography
          sx={{
            fontWeight: 700,
            whiteSpace: 'nowrap',
            opacity: expanded ? 1 : 0,
            transition: '.2s',
          }}
        >
          MIC Laundry
        </Typography>
      </Box>

      {items.map(([label, Icon]) => (
        <Tooltip
          key={label}
          title={!expanded ? label : ''}
          placement="right"
        >
          <Box
            sx={{
              height: 52,
              display: 'flex',
              alignItems: 'center',
              cursor: 'pointer',
              px: 1,
              '&:hover': {
                bgcolor: 'action.hover',
              },
            }}
          >
            <IconButton
              size="small"
              sx={{
                width: 44,
                height: 44,
              }}
            >
              <Icon />
            </IconButton>

            {expanded && (
              <Typography
                sx={{
                  ml: 2,
                  whiteSpace: 'nowrap',
                  fontWeight: 500,
                }}
              >
                {label}
              </Typography>
            )}
          </Box>
        </Tooltip>
      ))}

      <Box sx={{ flex: 1 }} />

      <Divider />
    </Box>
  );
}