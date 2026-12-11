import { Box, Typography } from '@mui/material';

export default function OrdersPage() {
  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        Order Management
      </Typography>

      <Typography color="text.secondary">
        Create orders, select services, add garments and track order stages here.
      </Typography>
    </Box>
  );
}