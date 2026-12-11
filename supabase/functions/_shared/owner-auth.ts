import { createClient } from 'npm:@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

export function errorResponse(code: string, message: string, status = 400) {
  return jsonResponse({ error: { code, message } }, status);
}

export type OwnerContext = {
  adminClient: ReturnType<typeof createClient>;
  ownerEmployee: {
    id: string;
    employee_name: string;
    role: string;
    branch_id: string | null;
    is_active: boolean;
    auth_user_id: string;
  };
};

export async function requireActiveEmployee(req: Request): Promise<OwnerContext | Response> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return errorResponse('SERVER_CONFIGURATION_ERROR', 'Service configuration is incomplete.', 500);
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return errorResponse('UNAUTHORIZED', 'Missing authorization token.', 401);
  }

  const token = authHeader.slice('Bearer '.length);
  const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser(token);
  if (userError || !userData.user) {
    return errorResponse('UNAUTHORIZED', 'Invalid or expired session token.', 401);
  }

  const { data: employee, error: empError } = await adminClient
    .from('employees')
    .select('id, employee_name, role, branch_id, is_active, auth_user_id')
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();

  if (empError || !employee || !employee.is_active) {
    return errorResponse('FORBIDDEN', 'Active employee account required.', 403);
  }

  return { adminClient, ownerEmployee: employee };
}

export async function requireOwner(req: Request): Promise<OwnerContext | Response> {
  const auth = await requireActiveEmployee(req);
  if (auth instanceof Response) return auth;
  if (auth.ownerEmployee.role !== 'owner') {
    return errorResponse('FORBIDDEN', 'Restricted to active Owner role only.', 403);
  }
  return auth;
}

export async function writeFinancialAuditLog(
  adminClient: ReturnType<typeof createClient>,
  ownerEmployee: OwnerContext['ownerEmployee'],
  params: {
    action: string;
    entityType: string;
    entityId?: string | null;
    beforeState?: unknown;
    afterState?: unknown;
  },
) {
  await adminClient.from('financial_audit_logs').insert({
    actor_employee_id: ownerEmployee.id,
    actor_auth_user_id: ownerEmployee.auth_user_id,
    actor_role: ownerEmployee.role,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    before_state: params.beforeState ?? null,
    after_state: params.afterState ?? null,
  });
}
