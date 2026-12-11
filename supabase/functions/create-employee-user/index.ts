import { createClient } from 'npm:@supabase/supabase-js@2';
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createInternalAuthEmail, normalizeIndianMobile } from '../_shared/mobile-auth.ts';

type EmployeeCreateRole =
  | 'admin'
  | 'operations_manager'
  | 'shopkeeper'
  | 'washing_staff'
  | 'ironing_staff'
  | 'delivery_person';

type RequestBody = {
  action?: 'create' | 'update' | 'reset_password';
  employeeId?: string;
  employeeName?: string;
  employeeCode?: string;
  email?: string;
  mobile?: string;
  branchId?: string;
  role?: EmployeeCreateRole;
  temporaryPassword?: string;
  newPassword?: string;
  isActive?: boolean;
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

const normalizeEmail = (value: string) => value.trim().toLowerCase();

const normalizeEmployeeCode = (value: string) => value.trim().toUpperCase().replace(/\s+/g, '');

const generateUsername = (employeeCode: string) =>
  `emp_${normalizeEmployeeCode(employeeCode).toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

const allowedOwnerRoles: EmployeeCreateRole[] = [
  'admin',
  'operations_manager',
  'shopkeeper',
  'washing_staff',
  'ironing_staff',
  'delivery_person',
];

const allowedAdminRoles: EmployeeCreateRole[] = [
  'shopkeeper',
  'washing_staff',
  'ironing_staff',
  'delivery_person',
];

const error = (code: string, message: string, status = 400) => json({ error: { code, message } }, status);

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return error('INVALID_INPUT', 'Only POST is supported.', 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const hasSupabaseUrl = Boolean(supabaseUrl);
  const hasAnonKey = Boolean(supabaseAnonKey);
  const hasServiceRoleKey = Boolean(serviceRoleKey);

  if (!hasSupabaseUrl || !hasAnonKey || !hasServiceRoleKey) {
    console.error('[create-employee-user] server configuration incomplete', {
      hasSupabaseUrl,
      hasAnonKey,
      hasServiceRoleKey,
    });
    return error('SERVER_CONFIGURATION_ERROR', 'Employee account service is not configured correctly.', 500);
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return error('UNAUTHORIZED', 'Missing authorization token.', 401);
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
    return error('UNAUTHORIZED', 'Invalid or expired session.', 401);
  }

  const callerUserId = userData.user.id;
  const { data: callerEmployee, error: callerEmployeeError } = await callerClient
    .from('employees')
    .select('id, employee_code, employee_name, role, branch_id, is_active')
    .eq('auth_user_id', callerUserId)
    .maybeSingle();

  if (callerEmployeeError) {
    return error('INTERNAL_ERROR', 'Unable to load the caller profile.', 500);
  }
  if (!callerEmployee) {
    return error('UNAUTHORIZED', 'Employee profile not found.', 401);
  }
  if (!callerEmployee.is_active) {
    return error('INACTIVE_CALLER', 'Your employee profile is inactive.', 403);
  }
  if (callerEmployee.role !== 'owner' && callerEmployee.role !== 'admin') {
    return error('FORBIDDEN_ROLE', 'Only Owner and Admin can create employees.', 403);
  }

  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return error('INVALID_INPUT', 'Invalid request payload.', 400);
  }

  const action = body.action ?? 'create';
  const employeeId = body.employeeId?.trim() ?? '';
  const employeeName = body.employeeName?.trim();
  const employeeCode = body.employeeCode ? normalizeEmployeeCode(body.employeeCode) : '';
  const email = body.email ? normalizeEmail(body.email) : '';
  const mobile = body.mobile ? normalizeIndianMobile(body.mobile) : '';
  const branchId = body.branchId?.trim() ?? '';
  const role = body.role;
  const temporaryPassword = body.temporaryPassword ?? '';
  const newPassword = body.newPassword ?? '';
  const isActive = body.isActive ?? true;

  const validatePassword = (value: string) => {
    const passwordIssues: string[] = [];
    if (value.length < 10) passwordIssues.push('at least 10 characters');
    if (!/[A-Z]/.test(value)) passwordIssues.push('one uppercase letter');
    if (!/[a-z]/.test(value)) passwordIssues.push('one lowercase letter');
    if (!/[0-9]/.test(value)) passwordIssues.push('one number');
    if (!/[^A-Za-z0-9]/.test(value)) passwordIssues.push('one symbol');
    return passwordIssues;
  };

  const resolveBranch = async () => {
    const { data: branchRow, error: branchError } = await adminClient
      .from('branches')
      .select('id, branch_name, is_active')
      .eq('id', branchId)
      .eq('is_active', true)
      .maybeSingle();

    if (branchError) {
      console.error('[create-employee-user] branch validation failed', {
        errorCode: branchError.code ?? null,
        errorMessage: branchError.message ?? null,
        errorDetails: branchError.details ?? null,
        errorHint: branchError.hint ?? null,
        branchId,
        callerRole: callerEmployee.role,
        hasSupabaseUrl,
        hasServiceRoleKey,
      });
      return error('INTERNAL_ERROR', 'Unable to validate the branch.', 500);
    }
    if (!branchRow) {
      return error('INVALID_BRANCH', 'The selected branch is invalid or inactive.', 400);
    }
    if (callerEmployee.role === 'admin' && branchId !== callerEmployee.branch_id) {
      return error('INVALID_BRANCH', 'Admin can only manage employees in the assigned branch.', 403);
    }
    return branchRow;
  };

  const loadTargetEmployee = async () => {
    if (!employeeId) {
      return error('INVALID_INPUT', 'Please complete all required fields.', 400);
    }
    const { data: targetEmployee, error: targetError } = await adminClient
      .from('employees')
      .select('id, employee_code, employee_name, role, branch_id, mobile, email, auth_user_id, is_active')
      .eq('id', employeeId)
      .maybeSingle();

    if (targetError) {
      return error('INTERNAL_ERROR', 'Unable to load the selected employee.', 500);
    }
    if (!targetEmployee) {
      return error('INVALID_EMPLOYEE', 'The selected employee could not be found.', 404);
    }

    if (callerEmployee.role === 'admin' && targetEmployee.branch_id !== callerEmployee.branch_id) {
      return error('FORBIDDEN_ROLE', 'Admin can only manage employees in the assigned branch.', 403);
    }

    return targetEmployee as {
      id: string;
      employee_code: string;
      employee_name: string;
      role: EmployeeCreateRole;
      branch_id: string | null;
      mobile: string | null;
      email: string | null;
      auth_user_id: string | null;
      is_active: boolean;
    };
  };

  if (action === 'reset_password') {
    if (callerEmployee.role !== 'owner') {
      return error('FORBIDDEN_ROLE', 'Only Owner can reset employee passwords.', 403);
    }

    const targetResult = await loadTargetEmployee();
    if (targetResult instanceof Response) return targetResult;
    const targetEmployee = targetResult;
    if (!targetEmployee.auth_user_id) {
      return error('INVALID_EMPLOYEE', 'The selected employee does not have a linked login account.', 400);
    }
    if (!newPassword) {
      return error('INVALID_INPUT', 'Please complete all required fields.', 400);
    }
    const passwordIssues = validatePassword(newPassword);
    if (passwordIssues.length > 0) {
      return error('WEAK_PASSWORD', `New password must include ${passwordIssues.join(', ')}.`, 400);
    }

    const { error: updateAuthError } = await adminClient.auth.admin.updateUserById(targetEmployee.auth_user_id, {
      password: newPassword,
    });
    if (updateAuthError) {
      const loweredMessage = (updateAuthError.message ?? '').toLowerCase();
      if (loweredMessage.includes('password') || loweredMessage.includes('weak')) {
        return error('WEAK_PASSWORD', 'New password does not meet the required complexity rules.', 400);
      }
      return error('PASSWORD_RESET_FAILED', 'Unable to reset the employee password.', 500);
    }

    return json({ ok: true });
  }

  const isUpdate = action === 'update';
  const allowedRoles = callerEmployee.role === 'owner' ? allowedOwnerRoles : allowedAdminRoles;

  if (isUpdate) {
    const targetResult = await loadTargetEmployee();
    if (targetResult instanceof Response) return targetResult;
    const targetEmployee = targetResult;

    if (!employeeName || !employeeCode || !mobile || !branchId || !role) {
      return error('INVALID_INPUT', 'Please complete all required fields.', 400);
    }

    if (targetEmployee.employee_code !== employeeCode) {
      return error('INVALID_INPUT', 'Employee code cannot be changed.', 400);
    }

    if (!allowedRoles.includes(role)) {
      return error('INVALID_ROLE', 'The selected role is not allowed for your account.', 403);
    }

    if (!/^\d{10}$/.test(mobile)) {
      return error('INVALID_INPUT', 'Enter a valid 10-digit mobile number.', 400);
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return error('INVALID_INPUT', 'Enter a valid email address.', 400);
    }

    const { data: duplicateMobile } = await adminClient
      .from('employees')
      .select('id')
      .eq('mobile', mobile)
      .neq('id', employeeId)
      .maybeSingle();
    if (duplicateMobile) {
      return error('DUPLICATE_MOBILE', 'Mobile number already exists.', 409);
    }

    const branchResult = await resolveBranch();
    if (branchResult instanceof Response) return branchResult;
    const branchRow = branchResult;

    const authEmail = createInternalAuthEmail(mobile);
    if (!authEmail) {
      return error('INVALID_INPUT', 'Enter a valid 10-digit mobile number.', 400);
    }

    if (targetEmployee.auth_user_id) {
      const { error: updateAuthError } = await adminClient.auth.admin.updateUserById(targetEmployee.auth_user_id, {
        email: authEmail,
        email_confirm: true,
      });
      if (updateAuthError) {
        const loweredMessage = (updateAuthError.message ?? '').toLowerCase();
        if (loweredMessage.includes('email') || loweredMessage.includes('already')) {
          return error('DUPLICATE_MOBILE', 'An employee account already exists for this mobile number.', 409);
        }
        return error('AUTH_UPDATE_FAILED', 'Employee login account could not be updated. Please try again.', 500);
      }
    }

    const { data: updatedEmployee, error: updateError } = await adminClient
      .from('employees')
      .update({
        employee_name: employeeName,
        mobile,
        email: email || null,
        role,
        branch_id: branchId,
        is_active: isActive,
      })
      .eq('id', employeeId)
      .select('id, employee_code, employee_name, email, mobile, role, branch_id, is_active, auth_user_id, branches(branch_name)')
      .single();

    if (updateError || !updatedEmployee) {
      console.error('[create-employee-user] employee update failed', {
        employeeId,
        employeeCode,
        role,
        branchId,
        errorCode: updateError?.code ?? null,
        errorMessage: updateError?.message ?? null,
      });
      return error('EMPLOYEE_UPDATE_FAILED', 'Unable to update the employee record.', 500);
    }

    const branchName = (updatedEmployee as { branches?: { branch_name?: string } | null }).branches?.branch_name ?? branchRow.branch_name ?? null;

    return json({
      employee: {
        id: updatedEmployee.id,
        employee_name: updatedEmployee.employee_name,
        employee_code: updatedEmployee.employee_code,
        email: updatedEmployee.email ?? null,
        mobile: updatedEmployee.mobile ?? null,
        role: updatedEmployee.role,
        branch_id: updatedEmployee.branch_id,
        is_active: updatedEmployee.is_active,
        auth_user_id: updatedEmployee.auth_user_id,
        branch_name: branchName,
      },
    });
  }

  const employeeNameValue = employeeName;
  const employeeCodeValue = employeeCode;
  const roleValue = role;
  const temporaryPasswordValue = temporaryPassword;

  if (!employeeNameValue) return error('INVALID_INPUT', 'Employee name is required.', 400);
  if (!employeeCodeValue) return error('INVALID_INPUT', 'Employee code is required.', 400);
  if (!mobile) return error('INVALID_INPUT', 'Mobile number is required.', 400);
  if (!branchId) return error('INVALID_INPUT', 'Branch is required.', 400);
  if (!roleValue) return error('INVALID_INPUT', 'Role is required.', 400);
  if (!temporaryPasswordValue) return error('INVALID_INPUT', 'Temporary password is required.', 400);

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return error('INVALID_INPUT', 'Enter a valid email address.', 400);
  }

  if (!/^\d{10}$/.test(mobile)) {
    return error('INVALID_INPUT', 'Enter a valid 10-digit mobile number.', 400);
  }

  const passwordIssues = validatePassword(temporaryPasswordValue);
  if (passwordIssues.length > 0) {
    return error('WEAK_PASSWORD', `Temporary password must include ${passwordIssues.join(', ')}.`, 400);
  }

  if (!allowedRoles.includes(roleValue)) {
    return error('INVALID_ROLE', 'The selected role is not allowed for your account.', 403);
  }

  const branchResult = await resolveBranch();
  if (branchResult instanceof Response) return branchResult;

  const generatedUsername = generateUsername(employeeCodeValue);
  const internalAuthEmail = createInternalAuthEmail(mobile);
  if (!internalAuthEmail) {
    return error('INVALID_INPUT', 'Enter a valid 10-digit mobile number.', 400);
  }

  const { data: duplicateCode } = await adminClient
    .from('employees')
    .select('id')
    .eq('employee_code', employeeCodeValue)
    .maybeSingle();
  if (duplicateCode) {
    return error('DUPLICATE_EMPLOYEE_CODE', 'Employee code already exists.', 409);
  }

  const { data: duplicateEmail } = email
    ? await adminClient
        .from('employees')
        .select('id')
        .ilike('email', email)
        .maybeSingle()
    : { data: null };
  if (duplicateEmail) {
    return error('DUPLICATE_EMAIL', 'Email already exists.', 409);
  }

  const { data: duplicateMobile } = await adminClient
    .from('employees')
    .select('id')
    .eq('mobile', mobile)
    .maybeSingle();
  if (duplicateMobile) {
    return error('DUPLICATE_MOBILE', 'Mobile number already exists.', 409);
  }

  const { data: duplicateUsername } = await adminClient
    .from('employees')
    .select('id')
    .eq('username', generatedUsername)
    .maybeSingle();
  if (duplicateUsername) {
    return error('DUPLICATE_USERNAME', 'Generated username already exists.', 409);
  }

  const { data: createUserData, error: createUserError } = await adminClient.auth.admin.createUser({
    email: internalAuthEmail,
    password: temporaryPasswordValue,
    email_confirm: true,
  });

  if (createUserError || !createUserData.user) {
    const rawMessage = createUserError?.message ?? '';
    const loweredMessage = rawMessage.toLowerCase();

    if (
      loweredMessage.includes('password') ||
      loweredMessage.includes('weak') ||
      loweredMessage.includes('length') ||
      loweredMessage.includes('symbol') ||
      loweredMessage.includes('uppercase') ||
      loweredMessage.includes('lowercase') ||
      loweredMessage.includes('number')
    ) {
      return error('WEAK_PASSWORD', 'Temporary password does not meet the required complexity rules.', 400);
    }

    if (loweredMessage.includes('phone') || loweredMessage.includes('mobile')) {
      return error('DUPLICATE_MOBILE', 'An employee account already exists for this mobile number.', 409);
    }

    if (loweredMessage.includes('already') || loweredMessage.includes('duplicate') || loweredMessage.includes('exists')) {
      return error('DUPLICATE_EMAIL', 'An employee account already exists for this contact information.', 409);
    }

    return error('AUTH_CREATE_FAILED', 'Employee login account could not be created. Please try again.', 500);
  }

  const authUserId = createUserData.user.id;
  const { data: insertedEmployee, error: insertError } = await adminClient
    .from('employees')
    .insert({
      employee_code: employeeCodeValue,
      employee_name: employeeNameValue,
      username: generatedUsername,
      auth_user_id: authUserId,
      mobile,
      email: email || null,
      role: roleValue,
      branch_id: branchId,
      is_active: isActive,
    })
    .select('id, employee_code, employee_name, email, mobile, role, branch_id, is_active, auth_user_id, branches(branch_name)')
    .single();

  if (insertError || !insertedEmployee) {
    console.error('[create-employee-user] employee insert failed', {
      authUserId,
      employeeCode: employeeCodeValue,
      role: roleValue,
      branchId,
      errorCode: insertError?.code ?? null,
      errorMessage: insertError?.message ?? null,
    });
    const { error: rollbackError } = await adminClient.auth.admin.deleteUser(authUserId);
    if (rollbackError) {
      console.error('[create-employee-user] rollback delete failed', {
        authUserId,
        errorCode: rollbackError.code ?? null,
        errorMessage: rollbackError.message ?? null,
      });
    }
    return error('EMPLOYEE_INSERT_FAILED', 'Unable to create the employee record.', 500);
  }

  const branchName = (insertedEmployee as { branches?: { branch_name?: string } | null }).branches?.branch_name ?? null;

  return json({
    employee: {
      id: insertedEmployee.id,
      employee_name: insertedEmployee.employee_name,
      employee_code: insertedEmployee.employee_code,
      email: insertedEmployee.email ?? null,
      mobile: insertedEmployee.mobile ?? null,
      role: insertedEmployee.role,
      branch_id: insertedEmployee.branch_id,
      is_active: insertedEmployee.is_active,
      auth_user_id: insertedEmployee.auth_user_id,
      branch_name: branchName,
    },
  });
});
