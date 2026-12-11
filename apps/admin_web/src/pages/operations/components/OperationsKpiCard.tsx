import type { ElementType } from 'react';
import { Box, Card, CardActionArea, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import type { OperationsKpiTone } from '../operationsDashboardTypes';

type Props = {
  label: string;
  count?: number;
  supportingLabel?: string;
  icon: ElementType;
  tone?: OperationsKpiTone;
  loading?: boolean;
  selected?: boolean;
  onClick?: () => void;
};

const toneColor: Record<OperationsKpiTone, string> = {
  primary: 'primary.main',
  warning: 'warning.main',
  success: 'success.main',
  error: 'error.main',
  info: 'info.main',
};

export default function OperationsKpiCard({
  label,
  count,
  supportingLabel,
  icon: Icon,
  tone = 'primary',
  loading = false,
  selected = false,
  onClick,
}: Props) {
  const toneBackground: Record<OperationsKpiTone, string> = {
    primary: 'rgba(23, 107, 135, 0.10)',
    warning: 'rgba(237, 108, 2, 0.10)',
    success: 'rgba(46, 125, 50, 0.10)',
    error: 'rgba(211, 47, 47, 0.10)',
    info: 'rgba(2, 136, 209, 0.10)',
  };

  const content = (
    <CardContent
      sx={{
        height: '100%',
        p: 1.75,
        '&:last-child': { pb: 2 },
      }}
    >
      <Stack spacing={1.25} sx={{ height: '100%', minHeight: 148, justifyContent: 'space-between' }}>
        <Stack direction="row" spacing={1.15} sx={{ alignItems: 'center', minHeight: 40 }}>
          <Box
            sx={{
              width: 38,
              height: 38,
              borderRadius: 2,
              display: 'grid',
              placeItems: 'center',
              color: toneColor[tone],
              bgcolor: toneBackground[tone],
            }}
          >
            <Icon fontSize="small" />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 800, lineHeight: 1.1 }}>
            {label}
          </Typography>
        </Stack>

        {loading ? (
          <>
            <Skeleton width="48%" height={44} />
            <Skeleton width="72%" />
          </>
        ) : (
          <>
            <Typography variant="h4" sx={{ fontWeight: 900, lineHeight: 1, color: toneColor[tone] }}>
              {count ?? '—'}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ minHeight: 34, display: 'block' }}>
              {supportingLabel ?? 'Click to focus this queue'}
            </Typography>
          </>
        )}
      </Stack>
    </CardContent>
  );

  return (
    <Card
      variant="outlined"
      sx={{
        height: '100%',
        borderColor: selected ? toneColor[tone] : 'divider',
        boxShadow: selected ? '0 10px 22px rgba(15, 23, 42, 0.10)' : undefined,
        minHeight: 178,
        transition: 'transform 140ms ease, box-shadow 140ms ease, border-color 140ms ease',
        '&:hover': onClick ? {
          transform: 'translateY(-1px)',
          boxShadow: '0 10px 24px rgba(15, 23, 42, 0.08)',
        } : undefined,
      }}
    >
      {onClick ? (
        <CardActionArea
          onClick={onClick}
          aria-label={`Focus ${label}`}
          sx={{
            height: '100%',
            alignItems: 'stretch',
            '&:focus-visible': {
              outline: '3px solid',
              outlineColor: toneColor[tone],
              outlineOffset: -3,
            },
          }}
        >
          {content}
        </CardActionArea>
      ) : (
        content
      )}
    </Card>
  );
}
