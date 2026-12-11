import { Card, CardContent, Stack, Typography } from '@mui/material';
import CallRoundedIcon from '@mui/icons-material/CallRounded';
import type { ReactNode } from 'react';

type Props = {
  name: string;
  mobile?: string;
  area?: string;
  actions?: ReactNode;
};

export function DeliveryCustomerCard({ name, mobile, area, actions }: Props) {
  return (
    <Card sx={{ mb: 1.25 }}>
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Stack spacing={0.75}>
          <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'text.secondary' }}>Customer</Typography>
          <Typography sx={{ fontSize: 18, fontWeight: 800, lineHeight: 1.15 }}>{name}</Typography>
          {mobile && (
            <Typography sx={{ fontSize: 14, color: 'text.secondary', display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <CallRoundedIcon sx={{ fontSize: 16 }} />
              {mobile}
            </Typography>
          )}
          {area && <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{area}</Typography>}
          {actions}
        </Stack>
      </CardContent>
    </Card>
  );
}
