export type StagingIntegrationTestStatus = 'active' | 'completed';

export type StagingIntegrationTestRow = {
  id: string;
  message: string;
  status: StagingIntegrationTestStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type StagingIntegrationTestCreateInput = {
  message: string;
};

export type StagingIntegrationTestUpdateInput = {
  id: string;
  message: string;
  status: StagingIntegrationTestStatus;
};

export type StagingIntegrationTestDeleteResult = {
  id: string;
  deleted: boolean;
  deleted_at: string;
};
