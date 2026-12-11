import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Snackbar, TextField, Typography } from '@mui/material';

import { useAuth } from '../../auth/AuthProvider';
import { useCustomerRegistration } from '../../hooks/useCustomerRegistration';
import { searchCustomerByCode, searchCustomerByMobile, searchCustomers } from '../../services/customerService';
import {
  addOrderItem,
  confirmOrderBatch,
  createOrderBatchDraft,
  fetchActiveServices,
  fetchBranchServicePrices,
  fetchGarmentsByCategory,
  removeOrderItem,
  updateOrderBatchDraft,
  updateOrderItem,
} from '../../services/orderService';
import type {
  BranchServicePrice,
  ConfirmOrderBatchResult,
  GarmentOption,
  OrderBatchDraftResult,
  OrderDeliveryType,
  OrderDraftItem,
  OrderItemMutationResult,
  ServiceOption,
} from '../../types/order';
import type { CustomerRegistrationInput, CustomerSearchResult } from '../../types/customer';
import { PaymentWorkflowDialog } from './payment/PaymentWorkflowDialog';
import type { ConfirmedOrderBatchResult } from './payment/paymentTypes';
import { FabCustomerToolbar } from './fab-ui/FabCustomerToolbar';
import { FabGarmentWorkspace } from './fab-ui/FabGarmentWorkspace';
import { FabNewCustomerDialog } from './fab-ui/FabNewCustomerDialog';
import { FabOrderCart } from './fab-ui/FabOrderCart';
import { FabServiceTabs } from './fab-ui/FabServiceTabs';
import { calculateCartTotals, calculateLineTotal, validatePriceDraft } from './fab-ui/cartPricing';
import type {
  FabCartItem,
  FabCustomer,
  FabCustomCategory,
  FabDeliveryType,
  FabGarment,
  FabGarmentCategory,
  FabSearchMode,
  FabService,
  FabServiceGroupStatus,
  FabServiceGroupTab,
} from './fab-ui/fabUiTypes';

type Category = GarmentOption['category'];
type ApprovedServiceKey = 'wash_iron' | 'ironing' | 'dry_cleaning' | 'saree_prepleating' | 'stain_removal';

type ApprovedServiceDescriptor = {
  key: ApprovedServiceKey;
  label: string;
  aliases: string[];
};

const approvedServiceDescriptors: ApprovedServiceDescriptor[] = [
  {
    key: 'wash_iron',
    label: 'Wash & Iron',
    aliases: ['Laundry + Ironing', 'LAUNDRY_IRON'],
  },
  {
    key: 'ironing',
    label: 'Ironing',
    aliases: ['Ironing', 'IRON'],
  },
  {
    key: 'dry_cleaning',
    label: 'Dry Cleaning',
    aliases: ['Dry Cleaning', 'DRY_CLEAN'],
  },
  {
    key: 'saree_prepleating',
    label: 'Saree Prepleating',
    aliases: ['Saree Pre-Pleating', 'SAREE_PREPLEAT'],
  },
  {
    key: 'stain_removal',
    label: 'Stain Removal',
    aliases: ['Spot Removal', 'SPOT_REMOVE'],
  },
];

const categoryLabels: Record<Category, FabGarmentCategory> = {
  men: 'Men',
  women: 'Women',
  kids: 'Kids',
  household: 'Household',
};

const defaultOrderDate = new Date().toISOString().slice(0, 10);
const makeTempId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

function normalizeServiceText(value: string) {
  return value.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
}

function getApprovedServiceMatches(availableServices: ServiceOption[]) {
  const usedIds = new Set<string>();
  const matched: Array<{ descriptor: ApprovedServiceDescriptor; service: ServiceOption }> = [];
  const missing: ApprovedServiceDescriptor[] = [];

  approvedServiceDescriptors.forEach((descriptor) => {
    const normalizedAliases = descriptor.aliases.map(normalizeServiceText);
    const service = availableServices.find((candidate) => {
      if (usedIds.has(candidate.id)) return false;
      const normalizedName = normalizeServiceText(candidate.service_name);
      const normalizedCode = normalizeServiceText(candidate.service_code);
      return normalizedAliases.includes(normalizedName) || normalizedAliases.includes(normalizedCode);
    });

    if (service) {
      usedIds.add(service.id);
      matched.push({ descriptor, service });
    } else {
      missing.push(descriptor);
    }
  });

  return { matched, missing };
}

function compactDate(value: string) {
  return value ? new Date(value).toLocaleDateString() : 'Not set';
}

function toNumber(value: number | string | null | undefined) {
  const next = Number(value ?? 0);
  return Number.isFinite(next) ? next : 0;
}

function normalizeItemText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function toFabCustomer(customer: CustomerSearchResult | null): FabCustomer | null {
  if (!customer) return null;
  return {
    id: customer.id,
    customerId: customer.customer_code,
    name: customer.customer_name,
    mobile: customer.mobile,
    alternateMobile: customer.alternate_mobile ?? '',
    address: [customer.address_line1, customer.address_line2, customer.area, customer.city].filter(Boolean).join(', '),
    notes: customer.notes ?? '',
  };
}

function toConfirmedBatchResult(result: ConfirmOrderBatchResult): ConfirmedOrderBatchResult {
  return {
    orderBatchId: result.batch_id,
    orderBatchNumber: null,
    batch_status: result.batch_status,
    confirmed_at: result.confirmed_at,
    customer_id: result.customer_id,
    branch_id: result.branch_id,
    total_operational_orders: result.total_operational_orders,
    total_pieces: result.total_pieces,
    base_subtotal: result.base_subtotal,
    express_charge_total: result.express_charge_total,
    grand_total: result.grand_total,
    child_orders: result.child_orders,
  };
}

export default function NewOrderPage() {
  const { employee } = useAuth();
  const registration = useCustomerRegistration();
  const searchRequestId = useRef(0);
  const searchTimer = useRef<number | null>(null);

  const [services, setServices] = useState<ServiceOption[]>([]);
  const [garments, setGarments] = useState<GarmentOption[]>([]);
  const [prices, setPrices] = useState<BranchServicePrice[]>([]);

  const [searchMode, setSearchMode] = useState<FabSearchMode>('mobile');
  const [searchValue, setSearchValue] = useState('');
  const [searchResults, setSearchResults] = useState<CustomerSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchCompleted, setSearchCompleted] = useState(false);
  const [searchError, setSearchError] = useState('');

  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSearchResult | null>(null);
  const [activeBatch, setActiveBatch] = useState<OrderBatchDraftResult | null>(null);
  const [displayOrderNumber, setDisplayOrderNumber] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [items, setItems] = useState<OrderDraftItem[]>([]);
  const [deliveryType, setDeliveryType] = useState<OrderDeliveryType>('customer_pickup');
  const [isExpressDelivery, setIsExpressDelivery] = useState(false);
  const [orderDate, setOrderDate] = useState(defaultOrderDate);
  const [expectedDeliveryAt, setExpectedDeliveryAt] = useState('');
  const [expectedDeliveryTime] = useState('');
  const [notes, setNotes] = useState('');

  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<FabCustomCategory>('Other');
  const [customQuantity, setCustomQuantity] = useState('1');
  const [customRate, setCustomRate] = useState('');
  const [customNoPrint, setCustomNoPrint] = useState(false);
  const [customNoCount, setCustomNoCount] = useState(false);
  const [customError, setCustomError] = useState('');

  const [saving, setSaving] = useState(false);
  const [startingOrder, setStartingOrder] = useState(false);
  const [cartMutating, setCartMutating] = useState(false);
  const [orderLocked, setOrderLocked] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [confirmedBatch, setConfirmedBatch] = useState<ConfirmedOrderBatchResult | null>(null);
  const [snack, setSnack] = useState('');
  const [error, setError] = useState('');
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [customerForm, setCustomerForm] = useState<CustomerRegistrationInput>({ customerName: '', mobile: '' });
  const [customerFormError, setCustomerFormError] = useState('');
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [activeCartItemKey, setActiveCartItemKey] = useState<string | null>(null);
  const [manualPriceGarment, setManualPriceGarment] = useState<FabGarment | null>(null);
  const [manualPriceValue, setManualPriceValue] = useState('');
  const [manualStainCount, setManualStainCount] = useState('1');
  const [manualPriceNote, setManualPriceNote] = useState('');
  const [manualPriceError, setManualPriceError] = useState('');
  const [serviceTabsUnlocked, setServiceTabsUnlocked] = useState(false);

  const branchName = employee?.branch_name ?? 'Assigned branch';
  const branchId = employee?.branch_id ?? '';
  const currentOrderId = displayOrderNumber || activeBatch?.batch_number || (selectedCustomer ? 'Select a service' : 'Select customer');
  const selectedFabCustomer = useMemo(() => toFabCustomer(selectedCustomer), [selectedCustomer]);

  useEffect(() => {
    void fetchActiveServices().then(setServices).catch((err) => setError((err as { message?: string }).message ?? 'Unable to load services'));
    void fetchGarmentsByCategory().then(setGarments).catch((err) => setError((err as { message?: string }).message ?? 'Unable to load garments'));
  }, []);

  useEffect(() => {
    if (!branchId) return;
    void fetchBranchServicePrices(branchId).then(setPrices).catch((err) => setError((err as { message?: string }).message ?? 'Unable to load prices'));
  }, [branchId]);

  const approvedServiceMatch = useMemo(() => getApprovedServiceMatches(services), [services]);
  const approvedServices = useMemo(() => approvedServiceMatch.matched.map(({ service }) => service), [approvedServiceMatch]);
  const missingApprovedServices = useMemo(() => approvedServiceMatch.missing.map((descriptor) => descriptor.label), [approvedServiceMatch]);
  const approvedServiceLabelById = useMemo(() => {
    const labels: Record<string, string> = {};
    approvedServiceMatch.matched.forEach(({ descriptor, service }) => {
      labels[service.id] = descriptor.label;
    });
    return labels;
  }, [approvedServiceMatch]);

  const approvedServiceKeyById = useMemo(() => {
    const keys: Record<string, ApprovedServiceKey> = {};
    approvedServiceMatch.matched.forEach(({ descriptor, service }) => {
      keys[service.id] = descriptor.key;
    });
    return keys;
  }, [approvedServiceMatch]);

  useEffect(() => {
    if (selectedServiceId && approvedServices.length > 0 && !approvedServices.some((service) => service.id === selectedServiceId)) {
      setSelectedServiceId('');
    }
  }, [approvedServices, selectedServiceId]);

  const fabServices = useMemo<FabService[]>(
    () => approvedServices.map((service) => ({ id: service.id, label: approvedServiceLabelById[service.id] ?? service.service_name })),
    [approvedServiceLabelById, approvedServices],
  );

  const priceLookup = useMemo(() => {
    const map: Record<string, number> = {};
    prices.forEach((price) => {
      map[`${price.garment_item_id}:${price.service_id}`] = Number(price.price);
    });
    return map;
  }, [prices]);

  const garmentsByCategory = useMemo<Record<FabGarmentCategory, FabGarment[]>>(() => {
    const grouped: Record<FabGarmentCategory, FabGarment[]> = { Men: [], Women: [], Kids: [], Household: [] };
    garments.forEach((garment) => {
      grouped[categoryLabels[garment.category]].push({
        id: garment.id,
        category: categoryLabels[garment.category],
        name: garment.item_name,
        icon: '',
        prices: approvedServices.reduce<Record<string, number>>((servicePrices, service) => {
          const price = priceLookup[`${garment.id}:${service.id}`];
          if (price !== undefined) servicePrices[service.id] = price;
          return servicePrices;
        }, {}),
      });
    });
    return grouped;
  }, [approvedServices, garments, priceLookup]);

  const quantityLookup = useMemo(() => {
    const lookup: Record<string, number> = {};
    items.forEach((item) => {
      if (item.garment_item_id) lookup[`${item.garment_item_id}:${item.service_id}`] = item.quantity;
    });
    return lookup;
  }, [items]);

  const cartItems = useMemo<FabCartItem[]>(
    () =>
      items.map((item) => ({
        key: item.tempId,
        garmentId: item.garment_item_id ?? item.tempId,
        garmentName: item.garment_name,
        category: customCategory,
        serviceId: item.service_id,
        serviceLabel: item.service_name,
        quantity: item.quantity,
        defaultUnitPrice: item.unit_price,
        unitPrice: item.unit_price,
        isCustom: item.is_custom,
        isPriceOverridden: item.is_price_overridden,
        noPrint: false,
        noCount: false,
      })),
    [customCategory, items],
  );

  const serviceTabs = useMemo<FabServiceGroupTab[]>(() => {
    const ids = Array.from(new Set([selectedServiceId, ...items.map((item) => item.service_id)].filter(Boolean)));
    return ids.map((serviceId, index) => {
      const service = approvedServices.find((candidate) => candidate.id === serviceId);
      const groupItems = items.filter((item) => item.service_id === serviceId);
      const orderNumber = groupItems[0]?.order_number ?? currentOrderId;
      const serviceLabel = service ? (approvedServiceLabelById[service.id] ?? service.service_name) : 'Service';
      return {
        id: serviceId,
        serviceOrderId: orderNumber,
        label: serviceLabel,
        pieces: groupItems.reduce((sum, item) => sum + item.quantity, 0),
        status: orderLocked ? 'saved' : 'editing',
        bagLabel: `${orderNumber} · ${serviceLabel} · Bag ${index + 1}`,
        bagCount: 1,
      };
    });
  }, [approvedServiceLabelById, approvedServices, currentOrderId, items, orderLocked, selectedServiceId]);

  const activeItems = useMemo(() => cartItems.filter((item) => item.serviceId === selectedServiceId), [cartItems, selectedServiceId]);
  const selectedService = approvedServices.find((service) => service.id === selectedServiceId);
  const selectedServiceKey = selectedServiceId ? approvedServiceKeyById[selectedServiceId] : undefined;
  const activeServiceName = selectedService ? (approvedServiceLabelById[selectedService.id] ?? selectedService.service_name) : 'Select a service';
  const orderTotals = useMemo(() => {
    return calculateCartTotals(items.map((item) => ({ quantity: item.quantity, unitPrice: item.unit_price })), isExpressDelivery);
  }, [isExpressDelivery, items]);
  const { pieces: totalPieces, subtotal, expressSurcharge, grandTotal } = orderTotals;
  const activeGroupTotals = useMemo(() => ({
    pieces: activeItems.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: activeItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  }), [activeItems]);
  const activeGroupPieces = activeGroupTotals.pieces;
  const activeGroupSubtotal = activeGroupTotals.subtotal;
  const activeGroupShowsStains = activeServiceName.toLowerCase().includes('stain');
  const isStainRemovalService = selectedServiceKey === 'stain_removal';
  const isSareePrepleatingService = selectedServiceKey === 'saree_prepleating';
  const selectedServiceConfiguredPriceCount = selectedServiceId
    ? prices.filter((price) => price.service_id === selectedServiceId).length
    : 0;
  const cartSummary = useMemo(() => ({ pieces: totalPieces, subtotal, expressSurcharge, grandTotal }), [expressSurcharge, grandTotal, subtotal, totalPieces]);

  const visibleGarmentsByCategory = useMemo<Record<FabGarmentCategory, FabGarment[]>>(() => {
    if (!isSareePrepleatingService) return garmentsByCategory;
    const womenGarments = garmentsByCategory.Women ?? [];
    const saree = womenGarments.find((garment) => normalizeItemText(garment.name) === 'saree');
    const halfSaree = womenGarments.find((garment) => normalizeItemText(garment.name) === 'halfsaree');
    return {
      Men: [],
      Women: [
        ...(saree ? [{ ...saree, name: 'Saree' }] : []),
        ...(halfSaree ? [{ ...halfSaree, name: 'Half Saree' }] : []),
      ],
      Kids: [],
      Household: [],
    };
  }, [garmentsByCategory, isSareePrepleatingService]);

  const resetWorkflow = () => {
    setSelectedCustomer(null);
    setActiveBatch(null);
    setDisplayOrderNumber('');
    setItems([]);
    setSelectedServiceId('');
    setDeliveryType('customer_pickup');
    setIsExpressDelivery(false);
    setOrderDate(defaultOrderDate);
    setExpectedDeliveryAt('');
    setNotes('');
    setSearchValue('');
    setSearchResults([]);
    setSearchCompleted(false);
    setSearchLoading(false);
    setSearchError('');
    setOrderLocked(false);
    setPaymentOpen(false);
    setConfirmedBatch(null);
    setEditingPriceKey(null);
    setActiveCartItemKey(null);
    setManualPriceGarment(null);
    setManualPriceValue('');
    setManualStainCount('1');
    setManualPriceNote('');
    setManualPriceError('');
    setServiceTabsUnlocked(false);
    setError('');
  };

  const selectServiceForEditing = (serviceId: string) => {
    if (!serviceTabsUnlocked && selectedServiceId && serviceId !== selectedServiceId) {
      setError('Click Add Another Service before choosing a different service.');
      return;
    }
    setSelectedServiceId(serviceId);
    setServiceTabsUnlocked(false);
    setError('');
  };

  const runSearch = async (mode: FabSearchMode, value: string, force = false) => {
    const q = value.trim();
    if (!q) {
      setSearchResults([]);
      setSearchCompleted(false);
      return;
    }

    const requestId = ++searchRequestId.current;
    setSearchLoading(true);
    setSearchError('');

    try {
      let results: CustomerSearchResult[] = [];
      if (mode === 'mobile') {
        const digits = q.replace(/\D/g, '');
        if (digits.length !== 10) return;
        results = await searchCustomerByMobile(digits);
      } else if (mode === 'name') {
        if (q.length < 2) return;
        results = await searchCustomers({ customerName: q });
      } else {
        if (!force && q.length < 3) return;
        results = await searchCustomerByCode(q);
      }

      if (requestId === searchRequestId.current) {
        setSearchResults(results);
        setSearchCompleted(true);
      }
    } catch (err) {
      if (requestId === searchRequestId.current) {
        setSearchError((err as { message?: string }).message ?? 'Unable to search customers');
        setSearchCompleted(true);
      }
    } finally {
      if (requestId === searchRequestId.current) setSearchLoading(false);
    }
  };

  useEffect(() => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    if (searchMode === 'mobile') {
      const digits = searchValue.replace(/\D/g, '').slice(0, 10);
      if (digits !== searchValue) setSearchValue(digits);
      if (digits.length === 10) void runSearch('mobile', digits);
      else {
        setSearchResults([]);
        setSearchCompleted(false);
      }
      return;
    }
    if (searchMode === 'name') {
      if (searchValue.trim().length < 2) {
        setSearchResults([]);
        setSearchCompleted(false);
        return;
      }
      searchTimer.current = window.setTimeout(() => void runSearch('name', searchValue), 300);
    }
  }, [searchMode, searchValue]);

  useEffect(() => () => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
  }, []);

  const selectCustomer = async (customer: CustomerSearchResult) => {
    setSelectedCustomer(customer);
    setSearchResults([]);
    setSearchCompleted(false);
    setError('');
    setOrderLocked(false);
    setPaymentOpen(false);
    setConfirmedBatch(null);
    setStartingOrder(true);
    try {
      const result = await createOrderBatchDraft({
        customerId: customer.id,
        sourceType: 'walk_in',
        deliveryType,
        priority: 'normal',
        expectedDeliveryAt: expectedDeliveryAt || undefined,
        expectedDeliveryTime: expectedDeliveryTime || undefined,
        isExpress: isExpressDelivery,
        stainCount: 0,
        notes: notes || undefined,
      });
      setActiveBatch(result);
      setDisplayOrderNumber(result.batch_number ?? '');
      setSnack('Order batch started.');
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to start order');
    } finally {
      setStartingOrder(false);
    }
  };

  const applyMutationTotals = useCallback((result: OrderItemMutationResult) => {
    if (result.order_number) setDisplayOrderNumber(result.order_number);
    setActiveBatch((current) =>
      current
        ? {
            ...current,
            total_pieces: result.batch_total_pieces ?? result.remaining_pieces ?? current.total_pieces,
            base_subtotal: result.batch_base_subtotal ?? current.base_subtotal,
            express_charge_total: result.batch_express_charge_total ?? current.express_charge_total,
            grand_total: result.batch_grand_total ?? result.batch_total ?? current.grand_total,
          }
        : current,
    );
  }, []);

  const changeItemQuantity = useCallback(async (key: string, delta: number) => {
    const item = items.find((line) => line.tempId === key);
    if (!item || !item.order_item_id || orderLocked || cartMutating) return;
    const quantity = item.quantity + delta;
    const previousItems = items;
    const previousActiveCartItemKey = activeCartItemKey;

    if (quantity <= 0) {
      setItems((current) => current.filter((line) => line.tempId !== key));
      if (activeCartItemKey === key) setActiveCartItemKey(null);
    } else {
      setItems((current) => current.map((line) => (line.tempId === key ? { ...line, quantity, line_total: calculateLineTotal(line.unit_price, quantity) } : line)));
      setActiveCartItemKey(key);
    }

    setCartMutating(true);
    setError('');
    try {
      if (quantity <= 0) {
        const result = await removeOrderItem(item.order_item_id);
        applyMutationTotals(result);
      } else {
        const result = await updateOrderItem({ orderItemId: item.order_item_id, quantity });
        applyMutationTotals(result);
      }
    } catch (err) {
      setItems(previousItems);
      setActiveCartItemKey(previousActiveCartItemKey);
      setError((err as { message?: string }).message ?? 'Unable to update item');
    } finally {
      setCartMutating(false);
    }
  }, [activeCartItemKey, applyMutationTotals, cartMutating, items, orderLocked]);

  const handleDeliveryTypeChange = async (value: FabDeliveryType) => {
    setDeliveryType(value);
    if (!activeBatch || orderLocked) return;
    try {
      const draft = await updateOrderBatchDraft(activeBatch.id, {
        sourceType: 'walk_in',
        deliveryType: value,
        expectedDeliveryAt: expectedDeliveryAt || undefined,
        expectedDeliveryTime: expectedDeliveryTime || undefined,
        isExpress: isExpressDelivery,
        notes: notes || undefined,
      });
      setActiveBatch(draft);
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to update delivery type');
    }
  };

  const handleExpressDeliveryChange = async (value: boolean) => {
    setIsExpressDelivery(value);
    if (!activeBatch || orderLocked) return;
    setCartMutating(true);
    setError('');
    try {
      const draft = await updateOrderBatchDraft(activeBatch.id, {
        sourceType: 'walk_in',
        deliveryType,
        expectedDeliveryAt: expectedDeliveryAt || undefined,
        expectedDeliveryTime: expectedDeliveryTime || undefined,
        isExpress: value,
        notes: notes || undefined,
      });
      setActiveBatch(draft);
      for (const item of items) {
        if (!item.order_item_id) continue;
        const result = await updateOrderItem({
          orderItemId: item.order_item_id,
          isExpress: value,
        });
        applyMutationTotals(result);
      }
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to update express delivery');
    } finally {
      setCartMutating(false);
    }
  };

  const confirmPriceEdit = async (key: string, price: number) => {
    const item = items.find((line) => line.tempId === key);
    if (!item?.order_item_id || orderLocked || cartMutating) return;
    setCartMutating(true);
    setError('');
    try {
      const result = await updateOrderItem({
        orderItemId: item.order_item_id,
        finalUnitPrice: price,
        priceOverrideReason: 'Shopkeeper manual price edit',
      });
      applyMutationTotals(result);
      setItems((current) =>
        current.map((line) =>
          line.tempId === key
            ? { ...line, unit_price: price, line_total: calculateLineTotal(price, line.quantity), is_price_overridden: true, requiresPriceEdit: false, priceUnavailable: false }
            : line,
        ),
      );
      setEditingPriceKey(null);
      setActiveCartItemKey(key);
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to update price');
    } finally {
      setCartMutating(false);
    }
  };

  const resetPriceEdit = async (key: string) => {
    const item = items.find((line) => line.tempId === key);
    if (!item?.order_item_id || orderLocked || cartMutating) return;
    const defaultPrice =
      item.garment_item_id && priceLookup[`${item.garment_item_id}:${item.service_id}`] !== undefined
        ? priceLookup[`${item.garment_item_id}:${item.service_id}`]
        : item.unit_price;
    setCartMutating(true);
    setError('');
    try {
      const result = await updateOrderItem({
        orderItemId: item.order_item_id,
        removeManualOverride: true,
      });
      applyMutationTotals(result);
      setItems((current) =>
        current.map((line) =>
          line.tempId === key
            ? { ...line, unit_price: defaultPrice, line_total: calculateLineTotal(defaultPrice, line.quantity), is_price_overridden: false, requiresPriceEdit: false, priceUnavailable: false }
            : line,
        ),
      );
      setActiveCartItemKey(key);
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to reset price');
    } finally {
      setCartMutating(false);
    }
  };

  const addGarment = useCallback(async (garment: FabGarment) => {
    if (!activeBatch) {
      setError('Select a customer to start the order before adding garments.');
      return;
    }
    if (!selectedServiceId) {
      setError('Select a service before adding garments.');
      return;
    }
    if (orderLocked) {
      setError('This order is locked. Use Edit Order before changing garments.');
      return;
    }
    if (cartMutating) {
      setError('Please wait for the current cart update to finish.');
      return;
    }
    if (isStainRemovalService) {
      setManualPriceGarment(garment);
      setManualPriceValue('');
      setManualStainCount('1');
      setManualPriceNote('');
      setManualPriceError('');
      return;
    }
    const price = priceLookup[`${garment.id}:${selectedServiceId}`];
    if (price === undefined) {
      setError(`Price not configured for ${garment.name} / ${activeServiceName} at ${branchName}. Service ID: ${selectedServiceId}. Garment ID: ${garment.id}. Loaded prices: ${prices.length}.`);
      return;
    }
    const existing = items.find((item) => item.garment_item_id === garment.id && item.service_id === selectedServiceId && !item.is_custom);
    if (existing) {
      await changeItemQuantity(existing.tempId, 1);
      return;
    }

    setCartMutating(true);
    setError('');
    const payload = {
      batchId: activeBatch.id,
      serviceId: selectedServiceId,
      serviceName: activeServiceName,
      garmentItemId: garment.id,
      garmentName: garment.name,
      quantity: 1,
      resolvedPrice: price,
    };
    try {
      const result = await addOrderItem({
        batchId: payload.batchId,
        serviceId: payload.serviceId,
        garmentItemId: payload.garmentItemId,
        customItemName: null,
        quantity: payload.quantity,
        baseUnitPrice: null,
        stainCount: 0,
        notes: null,
      });
      applyMutationTotals(result);
      const tempId = makeTempId();
      setItems((current) => [
        ...current,
        {
          tempId,
          order_item_id: result.order_item_id ?? undefined,
          order_id: result.order_id ?? undefined,
          order_number: result.order_number ?? undefined,
          garment_item_id: garment.id,
          custom_item_name: null,
          service_id: selectedServiceId,
          garment_name: garment.name,
          service_name: activeServiceName,
          quantity: toNumber(result.item_quantity) || 1,
          unit_price: price,
          line_total: calculateLineTotal(price, toNumber(result.item_quantity) || 1),
          notes: '',
          is_custom: false,
        },
      ]);
      setActiveCartItemKey(tempId);
    } catch (err) {
      const message = (err as { message?: string }).message ?? 'Unable to add item';
      setError(`${message}. Tried batch ${payload.batchId}, service ${payload.serviceName} (${payload.serviceId}), garment ${payload.garmentName} (${payload.garmentItemId}), price ₹${payload.resolvedPrice}.`);
    } finally {
      setCartMutating(false);
    }
  }, [
    activeBatch,
    activeServiceName,
    applyMutationTotals,
    branchName,
    cartMutating,
    changeItemQuantity,
    isStainRemovalService,
    items,
    orderLocked,
    priceLookup,
    prices.length,
    selectedServiceId,
  ]);

  const addManualPriceGarment = async () => {
    if (!manualPriceGarment) return;
    if (!activeBatch) {
      setManualPriceError('Select a customer to start the order before adding garments.');
      return;
    }
    if (!selectedServiceId) {
      setManualPriceError('Select Stain Removal before adding this item.');
      return;
    }
    if (orderLocked) {
      setManualPriceError('This order is locked. Use Edit Order before changing garments.');
      return;
    }
    if (cartMutating) {
      setManualPriceError('Please wait for the current cart update to finish.');
      return;
    }
    const price = Number(manualPriceValue);
    const stainCount = Number(manualStainCount);
    const note = manualPriceNote.trim();
    if (!manualPriceValue.trim() || !Number.isFinite(price) || price < 0) {
      setManualPriceError('Enter a valid manual price of 0 or greater.');
      return;
    }
    if (!Number.isInteger(stainCount) || stainCount < 1) {
      setManualPriceError('Enter a stain count of at least 1.');
      return;
    }
    if (!note) {
      setManualPriceError('Enter a short stain/removal note.');
      return;
    }

    setCartMutating(true);
    setError('');
    setManualPriceError('');
    const payload = {
      batchId: activeBatch.id,
      serviceId: selectedServiceId,
      serviceName: activeServiceName,
      garmentItemId: manualPriceGarment.id,
      garmentName: manualPriceGarment.name,
      quantity: 1,
      manualPrice: price,
      stainCount,
      note,
    };
    try {
      const result = await addOrderItem({
        batchId: payload.batchId,
        serviceId: payload.serviceId,
        garmentItemId: payload.garmentItemId,
        customItemName: null,
        quantity: payload.quantity,
        baseUnitPrice: payload.manualPrice,
        stainCount: payload.stainCount,
        notes: payload.note,
        priceOverrideReason: 'Stain removal manual price',
      });
      applyMutationTotals(result);
      const tempId = makeTempId();
      setItems((current) => [
        ...current,
        {
          tempId,
          order_item_id: result.order_item_id ?? undefined,
          order_id: result.order_id ?? undefined,
          order_number: result.order_number ?? undefined,
          garment_item_id: manualPriceGarment.id,
          custom_item_name: null,
          service_id: selectedServiceId,
          garment_name: manualPriceGarment.name,
          service_name: activeServiceName,
          quantity: toNumber(result.item_quantity) || 1,
          unit_price: price,
          line_total: calculateLineTotal(price, toNumber(result.item_quantity) || 1),
          notes: note,
          is_custom: false,
          is_price_overridden: true,
        },
      ]);
      setActiveCartItemKey(tempId);
      setManualPriceGarment(null);
      setSnack('Stain Removal item added.');
    } catch (err) {
      const message = (err as { message?: string }).message ?? 'Unable to add manual-price item';
      setManualPriceError(`${message}. Tried batch ${payload.batchId}, service ${payload.serviceName} (${payload.serviceId}), garment ${payload.garmentName} (${payload.garmentItemId}), manual price ₹${payload.manualPrice}.`);
    } finally {
      setCartMutating(false);
    }
  };

  const addCustomItem = async () => {
    if (!activeBatch || orderLocked || cartMutating) return;
    const name = customName.trim();
    const quantity = Number(customQuantity);
    const rate = Number(customRate);
    if (!name || !selectedServiceId || !Number.isSafeInteger(quantity) || quantity <= 0) {
      setCustomError('Enter an item name and a whole-number quantity.');
      return;
    }
    const rateError = validatePriceDraft(customRate);
    if (rateError) {
      setCustomError(rateError);
      return;
    }
    setCustomError('');
    const existing = items.find((item) => item.is_custom && item.service_id === selectedServiceId && item.custom_item_name?.trim().toLowerCase() === name.toLowerCase() && item.unit_price === rate);
    if (existing) {
      await changeItemQuantity(existing.tempId, quantity);
      setCustomName('');
      setCustomQuantity('1');
      setCustomRate('');
      return;
    }
    setCartMutating(true);
    setError('');
    try {
      const result = await addOrderItem({
        batchId: activeBatch.id,
        serviceId: selectedServiceId,
        garmentItemId: null,
        customItemName: name,
        quantity,
        baseUnitPrice: rate,
        stainCount: 0,
        notes: null,
      });
      applyMutationTotals(result);
      const tempId = makeTempId();
      setItems((current) => [
        ...current,
        {
          tempId,
          order_item_id: result.order_item_id ?? undefined,
          order_id: result.order_id ?? undefined,
          order_number: result.order_number ?? undefined,
          garment_item_id: null,
          custom_item_name: name,
          service_id: selectedServiceId,
          garment_name: name,
          service_name: activeServiceName,
          quantity: toNumber(result.item_quantity) || quantity,
          unit_price: rate,
          line_total: calculateLineTotal(rate, toNumber(result.item_quantity) || quantity),
          notes: '',
          is_custom: true,
        },
      ]);
      setActiveCartItemKey(tempId);
      setCustomName('');
      setCustomQuantity('1');
      setCustomRate('');
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to add custom item');
    } finally {
      setCartMutating(false);
    }
  };

  const saveOrder = async (confirm: boolean) => {
    if (!activeBatch || orderLocked || saving) return;
    setSaving(true);
    setError('');
    try {
      const draft = await updateOrderBatchDraft(activeBatch.id, {
        sourceType: 'walk_in',
        deliveryType,
        expectedDeliveryAt: expectedDeliveryAt || undefined,
        expectedDeliveryTime: expectedDeliveryTime || undefined,
        isExpress: isExpressDelivery,
        notes: notes || undefined,
      });
      setActiveBatch(draft);
      if (!confirm) {
        setSnack('Draft saved.');
        return;
      }
      const confirmed = await confirmOrderBatch(activeBatch.id);
      setOrderLocked(true);
      setConfirmedBatch(toConfirmedBatchResult(confirmed));
      setPaymentOpen(true);
      setDisplayOrderNumber(confirmed.child_orders[0]?.order_number ?? displayOrderNumber);
      setSnack('Order batch confirmed. Payment is optional.');
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to save order');
    } finally {
      setSaving(false);
    }
  };

  const resetCart = async () => {
    if (orderLocked || cartMutating || items.length === 0) return;
    setCartMutating(true);
    setError('');
    try {
      for (const item of items) {
        if (item.order_item_id) {
          const result = await removeOrderItem(item.order_item_id);
          applyMutationTotals(result);
        }
      }
      setItems([]);
      setSnack('Cart reset.');
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to reset cart');
    } finally {
      setCartMutating(false);
    }
  };

  const saveNewCustomer = async () => {
    try {
      const created = await registration.submit(customerForm);
      setCustomerDialogOpen(false);
      setCustomerForm({ customerName: '', mobile: '' });
      setSearchMode('mobile');
      setSearchValue(created.mobile);
      const selected = await searchCustomerByMobile(created.mobile);
      if (selected[0]) await selectCustomer(selected[0]);
    } catch (err) {
      setCustomerFormError((err as { message?: string }).message ?? 'Unable to register customer');
    }
  };

  const handleGarmentClick = useCallback((garment: FabGarment) => {
    void addGarment(garment);
  }, [addGarment]);

  const handleGarmentDecrease = useCallback((garment: FabGarment) => {
    const existing = items.find((item) => item.garment_item_id === garment.id && item.service_id === selectedServiceId && !item.is_custom);
    if (existing) void changeItemQuantity(existing.tempId, -1);
  }, [changeItemQuantity, items, selectedServiceId]);

  const handleCartIncrease = useCallback((key: string) => {
    void changeItemQuantity(key, 1);
  }, [changeItemQuantity]);

  const handleCartDecrease = useCallback((key: string) => {
    void changeItemQuantity(key, -1);
  }, [changeItemQuantity]);

  const handleCartDelete = useCallback((key: string) => {
    void changeItemQuantity(key, -999999);
  }, [changeItemQuantity]);

  const handleSaveOrder = useCallback(() => {
    void saveOrder(true);
  }, [saveOrder]);

  const handleSaveConfirmedOrder = useCallback(() => {
    void saveOrder(false);
  }, [saveOrder]);

  return (
    <Box sx={{ width: '100%', height: { xs: 'auto', lg: 'calc(100vh - 92px)' }, minHeight: 0, bgcolor: '#f3f6fb', p: 0.75, boxSizing: 'border-box', overflow: 'hidden' }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateRows: 'auto minmax(0, 1fr)',
          gap: 0.5,
          height: '100%',
          minHeight: 0,
        }}
      >
        <FabCustomerToolbar
          branchName={branchName}
          orderId={currentOrderId}
          orderDateLabel={compactDate(orderDate)}
          customer={selectedFabCustomer}
          searchMode={searchMode}
          searchValue={searchValue}
          onSearchModeChange={(mode) => {
            setSearchMode(mode);
            setSearchValue('');
            setSearchResults([]);
            setSearchCompleted(false);
            setSearchError('');
          }}
          onSearchValueChange={setSearchValue}
          onSearch={() => void runSearch(searchMode, searchValue, true)}
          onAddNew={() => setCustomerDialogOpen(true)}
          onClear={resetWorkflow}
        />

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) minmax(470px, 520px)' },
            gap: 0.75,
            minHeight: 0,
            minWidth: 0,
            overflow: 'hidden',
            alignItems: 'stretch',
          }}
        >
          <Box sx={{ minWidth: 0, minHeight: 0, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 0.5, overflow: 'hidden' }}>
            <Box sx={{ display: 'grid', gap: 0.4, minWidth: 0 }}>
            {(searchLoading || searchError || searchCompleted || searchResults.length > 0 || error) && (
              <Paper variant="outlined" sx={{ p: 0.75, borderRadius: 1 }}>
                {searchLoading && <Alert severity="info">Searching customers...</Alert>}
                {searchError && <Alert severity="error">{searchError}</Alert>}
                {error && <Alert severity="error">{error}</Alert>}
                {!searchLoading && searchCompleted && searchResults.length === 0 && (
                  <Alert severity="info" action={<Button color="inherit" size="small" onClick={() => setCustomerDialogOpen(true)}>Register New Customer</Button>}>
                    No customer found
                  </Alert>
                )}
                {searchResults.length > 0 && (
                  <Box sx={{ display: 'grid', gap: 0.5 }}>
                    {searchResults.map((customer) => (
                      <Box key={customer.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'center' }}>
                        <Typography sx={{ fontWeight: 800 }}>{customer.customer_name} · {customer.mobile}</Typography>
                        <Button size="small" variant="contained" onClick={() => void selectCustomer(customer)} disabled={startingOrder}>
                          {startingOrder ? 'Starting...' : 'Select Customer'}
                        </Button>
                      </Box>
                    ))}
                  </Box>
                )}
              </Paper>
            )}
            {missingApprovedServices.length > 0 && (
              <Alert severity="warning">
                Missing configured services: {missingApprovedServices.join(', ')}. Add or activate matching service rows before using those tabs.
              </Alert>
            )}
            {branchId && selectedServiceId && prices.length === 0 && (
              <Alert severity="warning">
                No active service prices loaded for {branchName}. Garments cannot be added until service_prices exist for this branch.
              </Alert>
            )}
            {branchId && selectedServiceId && !isStainRemovalService && prices.length > 0 && selectedServiceConfiguredPriceCount === 0 && (
              <Alert severity="warning">
                No active prices are configured for {activeServiceName} at {branchName}. Garments remain visible but disabled.
              </Alert>
            )}
            {isStainRemovalService && (
              <Alert severity="info">
                Stain Removal uses manual pricing. Select a garment, enter price, stain count and note, then add it to the real order.
              </Alert>
            )}
            {!activeBatch && (
              <Alert severity="info">
                Select a customer to start the order. Garments stay visible, but adding is disabled until the draft batch is created.
              </Alert>
            )}

            <FabServiceTabs
              services={fabServices}
              selectedServiceId={selectedServiceId}
              lockedServiceId={!activeBatch || serviceTabsUnlocked ? null : selectedServiceId}
              onSelectService={selectServiceForEditing}
            />
            <Paper variant="outlined" sx={{ display: 'none' }}>
              <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }} noWrap>
                {activeItems.reduce((sum, item) => sum + item.quantity, 0)} pcs · {currentOrderId}
              </Typography>
            </Paper>
            <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }} noWrap>
              Active group: {activeServiceName} · Group Pieces {activeGroupPieces} · Group Subtotal ₹{activeGroupSubtotal.toFixed(2)} · Order Total {totalPieces} pcs / ₹{grandTotal.toFixed(2)}
            </Typography>
            </Box>

            <FabGarmentWorkspace
              selectedServiceId={selectedServiceId}
              garmentsByCategory={visibleGarmentsByCategory}
              quantityLookup={quantityLookup}
              priceLookup={priceLookup}
              canAddGarments={Boolean(activeBatch) && !orderLocked && !cartMutating}
              manualPriceService={isStainRemovalService}
              customName={customName}
              customCategory={customCategory}
              customQuantity={customQuantity}
              customRate={customRate}
              customNoPrint={customNoPrint}
              customNoCount={customNoCount}
              customError={customError}
              onGarmentClick={handleGarmentClick}
              onGarmentIncrease={handleGarmentClick}
              onGarmentDecrease={handleGarmentDecrease}
              onCustomNameChange={setCustomName}
              onCustomCategoryChange={setCustomCategory}
              onCustomQuantityChange={setCustomQuantity}
              onCustomRateChange={setCustomRate}
              onCustomNoPrintChange={setCustomNoPrint}
              onCustomNoCountChange={setCustomNoCount}
              onAddCustomItem={() => void addCustomItem()}
            />
        </Box>

        <Box sx={{ minWidth: { lg: 470 }, maxWidth: { lg: 540 }, width: '100%', minHeight: 0, height: '100%', overflow: 'hidden' }}>
          <FabOrderCart
            orderDate={orderDate}
            items={activeItems}
            summary={cartSummary}
            deliveryType={deliveryType as FabDeliveryType}
            isExpressDelivery={isExpressDelivery}
            notes={notes}
            completed={saving || cartMutating}
            editingPriceKey={editingPriceKey}
            activeCartItemKey={activeCartItemKey ?? activeItems[0]?.key ?? null}
            serviceGroups={serviceTabs}
            activeServiceGroupId={selectedServiceId}
            activeGroupStatus={(orderLocked ? 'saved' : 'editing') as FabServiceGroupStatus}
            activeBagLabel={selectedServiceId ? (serviceTabs.find((tab) => tab.id === selectedServiceId)?.bagLabel ?? `${currentOrderId} · ${activeServiceName} · Bag 1`) : 'Select a service'}
            activeServiceLabel={activeServiceName}
            showStainControls={activeGroupShowsStains}
            orderConfirmed={orderLocked}
            onDeliveryTypeChange={(value) => void handleDeliveryTypeChange(value)}
            onExpressDeliveryChange={(value) => void handleExpressDeliveryChange(value)}
            onOrderDateChange={setOrderDate}
            onNotesChange={setNotes}
            onStartPriceEdit={setEditingPriceKey}
            onCancelPriceEdit={() => setEditingPriceKey(null)}
            onConfirmPriceEdit={(key, price) => void confirmPriceEdit(key, price)}
            onResetPrice={(key) => void resetPriceEdit(key)}
            onIncrease={handleCartIncrease}
            onDecrease={handleCartDecrease}
            onIncreaseStains={() => undefined}
            onDecreaseStains={() => undefined}
            onDelete={handleCartDelete}
            onActivateItem={setActiveCartItemKey}
            onSaveOrder={handleSaveOrder}
            onSelectServiceGroup={setSelectedServiceId}
            onEditOrder={() => setOrderLocked(false)}
            onAddAnotherService={() => {
              setServiceTabsUnlocked(true);
              setSelectedServiceId('');
              setActiveCartItemKey(null);
              setEditingPriceKey(null);
              setSnack('Select another service for this same customer batch.');
            }}
            onSaveConfirmedOrder={handleSaveConfirmedOrder}
            onCancelEdit={() => setOrderLocked(true)}
            onChangeService={() => void resetCart()}
          />
        </Box>
      </Box>
      </Box>

      <Snackbar open={Boolean(snack)} autoHideDuration={3000} onClose={() => setSnack('')} message={snack} />

      <PaymentWorkflowDialog
        open={paymentOpen}
        confirmedBatch={confirmedBatch}
        customerName={selectedCustomer?.customer_name ?? 'Customer'}
        customerMobile={selectedCustomer?.mobile ?? ''}
        customerAlternateMobile={selectedCustomer?.id ? selectedCustomer.alternate_mobile : undefined}
        branchName={branchName}
        branchId={employee?.branch_id ?? null}
        orderDate={compactDate(orderDate)}
        onFinish={() => {
          setPaymentOpen(false);
          resetWorkflow();
          setSearchMode('mobile');
        }}
      />

      <FabNewCustomerDialog
        open={customerDialogOpen}
        customerName={customerForm.customerName}
        mobile={customerForm.mobile}
        alternateMobile={customerForm.alternateMobile ?? ''}
        address={customerForm.addressLine1 ?? ''}
        notes={customerForm.notes ?? ''}
        onClose={() => setCustomerDialogOpen(false)}
        onCancel={() => {
          setCustomerDialogOpen(false);
          setCustomerForm({ customerName: '', mobile: '' });
        }}
        onCustomerNameChange={(value) => setCustomerForm((current) => ({ ...current, customerName: value }))}
        onMobileChange={(value) => setCustomerForm((current) => ({ ...current, mobile: value }))}
        onAlternateMobileChange={(value) => setCustomerForm((current) => ({ ...current, alternateMobile: value }))}
        onAddressChange={(value) => setCustomerForm((current) => ({ ...current, addressLine1: value }))}
        onNotesChange={(value) => setCustomerForm((current) => ({ ...current, notes: value }))}
        onSave={() => void saveNewCustomer()}
      />

      <Dialog open={Boolean(manualPriceGarment)} onClose={() => setManualPriceGarment(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Stain Removal Manual Price</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 1.25, pt: 1 }}>
          <Typography sx={{ fontWeight: 800 }}>
            {manualPriceGarment?.name ?? 'Garment'}
          </Typography>
          {manualPriceError && <Alert severity="error">{manualPriceError}</Alert>}
          <TextField
            label="Manual unit price"
            type="number"
            size="small"
            value={manualPriceValue}
            onChange={(event) => setManualPriceValue(event.target.value)}
            slotProps={{ htmlInput: { min: 0, step: 0.01 } }}
            fullWidth
            autoFocus
          />
          <TextField
            label="Stain count"
            type="number"
            size="small"
            value={manualStainCount}
            onChange={(event) => setManualStainCount(event.target.value)}
            slotProps={{ htmlInput: { min: 1, step: 1 } }}
            fullWidth
          />
          <TextField
            label="Stain/removal note"
            size="small"
            value={manualPriceNote}
            onChange={(event) => setManualPriceNote(event.target.value)}
            fullWidth
            multiline
            rows={2}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setManualPriceGarment(null)}>Cancel</Button>
          <Button variant="contained" onClick={() => void addManualPriceGarment()} disabled={cartMutating}>
            Add
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(customerFormError)} onClose={() => setCustomerFormError('')} maxWidth="xs" fullWidth>
        <DialogTitle>Customer Error</DialogTitle>
        <DialogContent><Alert severity="error">{customerFormError}</Alert></DialogContent>
        <DialogActions><Button onClick={() => setCustomerFormError('')}>Close</Button></DialogActions>
      </Dialog>
    </Box>
  );
}
