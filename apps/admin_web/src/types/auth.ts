import type { Session, User } from '@supabase/supabase-js';
export interface EmployeeProfile { id:string; auth_user_id:string; employee_code:string; employee_name:string; email:string|null; role:string; branch_id:string|null; branch_name:string|null; is_active:boolean }
export interface AuthContextValue { session:Session|null; user:User|null; employee:EmployeeProfile|null; isAuthenticated:boolean; isLoading:boolean; signIn:(identifier:string,password:string)=>Promise<void>; signOut:()=>Promise<void>; refreshEmployeeProfile:()=>Promise<void> }
