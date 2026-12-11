import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import FlashlightOnRoundedIcon from '@mui/icons-material/FlashlightOnRounded';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { deliveryTaskById } from './data/deliveryPreviewData';
import { deliveryRoute, useDeliveryRouteBase } from './utils/deliveryRouteBase';

export default function DeliveryScannerPage() {
  const navigate = useNavigate();
  const routeBase = useDeliveryRouteBase();
  const [params] = useSearchParams();
  const location = useLocation();
  const taskId = location.state?.taskId ?? params.get('taskId');
  const task = useMemo(() => deliveryTaskById(taskId), [taskId]);
  const [manualOrderId, setManualOrderId] = useState(task?.orderId ?? 'MIC1-000145');

  return (
    <Box
      sx={{
        minHeight: '100vh',
        maxWidth: 430,
        mx: 'auto',
        position: 'relative',
        overflow: 'hidden',
        bgcolor: '#0B1C30',
        color: '#FFFFFF',
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(11,28,48,0.30), rgba(11,28,48,0.30)), radial-gradient(circle at center, rgba(5,20,44,0.3), rgba(0,0,0,0.85))",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />

      <Box sx={{ position: 'relative', zIndex: 1, minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <Box
          sx={{
            height: 64,
            px: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Button
            aria-label="Back"
            onClick={() => navigate(deliveryRoute(routeBase, '/tasks'))}
            startIcon={<ArrowBackRoundedIcon />}
            sx={{
              minHeight: 48,
              color: '#FFFFFF',
              borderRadius: '999px',
              fontWeight: 800,
              textTransform: 'none',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.08)' },
            }}
          >
            Back to Dashboard
          </Button>
          <Typography sx={{ fontSize: 20, fontWeight: 900, lineHeight: 1.2 }}>Scan Order QR</Typography>
          <Box sx={{ width: 48 }} />
        </Box>

        <Box
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            px: 2,
            pb: '120px',
          }}
        >
          <Stack spacing={2} sx={{ alignItems: 'center', textAlign: 'center' }}>
            <Typography sx={{ fontSize: 18, fontWeight: 700 }}>Place Order QR inside the frame</Typography>
            <Typography sx={{ fontSize: 14, color: 'rgba(255,255,255,0.72)' }}>
              It will scan automatically
            </Typography>

            <Box
              sx={{
                position: 'relative',
                width: 280,
                height: 280,
                overflow: 'hidden',
              }}
            >
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  background:
                    "url('https://lh3.googleusercontent.com/aida-public/AB6AXuCVWRf-D02xbRFbxpc4_kgHvY1OYBrILMwDwsanRAddPuV7MUC75kFdqsaULu9sajGqe4WsZ1HHgbYAO64HF1sP6lig7uC77udt4kktuTOKTWur9Rl-oe-xhPXGxybUH8Ss8SkVyaFkBg12kRNP9gsMOWEwL-O2uoRxmkx_dSKJL09m-N-6s3YaFOZJwmq6YG4d6mrIp07gdX9rn_7kN0q07kW_wwT5nVzKr7gv2KhLMnf4yLhAT1qahQ') center/cover no-repeat",
                  filter: 'blur(1.5px) brightness(0.7)',
                  transform: 'scale(1.06)',
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.7)',
                  borderRadius: 1.5,
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  '&::before, &::after': {
                    content: '""',
                    position: 'absolute',
                    width: 40,
                    height: 40,
                    borderStyle: 'solid',
                    borderColor: '#0051D5',
                  },
                  '&::before': {
                    top: 0,
                    left: 0,
                    borderWidth: '4px 0 0 4px',
                    borderTopLeftRadius: 12,
                  },
                  '&::after': {
                    top: 0,
                    right: 0,
                    borderWidth: '4px 4px 0 0',
                    borderTopRightRadius: 12,
                  },
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  '&::before, &::after': {
                    content: '""',
                    position: 'absolute',
                    width: 40,
                    height: 40,
                    borderStyle: 'solid',
                    borderColor: '#0051D5',
                  },
                  '&::before': {
                    bottom: 0,
                    left: 0,
                    borderWidth: '0 0 4px 4px',
                    borderBottomLeftRadius: 12,
                  },
                  '&::after': {
                    bottom: 0,
                    right: 0,
                    borderWidth: '0 4px 4px 0',
                    borderBottomRightRadius: 12,
                  },
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  top: '50%',
                  left: 0,
                  right: 0,
                  height: 2,
                  bgcolor: '#FF3B30',
                  boxShadow: '0 0 8px #FF3B30',
                  animation: 'delivery-scan 2.5s linear infinite',
                  '@keyframes delivery-scan': {
                    '0%': { top: 0, opacity: 0 },
                    '10%': { opacity: 1 },
                    '90%': { opacity: 1 },
                    '100%': { top: '100%', opacity: 0 },
                  },
                }}
              />
            </Box>

            <Stack spacing={1.25} sx={{ width: '100%' }}>
              <Button
                variant="contained"
                startIcon={<FlashlightOnRoundedIcon />}
                sx={{
                  minHeight: 56,
                  borderRadius: 2,
                  bgcolor: '#0051D5',
                  fontWeight: 700,
                }}
              >
                Flash
              </Button>
              <Button
                variant="contained"
                onClick={() =>
                  navigate(
                    deliveryRoute(routeBase, `/scan-result/${task?.orderId ?? (manualOrderId.trim() || 'MIC1-000145')}`),
                    task ? { state: { taskId: task.id } } : undefined,
                  )
                }
                sx={{
                  minHeight: 56,
                  borderRadius: 2,
                  bgcolor: '#0051D5',
                  fontWeight: 700,
                }}
              >
                Simulate Successful Scan
              </Button>
              <Box>
                <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.72)', mb: 1 }}>
                  Enter Order ID Manually
                </Typography>
                <Box
                  component="input"
                  value={manualOrderId}
                  onChange={(event) => setManualOrderId(event.target.value)}
                  sx={{
                    width: '100%',
                    minHeight: 56,
                    px: 1.5,
                    borderRadius: 2,
                    border: '1px solid rgba(255,255,255,0.28)',
                    bgcolor: 'rgba(255,255,255,0.08)',
                    color: '#FFFFFF',
                    font: 'inherit',
                    outline: 'none',
                    '&::placeholder': { color: 'rgba(255,255,255,0.55)' },
                  }}
                  placeholder="Enter order ID"
                />
              </Box>
              <Button
                variant="outlined"
                sx={{
                  minHeight: 56,
                  borderRadius: 2,
                  color: '#FFFFFF',
                  borderColor: 'rgba(255,255,255,0.45)',
                  fontWeight: 700,
                  bgcolor: 'rgba(255,255,255,0.05)',
                }}
                onClick={() => navigate(deliveryRoute(routeBase, `/scan-result/${manualOrderId.trim() || 'MIC1-000145'}`))}
              >
                Enter Order ID Manually
              </Button>
            </Stack>
          </Stack>

          {!task && (
            <Alert severity="info" sx={{ mt: 2 }}>
              No task selected. Enter an order ID to preview the scan result.
            </Alert>
          )}
        </Box>
      </Box>
    </Box>
  );
}
