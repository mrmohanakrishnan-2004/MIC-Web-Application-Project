import { useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import {
  Avatar,
  Box,
  ButtonBase,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';

type Props = {
  displayName: string;
  roleLabel: string;
  branchLabel: string;
  onLogout: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshTooltip?: string;
};

const initialsFromLabel = (value: string) =>
  value
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 1)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || 'U';

export default function HeaderUserMenu({
  displayName,
  roleLabel,
  branchLabel,
  onLogout,
  onRefresh,
  refreshing = false,
  refreshTooltip = 'Refresh dashboard',
}: Props) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const initials = useMemo(() => initialsFromLabel(displayName), [displayName]);

  const openMenu = (event: MouseEvent<HTMLElement>) => {
    setMenuAnchor(event.currentTarget);
  };

  const closeMenu = () => {
    setMenuAnchor(null);
  };

  return (
    <>
      <Stack
        direction="row"
        spacing={0}
        sx={{
          alignItems: 'center',
          flexWrap: 'nowrap',
          minWidth: 0,
          gap: '16px',
        }}
      >
        <Tooltip title="Notifications">
          <IconButton size="small" sx={{ bgcolor: 'grey.50', border: '1px solid', borderColor: 'divider' }}>
            <NotificationsNoneRoundedIcon fontSize="small" />
          </IconButton>
        </Tooltip>

        {onRefresh ? (
          <Tooltip title={refreshTooltip}>
            <span>
              <IconButton
                aria-label={refreshTooltip}
                onClick={onRefresh}
                disabled={refreshing}
                size="small"
                sx={{ bgcolor: 'grey.50', border: '1px solid', borderColor: 'divider' }}
              >
                <RefreshRoundedIcon fontSize="small" />
              </IconButton>
            </span>
          </Tooltip>
        ) : null}

        <ButtonBase
          onClick={openMenu}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            minWidth: 0,
            borderRadius: 2,
            textAlign: 'right',
            px: 0.5,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 900, lineHeight: 1.1 }} noWrap>
              {displayName}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.15 }} noWrap>
              {roleLabel.toLowerCase()} · {branchLabel}
            </Typography>
          </Box>

          <Avatar
            sx={{
              width: 38,
              height: 38,
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              fontWeight: 900,
              flex: '0 0 auto',
            }}
          >
            {initials}
          </Avatar>
        </ButtonBase>
      </Stack>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeMenu}
        slotProps={{
          list: {
            dense: true,
            'aria-label': `${roleLabel} profile menu`,
          },
        }}
      >
        <MenuItem
          onClick={() => {
            closeMenu();
            setProfileOpen(true);
          }}
        >
          Profile
        </MenuItem>
        <MenuItem
          onClick={() => {
            closeMenu();
            onLogout();
          }}
        >
          Logout
        </MenuItem>
      </Menu>

      <Dialog open={profileOpen} onClose={() => setProfileOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Profile</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 0.5 }}>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Employee
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 800 }}>
                {displayName}
              </Typography>
            </Box>

            <Divider />

            <Box>
              <Typography variant="caption" color="text.secondary">
                Role
              </Typography>
              <Typography variant="body2" sx={{ textTransform: 'capitalize' }}>
                {roleLabel}
              </Typography>
            </Box>

            <Box>
              <Typography variant="caption" color="text.secondary">
                Branch
              </Typography>
              <Typography variant="body2">{branchLabel}</Typography>
            </Box>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
}
