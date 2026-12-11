
import { supabase } from '../lib/supabase';
import type { CustomerRegistrationInput, CustomerRegistrationResult, CustomerSearchFilters, CustomerSearchResult, CustomerUpdateInput, CustomerUpdateResult, ShopkeeperCustomerSummary } from '../types/customer';

export const normalizeMobile = (value: string) => {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 13 && digits.startsWith('091')) return digits.slice(3);
  return digits;
};

const toCustomerSearchResult = (row: Record<string, unknown>): CustomerSearchResult => ({
  id: String(row.id ?? ''),
  customer_code: String(row.customer_code ?? row.customer_id ?? ''),
  customer_name: String(row.customer_name ?? row.name ?? ''),
  mobile: String(row.mobile ?? row.normalized_mobile ?? ''),
  alternate_mobile: row.alternate_mobile == null ? null : String(row.alternate_mobile),
  email: row.email == null ? null : String(row.email),
  address_line1: row.address_line1 == null ? null : String(row.address_line1),
  address_line2: row.address_line2 == null ? null : String(row.address_line2),
  area: row.area == null ? null : String(row.area),
  city: row.city == null ? null : String(row.city),
  state: row.state == null ? null : String(row.state),
  postal_code: row.postal_code == null ? null : String(row.postal_code),
  landmark: row.landmark == null ? null : String(row.landmark),
  notes: row.notes == null ? null : String(row.notes),
  branch_id: row.branch_id == null ? null : String(row.branch_id),
  created_at: row.created_at == null ? '' : String(row.created_at),
  updated_at: row.updated_at == null ? '' : String(row.updated_at),
  address_summary: row.address_summary == null ? null : String(row.address_summary),
  last_visit_at: row.last_visit_at == null ? null : String(row.last_visit_at),
  total_orders: Number(row.total_orders ?? 0),
  pending_balance: Number(row.pending_balance ?? 0),
});

export const searchCustomers = async (filters: CustomerSearchFilters): Promise<CustomerSearchResult[]> => {
  const { mobile, customerCode, customerName } = filters;
  const { data, error } = await supabase.rpc('search_shopkeeper_customers', {
    p_mobile: mobile ?? null,
    p_customer_code: customerCode ?? null,
    p_customer_name: customerName ?? null,
  });
  if (error) throw error;
  return ((data ?? []) as Array<Record<string, unknown>>).map(toCustomerSearchResult);
};

export const searchCustomerByMobile = (mobile: string) => searchCustomers({ mobile });
export const searchCustomerByCode = (customerCode: string) => searchCustomers({ customerCode });

export const registerCustomer = async (input: CustomerRegistrationInput): Promise<CustomerRegistrationResult> => {
  const { data, error } = await supabase.rpc('register_shopkeeper_customer', {
    p_customer_name: input.customerName,
    p_mobile: input.mobile,
    p_alternate_mobile: input.alternateMobile ?? null,
    p_email: input.email ?? null,
    p_address_line_1: input.addressLine1 ?? null,
    p_address_line_2: input.addressLine2 ?? null,
    p_area: input.area ?? null,
    p_city: input.city ?? null,
    p_state: input.state ?? null,
    p_postal_code: input.postalCode ?? null,
    p_landmark: input.landmark ?? null,
    p_notes: input.notes ?? null,
  });
  if (error) throw error;
  return data as CustomerRegistrationResult;
};

export const updateCustomer = async (input: CustomerUpdateInput): Promise<CustomerUpdateResult> => {
  const { data, error } = await supabase.rpc('update_shopkeeper_customer', {
    p_customer_id: input.customerId,
    p_customer_name: input.customerName,
    p_mobile: input.mobile,
  });
  if (error) throw error;
  if (!data) throw new Error('Customer update did not return a customer');
  return data as CustomerUpdateResult;
};

export const fetchShopkeeperCustomerSummary = async (): Promise<ShopkeeperCustomerSummary> => {
  const fallback = {
    customersRegisteredToday: 0,
    returningCustomersToday: 0,
    ordersCreatedToday: 0,
    pendingCustomerPickups: 0,
    pendingPayments: 0,
    expressOrdersToday: 0,
  };

  const today = new Date().toISOString().slice(0, 10);

  const { data, error } = await supabase.rpc('get_shopkeeper_customer_count', {
    p_from: `${today}T00:00:00Z`,
  });

  if (error) throw error;

  const customersRegisteredToday = Number(data ?? 0);

  return {
    ...fallback,
    customersRegisteredToday: customersRegisteredToday ?? 0,
  };
};
