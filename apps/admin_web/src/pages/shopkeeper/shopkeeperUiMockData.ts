import type { GarmentOption, ServiceOption } from '../../types/order';

export const shopkeeperUiMockServices: ServiceOption[] = [
  { id: 'svc-dry-clean', service_code: 'DRY', service_name: 'Dry Clean' },
  { id: 'svc-ironing', service_code: 'IRN', service_name: 'Ironing' },
  { id: 'svc-wash-iron', service_code: 'WIR', service_name: 'Wash & Iron' },
  { id: 'svc-steam', service_code: 'STM', service_name: 'Steam Iron' },
  { id: 'svc-prepleat', service_code: 'PPL', service_name: 'Pre-Pleating' },
  { id: 'svc-roll', service_code: 'RPL', service_name: 'Roll Polishing' },
];

export const shopkeeperUiMockGarments: GarmentOption[] = [
  { id: 'garment-shirt', item_code: 'M-SHIRT', item_name: 'Shirt', category: 'men', display_order: 1 },
  { id: 'garment-pant', item_code: 'M-PANT', item_name: 'Pant', category: 'men', display_order: 2 },
  { id: 'garment-jeans', item_code: 'M-JEANS', item_name: 'Jeans', category: 'men', display_order: 3 },
  { id: 'garment-saree', item_code: 'W-SAREE', item_name: 'Saree', category: 'women', display_order: 4 },
  { id: 'garment-skirt', item_code: 'W-SKIRT', item_name: 'Skirt', category: 'women', display_order: 5 },
  { id: 'garment-kids-shirt', item_code: 'K-SHIRT', item_name: 'Kids Shirt', category: 'kids', display_order: 6 },
  { id: 'garment-bedsheet', item_code: 'H-BS', item_name: 'Bedsheet', category: 'household', display_order: 7 },
  { id: 'garment-blanket', item_code: 'H-BL', item_name: 'Blanket', category: 'household', display_order: 8 },
];
