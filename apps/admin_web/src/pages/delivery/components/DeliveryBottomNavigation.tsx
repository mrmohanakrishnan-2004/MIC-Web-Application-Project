import { BottomNavigation, BottomNavigationAction, Paper } from '@mui/material';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import QrCodeScannerOutlinedIcon from '@mui/icons-material/QrCodeScannerOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import PersonOutlineOutlinedIcon from '@mui/icons-material/PersonOutlineOutlined';
import type { DeliveryBottomTab } from '../types/deliveryUiTypes';

type Props = {
  value: DeliveryBottomTab;
  onChange: (tab: DeliveryBottomTab) => void;
};

export function DeliveryBottomNavigation({ value, onChange }: Props) {
  return (
    <Paper
      elevation={8}
      sx={{
        position: 'sticky',
        bottom: 0,
        mt: 'auto',
        borderTop: '1px solid',
        borderColor: 'divider',
        borderRadius: '16px 16px 0 0',
        overflow: 'hidden',
      }}
    >
      <BottomNavigation
        showLabels
        value={value}
        onChange={(_, next) => onChange(next)}
        sx={{
          height: 72,
          '& .MuiBottomNavigationAction-root': {
            minWidth: 0,
            px: 0.5,
          },
        }}
      >
        <BottomNavigationAction label="Tasks" value="tasks" icon={<AssignmentOutlinedIcon />} />
        <BottomNavigationAction label="Scan" value="scan" icon={<QrCodeScannerOutlinedIcon />} />
        <BottomNavigationAction label="History" value="history" icon={<HistoryOutlinedIcon />} />
        <BottomNavigationAction label="Profile" value="profile" icon={<PersonOutlineOutlinedIcon />} />
      </BottomNavigation>
    </Paper>
  );
}
