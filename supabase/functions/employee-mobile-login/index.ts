import { createClient } from 'npm:@supabase/supabase-js@2';
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createInternalAuthEmail, normalizeIndianMobile } from '../_shared/mobile-auth.ts';

type RequestBody = {
  mobile?: string;
  password?: string;
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });

const error = () =>
  json(
    {
      error: {
        code: 'INVALID_CREDENTIALS',
        message: 'Incorrect mobile number or password.',
      },
    },
    401,
  );

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return error();

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return error();
  }

  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return error();
  }

  const mobile = typeof body.mobile === 'string' ? normalizeIndianMobile(body.mobile) : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!/^\d{10}$/.test(mobile) || !password) {
    return error();
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: employeeRows, error: employeeError } = await adminClient
    .from('employees')
    .select('auth_user_id, role, is_active, employee_code, email, mobile')
    .eq('mobile', mobile)
    .eq('is_active', true)
    .neq('role', 'owner')
    .limit(2);

  if (employeeError || !employeeRows || employeeRows.length !== 1) {
    return error();
  }

  const employee = employeeRows[0];
  if (!employee.auth_user_id) {
    return error();
  }

  const { data: authUserData, error: authUserError } = await adminClient.auth.admin.getUserById(employee.auth_user_id);
  const expectedAuthEmail = createInternalAuthEmail(mobile);
  if (authUserError || !authUserData.user?.id || !expectedAuthEmail) {
    return error();
  }

  if (authUserData.user.email !== expectedAuthEmail) {
    const { error: updateUserError } = await adminClient.auth.admin.updateUserById(employee.auth_user_id, {
      email: expectedAuthEmail,
      email_confirm: true,
    });
    if (updateUserError) {
      return error();
    }
  }

  const { data: signInData, error: signInError } = await authClient.auth.signInWithPassword({
    email: expectedAuthEmail,
    password,
  });

  if (signInError || !signInData.session) {
    return error();
  }

  return json({
    access_token: signInData.session.access_token,
    refresh_token: signInData.session.refresh_token,
    expires_in: signInData.session.expires_in,
    expires_at: signInData.session.expires_at,
    token_type: signInData.session.token_type,
  });
});
