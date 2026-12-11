import type { SvgIconComponent } from '@mui/icons-material';
import type { ActiveOrder } from '../../types/operations';

export type OperationsDashboardSectionKey =
  | 'received'
  | 'inProcess'
  | 'waitingWashing'
  | 'waitingIroning'
  | 'ready'
  | 'delayed';

export type OperationsKpiTone = 'primary' | 'warning' | 'success' | 'error' | 'info';

export type OperationsBranchOption = {
  id: string;
  branch_name: string;
};

export type OperationsKpi = {
  key: OperationsDashboardSectionKey;
  label: string;
  count: number;
  supportingLabel?: string;
  icon: SvgIconComponent;
  tone: OperationsKpiTone;
};

export type OperationsPreviewColumn = {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  minWidth?: number;
};

export type OperationsPreviewSectionConfig = {
  key: Exclude<OperationsDashboardSectionKey, 'delayed'>;
  title: string;
  subtitle: string;
  count: number;
  rows: ActiveOrder[];
  columns: OperationsPreviewColumn[];
};
