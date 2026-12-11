import { Box, Button } from '@mui/material';

export default function LegacyServiceTabs({ labels, selected, onSelect }: { labels: string[]; selected: string; onSelect: (label: string) => void }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5, minHeight: 52, px: 2, overflowX: 'auto', whiteSpace: 'nowrap', borderBottom: '1px solid', borderColor: 'divider' }}>
      {labels.map((label) => (
        <Button key={label} variant="text" size="small" onClick={() => onSelect(label)} sx={{ minWidth: 'auto', px: 1, py: 1, borderRadius: 0, borderBottom: selected === label ? '2px solid #0a9b0a' : '2px solid transparent' }}>
          {label}
        </Button>
      ))}
    </Box>
  );
}
