import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import { Box, IconButton, Paper, Typography } from '@mui/material';
import HeaderUserMenu from '../../../components/HeaderUserMenu';

type Props = {
  currentDateLabel: string;
  employeeName: string;
  employeeRole: string;
  employeeBranchName: string;
  refreshing?: boolean;
  onRefresh: () => void;
  onLogout: () => void;
  onOpenNavigation?: () => void;
};

export default function OperationsDashboardHeader({
  currentDateLabel,
  employeeName,
  employeeRole,
  employeeBranchName,
  refreshing = false,
  onRefresh,
  onLogout,
  onOpenNavigation,
}: Props) {
  const roleLabel = employeeRole.replaceAll('_', ' ');
  const branchLabel = employeeBranchName || 'Branch not assigned';

  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: 3,
        p: 2,
        mb: 2,
        boxShadow: '0 8px 18px rgba(15, 23, 42, 0.04)',
        borderColor: 'divider',
      }}
    >
      <Box
        sx={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            md: 'minmax(0, 1fr) minmax(0, 1fr)',
          },
          alignItems: 'center',
          columnGap: 2,
          minHeight: 92,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          {onOpenNavigation ? (
            <IconButton
              aria-label="Open operations navigation"
              onClick={onOpenNavigation}
              sx={{ display: { xs: 'inline-flex', lg: 'none' }, mb: 0.5, ml: -1 }}
            >
              <MenuRoundedIcon />
            </IconButton>
          ) : null}
          <Typography variant="overline" color="text.secondary" sx={{ letterSpacing: 1.4 }}>
            Operations Manager
          </Typography>
          <Typography variant="h4" sx={{ fontWeight: 900, lineHeight: 1.05 }}>
            Dashboard
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Main Branch Control Center
          </Typography>
          <Box sx={{ mt: 1.25, width: 72, height: 3, borderRadius: 999, bgcolor: 'primary.main' }} />
        </Box>

        <Box
          sx={{
            position: { md: 'absolute' },
            left: { md: '50%' },
            top: { md: '50%' },
            transform: { md: 'translate(-50%, -50%)' },
            width: { md: 'fit-content' },
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <Typography variant="body2" sx={{ fontWeight: 800, textAlign: 'center' }}>
            {currentDateLabel}
          </Typography>
        </Box>

        <Box sx={{ justifySelf: 'end' }}>
          <HeaderUserMenu
            displayName={employeeName}
            roleLabel={roleLabel}
            branchLabel={branchLabel}
            onLogout={onLogout}
            onRefresh={onRefresh}
            refreshing={refreshing}
          />
        </Box>
      </Box>
    </Paper>
  );
}
