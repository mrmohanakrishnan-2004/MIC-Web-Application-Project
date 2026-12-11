import CloseIcon from '@mui/icons-material/Close';
import { Box, Button, IconButton } from '@mui/material';
import type { FabService } from './fabUiTypes';

export function FabServiceTabs({
  services,
  selectedServiceId,
  lockedServiceId,
  onSelectService,
  removableServiceIds,
  onRemoveService,
}: {
  services: FabService[];
  selectedServiceId: string;
  lockedServiceId?: string | null;
  onSelectService: (serviceId: string) => void;
  removableServiceIds?: string[];
  onRemoveService?: (serviceId: string) => void;
}) {
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 0.4,
        overflowX: 'auto',
        pb: 0,
        minHeight: 42,
        alignItems: 'center',
        width: '100%',
        minWidth: 0,
        whiteSpace: 'nowrap',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { height: 0 },
      }}
    >
      {services.map((service) => {
        const canRemove = removableServiceIds?.includes(service.id) && Boolean(onRemoveService);
        const serviceButton = (
          <Button
            key={service.id}
            type="button"
            variant={service.id === selectedServiceId ? 'contained' : 'outlined'}
            disabled={Boolean(lockedServiceId && service.id !== lockedServiceId)}
            onClick={() => onSelectService(service.id)}
            sx={{
              whiteSpace: 'nowrap',
              borderRadius: 0.5,
              minWidth: 'max-content',
              fontWeight: 800,
              px: 1.1,
              py: 0.35,
              height: 42,
              flex: '0 0 auto',
            }}
          >
            {service.label}
          </Button>
        );
        if (!canRemove) return serviceButton;
        return (
          <Box key={service.id} sx={{ display: 'inline-flex', alignItems: 'center', flex: '0 0 auto', border: 1, borderColor: service.id === selectedServiceId ? 'primary.main' : 'divider', borderRadius: 0.5 }}>
            {serviceButton}
            {canRemove && (
              <IconButton
                type="button"
                size="small"
                aria-label={`Remove ${service.label}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onRemoveService?.(service.id);
                }}
                sx={{ p: 0.25, mr: 0.25 }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
