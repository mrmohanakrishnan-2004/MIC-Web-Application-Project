import { supabase } from '../lib/supabase';

export type EmployeeMobileLoginResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number | null;
  token_type?: string | null;
};

export async function signInEmployeeWithMobile(mobile: string, password: string) {
  const { data, error } = await supabase.functions.invoke<EmployeeMobileLoginResponse>('employee-mobile-login', {
    body: {
      mobile,
      password,
    },
  });

  if (error) {
    throw new Error('Incorrect mobile number or password.');
  }

  if (!data?.access_token || !data?.refresh_token) {
    throw new Error('Incorrect mobile number or password.');
  }

  const { error: sessionError } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  });

  if (sessionError) {
    throw new Error('Incorrect mobile number or password.');
  }
}
