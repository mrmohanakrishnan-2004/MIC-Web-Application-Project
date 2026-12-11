import type { FabCustomer, FabGarment, FabService } from './fabUiTypes';

type PriceMap = Record<string, number>;

export const fabUiBranch = 'T-Nagar';
export const fabUiOrderId = 'Select a service';

export const fabUiCustomer: FabCustomer = {
  id: 'cust-1',
  customerId: 'CUS-000125',
  name: 'Ravi Kumar',
  mobile: '9876543210',
  alternateMobile: '9876543211',
  address: 'T-Nagar, Chennai',
  notes: 'Prefer evening delivery',
};

export const fabUiServices: FabService[] = [
  { id: 'svc-ironing', label: 'Ironing' },
  { id: 'svc-washing', label: 'Washing' },
  { id: 'svc-wash-iron', label: 'Wash & Iron' },
  { id: 'svc-dry-clean', label: 'Dry Cleaning' },
  { id: 'svc-steam', label: 'Steam Ironing' },
  { id: 'svc-saree-pre', label: 'Prepleating' },
  { id: 'svc-stain-removal', label: 'Stain Removal' },
];

const priced = (base: number, services: string[]): PriceMap => {
  const prices: PriceMap = {};
  services.forEach((serviceId) => {
    if (serviceId === 'svc-ironing') prices[serviceId] = Math.max(20, Math.round(base * 0.35));
    if (serviceId === 'svc-washing') prices[serviceId] = Math.max(30, Math.round(base * 0.55));
    if (serviceId === 'svc-wash-iron') prices[serviceId] = Math.max(40, Math.round(base * 0.7));
    if (serviceId === 'svc-dry-clean') prices[serviceId] = base;
    if (serviceId === 'svc-steam') prices[serviceId] = Math.max(25, Math.round(base * 0.45));
    if (serviceId === 'svc-saree-pre') prices[serviceId] = base;
    if (serviceId === 'svc-stain-removal') prices[serviceId] = Math.max(45, Math.round(base * 1.8));
  });
  return prices;
};

const clothing = ['svc-ironing', 'svc-washing', 'svc-wash-iron', 'svc-dry-clean', 'svc-steam', 'svc-stain-removal'];
const premium = ['svc-ironing', 'svc-dry-clean', 'svc-steam', 'svc-stain-removal'];
const household = ['svc-washing', 'svc-wash-iron', 'svc-dry-clean', 'svc-stain-removal'];
const sareeServices = ['svc-ironing', 'svc-wash-iron', 'svc-dry-clean', 'svc-steam', 'svc-saree-pre', 'svc-stain-removal'];

export const fabUiGarments: FabGarment[] = [
  { id: 'men-shirt', category: 'Men', name: 'Shirt', icon: '', prices: priced(70, clothing) },
  { id: 'men-pant', category: 'Men', name: 'Pant', icon: '', prices: priced(70, clothing) },
  { id: 'men-jeans', category: 'Men', name: 'Jeans', icon: '', prices: priced(100, clothing) },
  { id: 'men-t-shirt', category: 'Men', name: 'T-Shirt', icon: '', prices: priced(70, clothing) },
  { id: 'men-shorts', category: 'Men', name: 'Shorts', icon: '', prices: priced(70, clothing) },
  { id: 'men-trousers', category: 'Men', name: 'Trousers', icon: '', prices: priced(70, clothing) },
  { id: 'men-vesti', category: 'Men', name: 'Vesti', icon: '', prices: priced(100, clothing) },
  { id: 'men-pattu-vesti', category: 'Men', name: 'Pattu Vesti', icon: '', prices: priced(150, premium) },
  { id: 'men-angostharam', category: 'Men', name: 'Angostharam', icon: '', prices: priced(60, clothing) },
  { id: 'men-kurtha', category: 'Men', name: 'Kurtha', icon: '', prices: priced(85, clothing) },
  { id: 'men-lungi', category: 'Men', name: 'Lungi', icon: '', prices: priced(80, clothing) },
  { id: 'men-waist-coat', category: 'Men', name: 'Waist Coat', icon: '', prices: priced(150, premium) },
  { id: 'men-coat', category: 'Men', name: 'Coat', icon: '', prices: priced(250, premium) },
  { id: 'men-jacket', category: 'Men', name: 'Jacket', icon: '', prices: priced(150, premium) },
  { id: 'men-sherwani', category: 'Men', name: 'Sherwani', icon: '', prices: priced(150, premium) },
  { id: 'men-safari', category: 'Men', name: 'Safari', icon: '', prices: priced(150, premium) },
  { id: 'men-tracks', category: 'Men', name: 'Tracks', icon: '', prices: priced(70, clothing) },
  { id: 'men-jerkin', category: 'Men', name: 'Jerkin', icon: '', prices: priced(350, premium) },
  { id: 'men-inner-wears', category: 'Men', name: 'Inner Wears', icon: '', prices: priced(30, ['svc-washing', 'svc-dry-clean']) },

  { id: 'women-tops', category: 'Women', name: 'Tops', icon: '', prices: priced(70, clothing) },
  { id: 'women-t-shirt', category: 'Women', name: 'T-Shirt', icon: '', prices: priced(70, clothing) },
  { id: 'women-pant', category: 'Women', name: 'Pant', icon: '', prices: priced(100, clothing) },
  { id: 'women-jeans', category: 'Women', name: 'Jeans', icon: '', prices: priced(100, clothing) },
  { id: 'women-shorts', category: 'Women', name: 'Shorts', icon: '', prices: priced(70, clothing) },
  { id: 'women-pyjama', category: 'Women', name: 'Pyjama', icon: '', prices: priced(70, clothing) },
  { id: 'women-kurthi', category: 'Women', name: 'Kurthi', icon: '', prices: priced(100, clothing) },
  { id: 'women-salwar-top', category: 'Women', name: 'Salwar Top', icon: '', prices: priced(70, clothing) },
  { id: 'women-salwar-bottom', category: 'Women', name: 'Salwar Bottom', icon: '', prices: priced(70, clothing) },
  { id: 'women-leggings', category: 'Women', name: 'Leggings', icon: '', prices: priced(70, clothing) },
  { id: 'women-dupatta', category: 'Women', name: 'Dupatta', icon: '', prices: priced(50, clothing) },
  { id: 'women-track-pant', category: 'Women', name: 'Track Pant', icon: '', prices: priced(70, clothing) },
  { id: 'women-skirt', category: 'Women', name: 'Skirt', icon: '', prices: priced(100, clothing) },
  { id: 'women-saree', category: 'Women', name: 'Saree', icon: '', prices: priced(250, sareeServices) },
  { id: 'women-silk-saree', category: 'Women', name: 'Silk Saree', icon: '', prices: priced(250, sareeServices) },
  { id: 'women-blouse', category: 'Women', name: 'Blouse', icon: '', prices: priced(40, clothing) },
  { id: 'women-gown', category: 'Women', name: 'Gown', icon: '', prices: priced(250, premium) },
  { id: 'women-long-tops', category: 'Women', name: 'Long Tops', icon: '', prices: priced(150, clothing) },
  { id: 'women-gagra-choli', category: 'Women', name: 'Gagra Choli', icon: '', prices: priced(250, premium) },
  { id: 'women-saree-starch', category: 'Women', name: 'Saree Starch', icon: '', prices: priced(80, ['svc-ironing', 'svc-wash-iron', 'svc-dry-clean']) },
  { id: 'women-saree-roll-polish', category: 'Women', name: 'Saree Roll Polish', icon: '', prices: priced(80, ['svc-saree-pre', 'svc-dry-clean']) },
  { id: 'women-inner-wears', category: 'Women', name: 'Inner Wears', icon: '', prices: priced(30, ['svc-washing', 'svc-dry-clean']) },

  { id: 'kids-pant', category: 'Kids', name: 'Pant', icon: '', prices: priced(60, clothing) },
  { id: 'kids-shirt', category: 'Kids', name: 'Shirt', icon: '', prices: priced(60, clothing) },
  { id: 'kids-shorts', category: 'Kids', name: 'Shorts', icon: '', prices: priced(60, clothing) },
  { id: 'kids-jeans', category: 'Kids', name: 'Jeans', icon: '', prices: priced(60, clothing) },
  { id: 'kids-t-shirts', category: 'Kids', name: 'T-Shirts', icon: '', prices: priced(60, clothing) },
  { id: 'kids-waist-coat', category: 'Kids', name: 'Waist Coat', icon: '', prices: priced(100, premium) },
  { id: 'kids-skirt', category: 'Kids', name: 'Skirt', icon: '', prices: priced(80, clothing) },
  { id: 'kids-coat', category: 'Kids', name: 'Coat', icon: '', prices: priced(150, premium) },
  { id: 'kids-jacket', category: 'Kids', name: 'Jacket', icon: '', prices: priced(100, premium) },
  { id: 'kids-dupatta', category: 'Kids', name: 'Dupatta', icon: '', prices: priced(50, clothing) },
  { id: 'kids-frock', category: 'Kids', name: 'Frock', icon: '', prices: priced(150, clothing) },
  { id: 'kids-kurtha', category: 'Kids', name: 'Kurtha', icon: '', prices: priced(70, clothing) },
  { id: 'kids-tops', category: 'Kids', name: 'Tops', icon: '', prices: priced(50, clothing) },
  { id: 'kids-bottom', category: 'Kids', name: 'Bottom', icon: '', prices: priced(50, clothing) },

  { id: 'house-single-bedsheet', category: 'Household', name: 'Single Bedsheet', icon: '', prices: priced(150, household) },
  { id: 'house-double-bedsheet', category: 'Household', name: 'Double Bedsheet', icon: '', prices: priced(250, household) },
  { id: 'house-pillow-cover', category: 'Household', name: 'Pillow Cover', icon: '', prices: priced(30, household) },
  { id: 'house-cushion-cover', category: 'Household', name: 'Cushion Cover', icon: '', prices: priced(40, household) },
  { id: 'house-curtain', category: 'Household', name: 'Curtain', icon: '', prices: { ...priced(100, ['svc-washing']), 'svc-dry-clean': 0 } },
  { id: 'house-table-cloth', category: 'Household', name: 'Table Cloth', icon: '', prices: { ...priced(50, ['svc-washing', 'svc-wash-iron']), 'svc-dry-clean': 0 } },
  { id: 'house-bath-towel', category: 'Household', name: 'Bath Towel', icon: '', prices: { ...priced(50, ['svc-washing']), 'svc-dry-clean': 0 } },
  { id: 'house-turkey-towel', category: 'Household', name: 'Turkey Towel', icon: '', prices: { ...priced(70, ['svc-washing']), 'svc-dry-clean': 0 } },
  { id: 'house-floor-mat', category: 'Household', name: 'Floor Mat', icon: '', prices: { ...priced(80, ['svc-washing']), 'svc-dry-clean': 0 } },
  { id: 'house-single-quilt', category: 'Household', name: 'Single Quilt', icon: '', prices: priced(250, ['svc-washing', 'svc-dry-clean']) },
  { id: 'house-double-quilt', category: 'Household', name: 'Double Quilt', icon: '', prices: priced(400, ['svc-washing', 'svc-dry-clean']) },
  { id: 'house-kerchief', category: 'Household', name: 'Kerchief', icon: '', prices: { ...priced(20, ['svc-washing', 'svc-wash-iron']), 'svc-dry-clean': 0 } },
];
