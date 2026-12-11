import { Avatar, Box, IconButton, Typography, Badge } from '@mui/material';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';

type Props = {
  employeeName: string;
  branchName: string;
  title?: string;
};

export function DeliveryAppHeader({ employeeName, branchName, title = 'MIC Laundry' }: Props) {
  return (
    <Box
      sx={{
        px: 2,
        pt: 1.5,
        pb: 1.25,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.5,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
        <Avatar sx={{ bgcolor: 'primary.main', fontWeight: 800, width: 44, height: 44 }}>MIC</Avatar>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', fontWeight: 700, lineHeight: 1.2 }}>
            {title}
          </Typography>
          <Typography sx={{ fontSize: 16, fontWeight: 800, color: 'text.primary', lineHeight: 1.2 }} noWrap>
            {employeeName}
          </Typography>
          <Typography sx={{ fontSize: 12.5, color: 'text.secondary', lineHeight: 1.2 }} noWrap>
            {branchName}
          </Typography>
        </Box>
      </Box>

      <IconButton aria-label="Notifications" sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider' }}>
        <Badge color="error" variant="dot">
          <NotificationsNoneRoundedIcon />
        </Badge>
      </IconButton>
    </Box>
  );
}
