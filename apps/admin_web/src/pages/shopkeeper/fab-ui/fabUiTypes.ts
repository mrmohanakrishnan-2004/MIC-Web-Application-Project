export type FabSearchMode = 'mobile' | 'name' | 'customerId';
export type FabDeliveryType = 'customer_pickup' | 'home_delivery';
export type FabPriority = 'normal' | 'urgent';
export type FabServiceGroupStatus = 'draft' | 'saved' | 'editing';

export type FabCustomer = {
  id: string;
  customerId: string;
  name: string;
  mobile: string;
  alternateMobile: string;
  address: string;
  notes: string;
};

export type FabService = {
  id: string;
  label: string;
};

export type FabGarmentCategory = 'Men' | 'Women' | 'Kids' | 'Household';
export type FabCustomCategory = FabGarmentCategory | 'Other';

export type FabGarment = {
  id: string;
  category: FabGarmentCategory;
  name: string;
  icon: string;
  prices: Record<string, number>;
};

export type FabCartItem = {
  key: string;
  garmentId: string;
  garmentName: string;
  category: FabCustomCategory;
  serviceId: string;
  serviceLabel: string;
  quantity: number;
  defaultUnitPrice: number;
  unitPrice: number;
  isPriceOverridden?: boolean;
  requiresPriceEdit?: boolean;
  priceUnavailable?: boolean;
  stainCount?: number;
  isCustom?: boolean;
  noPrint?: boolean;
  noCount?: boolean;
};

export type FabOrderSummary = {
  pieces: number;
  subtotal: number;
  expressSurcharge: number;
  grandTotal: number;
};

export type FabServiceGroup = {
  id: string;
  serviceOrderId: string;
  serviceId: string;
  serviceName: string;
  bagCount: number;
  items: FabCartItem[];
  status: FabServiceGroupStatus;
};

export type FabServiceGroupTab = {
  id: string;
  serviceOrderId: string;
  label: string;
  pieces: number;
  status: FabServiceGroupStatus;
  bagLabel: string;
  bagCount: number;
  totalStains?: number;
};
