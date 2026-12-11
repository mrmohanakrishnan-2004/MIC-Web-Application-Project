export type Customer = {
  id: string;
  customer_code: string;
  customer_name: string;
  mobile: string;
  alternate_mobile: string | null;
  email: string | null;
  address_line1: string | null;
  address_line2: string | null;
  area: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  landmark: string | null;
  notes: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
};

export type CustomerSearchFilters = {
  mobile?: string;
  customerCode?: string;
  customerName?: string;
};

export type CustomerSearchResult = Customer & {
  address_summary: string | null;
  last_visit_at: string | null;
  total_orders: number;
  pending_balance: number;
};

export type CustomerRegistrationInput = {
  customerName: string;
  mobile: string;
  alternateMobile?: string;
  email?: string;
  addressLine1?: string;
  addressLine2?: string;
  area?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  landmark?: string;
  notes?: string;
};

export type CustomerRegistrationResult = Customer;

export type CustomerUpdateInput = {
  customerId: string;
  customerName: string;
  mobile: string;
};

export type CustomerUpdateResult = Customer;

export type ShopkeeperCustomerSummary = {
  customersRegisteredToday: number;
  returningCustomersToday: number;
  ordersCreatedToday: number;
  pendingCustomerPickups: number;
  pendingPayments: number;
  expressOrdersToday: number;
};
