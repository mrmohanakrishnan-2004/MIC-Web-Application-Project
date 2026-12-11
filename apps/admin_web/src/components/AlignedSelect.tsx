import { useState } from 'react';
import Select, { type SelectProps } from '@mui/material/Select';

const baseMenuProps = {
  anchorOrigin: { vertical: 'bottom' as const, horizontal: 'left' as const },
  transformOrigin: { vertical: 'top' as const, horizontal: 'left' as const },
};

/** Select with a portal menu that stays anchored to, and sized like, its field. */
export default function AlignedSelect(props: SelectProps<string>) {
  const [anchorWidth, setAnchorWidth] = useState<number | null>(null);

  return (
    <Select
      {...props}
      autoWidth={false}
      onOpen={(event) => {
        setAnchorWidth((event.currentTarget as HTMLElement).getBoundingClientRect().width);
        props.onOpen?.(event);
      }}
      MenuProps={{
        ...baseMenuProps,
        ...props.MenuProps,
        slotProps: {
          paper: {
            style: anchorWidth ? { width: `${anchorWidth}px` } : undefined,
            sx: {
            maxHeight: 320,
            overflowY: 'auto',
            boxSizing: 'border-box',
            maxWidth: 'calc(100vw - 32px)',
            '& .MuiMenuItem-root': {
              whiteSpace: 'normal',
              overflowWrap: 'anywhere',
            },
            },
          },
        },
      }}
    />
  );
}
