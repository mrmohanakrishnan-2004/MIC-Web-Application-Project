import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import KeyboardArrowUpRoundedIcon from '@mui/icons-material/KeyboardArrowUpRounded';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Fab, Paper, Portal, Snackbar, TextField, Typography, useMediaQuery, useTheme } from '@mui/material';

import { useAuth } from '../../auth/AuthProvider';
import { useCustomerRegistration } from '../../hooks/useCustomerRegistration';
import { normalizeMobile, searchCustomerByMobile, searchCustomers, updateCustomer } from '../../services/customerService';
import {
  addOrderItem,
  confirmOrderBatch,
  createOrderBatchDraft,
  fetchActiveServices,
  fetchBranchServicePrices,
  fetchExistingOrderServicePrices,
  fetchGarmentsByCategory,
  fetchOrderBatchIdForChildOrder,
  fetchUnconfirmedBatchForCustomer,
  removeOrderItem,
  updateOperationsConfirmedOrderBatch,
  updateOperationsConfirmedOrderBatchStructural,
  updateOrderBatchDraft,
  updateOrderItem,
} from '../../services/orderService';
import { fetchOperationsOrderBatchForEdit, fetchOrderBatchForEdit } from './in-process/inProcessService';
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
import type { InProcessBatch } from './in-process/inProcessTypes';
import { PaymentWorkflowDialog } from './payment/PaymentWorkflowDialog';
import type { ConfirmedOrderBatchResult } from './payment/paymentTypes';
import { FabCustomerToolbar } from './fab-ui/FabCustomerToolbar';
import { FabGarmentWorkspace } from './fab-ui/FabGarmentWorkspace';
import { FabNewCustomerDialog } from './fab-ui/FabNewCustomerDialog';
import { FabOrderCart, FabOrderCartHeaderCards } from './fab-ui/FabOrderCart';
import { FabServiceTabs } from './fab-ui/FabServiceTabs';
import { calculateCartTotals, calculateExpressUnitCharge, calculateLineTotal, sumCartSubtotal, validatePriceDraft } from './fab-ui/cartPricing';
import { emptyNewCustomerForm, useShopkeeperNewOrder } from './context/ShopkeeperNewOrderProvider';
import { writeUnsavedNewOrderState, type UnsavedNewOrderDraft } from './hooks/useUnsavedNewOrderState';
import { paymentStatusFor } from './payment/paymentUtils';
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

// These exclusions apply to the garment picker, including its manual-price cards.
const hiddenGarmentsByService: Partial<Record<ApprovedServiceKey, Partial<Record<FabGarmentCategory, readonly string[]>>>> = {
  wash_iron: {
    Women: ['prepleating', 'sareeprepleating', 'sareeprepleat'],
    Household: ['bigshirt'],
  },
  dry_cleaning: {
    Men: ['bleachshirt', 'bleachvesti', 'dyeingpant', 'dyeingshirt', 'newpant', 'newshirt', 'socks'],
    Women: ['prepleating', 'sareeprepleating', 'sareeprepleat', 'sareerollpolish', 'sareerollpolishing'],
    Kids: ['bharadanatya', 'bharadanatyadress'],
    Household: ['bigshirt'],
  },
};

const categoryLabels: Record<Category, FabGarmentCategory> = {
  men: 'Men',
  women: 'Women',
  kids: 'Kids',
  household: 'Household',
};

const defaultOrderDate = new Date().toISOString().slice(0, 10);
const roundMoney = (value: number | null | undefined) => Math.round((Number(value ?? 0) + Number.EPSILON) * 100) / 100;

const buildOperationsConfirmedEditSnapshot = (batch: InProcessBatch) => ({
  batchUpdatedAt: batch.batchUpdatedAt ?? batch.lastEditedAt ?? batch.placedAt,
  orders: batch.serviceOrders.map((order) => ({
    orderId: order.orderId,
    serviceId: order.serviceId,
    currentStage: order.currentStage,
    status: order.status,
    orderEditVersion: order.orderEditVersion ?? 1,
    totalDressCount: order.totalDressCount ?? order.pieceCount,
    baseSubtotal: roundMoney(order.baseSubtotal ?? order.subtotal),
    expressChargeTotal: roundMoney(order.expressChargeTotal ?? 0),
    finalTotal: roundMoney(order.finalTotal ?? order.subtotal),
    paidAmount: roundMoney(order.paidAmount ?? 0),
    balanceAmount: roundMoney(order.balanceAmount ?? Math.max((order.finalTotal ?? order.subtotal) - (order.paidAmount ?? 0), 0)),
  })),
  items: batch.serviceOrders.flatMap((order) =>
    (order.items ?? []).map((item) => ({
      itemId: item.itemId,
      orderId: order.orderId,
      serviceId: item.serviceId ?? order.serviceId,
      garmentItemId: item.garmentItemId,
      itemName: item.garmentName,
      quantity: item.quantity,
      unitPrice: roundMoney(item.unitPrice),
      lineTotal: roundMoney(item.lineTotal ?? item.amount),
      isCustomItem: item.isCustomItem,
      customNotes: item.notes,
      baseUnitPrice: roundMoney(item.baseUnitPrice),
      expressChargeUnit: roundMoney(item.expressChargeUnit ?? 0),
      expressChargeRate: item.expressChargeRate ?? null,
      systemCalculatedUnitPrice: roundMoney(item.systemCalculatedUnitPrice ?? item.finalUnitPrice),
      finalUnitPrice: roundMoney(item.finalUnitPrice),
      baseLineTotal: roundMoney(item.baseLineTotal ?? item.baseUnitPrice * item.quantity),
      expressChargeTotal: roundMoney(item.expressChargeTotal ?? 0),
      finalLineTotal: roundMoney(item.finalLineTotal ?? item.amount),
      stainCount: item.stainCount,
      priceSource: item.priceSource,
      priceOverrideReason: item.priceOverrideReason ?? null,
    })),
  ),
});
const makeTempId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const hasStructuralOrderEdit = (batch: InProcessBatch, items: OrderDraftItem[]) => {
  const originalItems = new Map(
    batch.serviceOrders.flatMap((order) =>
      (order.items ?? []).map((item) => [item.itemId, { ...item, orderId: order.orderId, serviceId: item.serviceId ?? order.serviceId ?? '' }]),
    ),
  );

  if (items.length !== originalItems.size) return true;
  return items.some((item) => {
    const original = item.order_item_id ? originalItems.get(item.order_item_id) : null;
    if (!original) return true;
    return (
      original.orderId !== item.order_id ||
      original.serviceId !== item.service_id ||
      original.garmentItemId !== item.garment_item_id ||
      (original.customItemName ?? '') !== (item.custom_item_name ?? '') ||
      original.garmentName !== item.garment_name ||
      original.quantity !== item.quantity ||
      (original.stainCount ?? 0) !== (item.stain_count ?? 0) ||
      Boolean(original.isCustomItem) !== Boolean(item.is_custom)
    );
  });
};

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
    customerId: '',
    name: customer.customer_name,
    mobile: customer.mobile,
    alternateMobile: customer.alternate_mobile ?? '',
    address: customer.address_summary ?? [customer.address_line1, customer.address_line2, customer.area, customer.city].filter(Boolean).join(', '),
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

function toEditedConfirmedBatchResult(batch: InProcessBatch): ConfirmedOrderBatchResult {
  return {
    orderBatchId: batch.orderBatchId,
    orderBatchNumber: batch.orderIds[0] ?? batch.operationalOrderNumber ?? null,
    batch_status: batch.batchStatus,
    confirmed_at: batch.placedAt || batch.orderDate || null,
    customer_id: '',
    branch_id: batch.branchId,
    total_operational_orders: batch.serviceOrders.length,
    total_pieces: batch.batchGrandTotal !== undefined ? batch.totalPieces : batch.serviceOrders.reduce((sum, order) => sum + toNumber(order.pieceCount), 0),
    base_subtotal: batch.serviceOrders.reduce((sum, order) => sum + toNumber(order.baseSubtotal ?? order.subtotal), 0),
    express_charge_total: batch.serviceOrders.reduce((sum, order) => sum + toNumber(order.expressChargeTotal), 0),
    grand_total: batch.batchGrandTotal ?? batch.grandTotal,
    child_orders: batch.serviceOrders.map((order) => ({
      order_id: order.orderId,
      order_number: order.orderNumber,
      service_id: order.serviceId,
      service_code: order.serviceCode,
      service_name: order.serviceName,
      is_express: Boolean(batch.isExpress),
      total_pieces: order.totalDressCount ?? order.pieceCount,
      base_subtotal: order.baseSubtotal ?? order.subtotal,
      express_charge_total: order.expressChargeTotal ?? 0,
      final_total: order.finalTotal ?? order.subtotal,
      current_stage: order.currentStage ?? '',
      status: order.status ?? '',
    })),
  };
}

export default function NewOrderFabProduction() {
  const { employee } = useAuth();
  const { draftSnapshot, setDraftSnapshot, clearDraftSnapshot, registerSafeLeaveHandler, storageKey } = useShopkeeperNewOrder();
  const navigate = useNavigate();
  const location = useLocation();
  const { batchId } = useParams<{ batchId?: string }>();
  const registration = useCustomerRegistration();
  const searchRequestId = useRef(0);
  const searchTimer = useRef<number | null>(null);
  const saveInFlightRef = useRef(false);
  const restoredUnsavedDraftRef = useRef<UnsavedNewOrderDraft | null>(batchId ? null : draftSnapshot);
  const keepPaymentOpenAfterEditRefreshRef = useRef(false);
  const draftSeed = batchId ? null : draftSnapshot;

  const [services, setServices] = useState<ServiceOption[]>([]);
  const [garments, setGarments] = useState<GarmentOption[]>([]);
  const [prices, setPrices] = useState<BranchServicePrice[]>([]);
  const [pricesLoading, setPricesLoading] = useState(false);

  const [searchMode, setSearchMode] = useState<FabSearchMode>(draftSeed?.searchMode ?? 'mobile');
  const [searchValue, setSearchValue] = useState(draftSeed?.searchValue ?? '');
  const [searchResults, setSearchResults] = useState<CustomerSearchResult[]>(draftSeed?.searchResults ?? []);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchCompleted, setSearchCompleted] = useState(draftSeed?.searchCompleted ?? false);
  const [searchError, setSearchError] = useState(draftSeed?.searchError ?? '');

  const [selectedCustomer, setSelectedCustomer] = useState<CustomerSearchResult | null>(draftSeed?.selectedCustomer ?? null);
  const [activeBatch, setActiveBatch] = useState<OrderBatchDraftResult | null>(draftSeed?.activeBatch ?? null);
  const [displayOrderNumber, setDisplayOrderNumber] = useState('');
  const [selectedServiceId, setSelectedServiceId] = useState(draftSeed?.selectedServiceId ?? '');
  const [bagCount, setBagCount] = useState(Math.max(1, draftSeed?.bagCount ?? 1));
  const [items, setItems] = useState<OrderDraftItem[]>(draftSeed?.items ?? []);
  // Keep the existing order section visible on entry; the floating summary is
  // the explicit control for temporarily collapsing it while browsing garments.
  const [mobileOrderViewOpen, setMobileOrderViewOpen] = useState(true);
  const garmentScrollRef = useRef<HTMLDivElement | null>(null);
  const garmentScrollTopRef = useRef(0);
  const theme = useTheme();
  const isPhoneViewport = useMediaQuery(theme.breakpoints.down('sm'));
  const [deliveryType, setDeliveryType] = useState<OrderDeliveryType>(draftSeed?.deliveryType ?? 'customer_pickup');
  const [isExpressDelivery, setIsExpressDelivery] = useState(draftSeed?.isExpressDelivery ?? false);
  const [orderDate, setOrderDate] = useState(draftSeed?.orderDate ?? defaultOrderDate);
  const [expectedDeliveryAt, setExpectedDeliveryAt] = useState(draftSeed?.expectedDeliveryAt ?? '');
  const [expectedDeliveryTime] = useState(draftSeed?.expectedDeliveryTime ?? '');
  const [notes, setNotes] = useState(draftSeed?.notes ?? '');

  const [customName, setCustomName] = useState(draftSeed?.customName ?? '');
  const [customCategory, setCustomCategory] = useState<FabCustomCategory>(draftSeed?.customCategory ?? 'Other');
  const [customQuantity, setCustomQuantity] = useState(draftSeed?.customQuantity ?? '1');
  const [customRate, setCustomRate] = useState(draftSeed?.customRate ?? '');
  const [customNoPrint, setCustomNoPrint] = useState(draftSeed?.customNoPrint ?? false);
  const [customNoCount, setCustomNoCount] = useState(draftSeed?.customNoCount ?? false);
  const [customError, setCustomError] = useState(draftSeed?.customError ?? '');

  const [saving, setSaving] = useState(false);
  const [startingOrder, setStartingOrder] = useState(false);
  const [cartMutating, setCartMutating] = useState(false);
  const [orderLocked, setOrderLocked] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [confirmedBatch, setConfirmedBatch] = useState<ConfirmedOrderBatchResult | null>(null);
  const [snack, setSnack] = useState('');
  const [error, setError] = useState('');
  const [customerDialogOpen, setCustomerDialogOpen] = useState(draftSeed?.customerDialogOpen ?? false);
  const [customerForm, setCustomerForm] = useState<CustomerRegistrationInput>(draftSeed?.customerForm ?? emptyNewCustomerForm);
  const [customerFormError, setCustomerFormError] = useState('');
  const [customerEditOpen, setCustomerEditOpen] = useState(false);
  const [customerEditName, setCustomerEditName] = useState('');
  const [customerEditMobile, setCustomerEditMobile] = useState('');
  const [customerEditSaving, setCustomerEditSaving] = useState(false);
  const [customerEditError, setCustomerEditError] = useState('');
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(draftSeed?.editingPriceKey ?? null);
  const [activeCartItemKey, setActiveCartItemKey] = useState<string | null>(draftSeed?.activeCartItemKey ?? null);
  const [customerSearchConfirmOpen, setCustomerSearchConfirmOpen] = useState(false);
  const [manualPriceGarment, setManualPriceGarment] = useState<FabGarment | null>(draftSeed?.manualPriceGarment ?? null);
  const garmentWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const [manualPriceValue, setManualPriceValue] = useState(draftSeed?.manualPriceValue ?? '');
  const [manualQuantity, setManualQuantity] = useState(draftSeed?.manualQuantity ?? '1');
  const [manualStainCount, setManualStainCount] = useState(draftSeed?.manualStainCount ?? '1');
  const [manualPriceNote, setManualPriceNote] = useState(draftSeed?.manualPriceNote ?? '');
  const [manualPriceError, setManualPriceError] = useState(draftSeed?.manualPriceError ?? '');
  const [manualPriceKind, setManualPriceKind] = useState<'stain_removal' | 'missing_catalogue_price'>(draftSeed?.manualPriceKind ?? 'stain_removal');
  const [serviceTabsUnlocked, setServiceTabsUnlocked] = useState(draftSeed?.serviceTabsUnlocked ?? false);
  const [isAddServicePickerOpen, setIsAddServicePickerOpen] = useState(false);
  const [primaryServiceId, setPrimaryServiceId] = useState('');
  const [additionalServiceIds, setAdditionalServiceIds] = useState<string[]>([]);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [pendingDashboardLeavePath, setPendingDashboardLeavePath] = useState<string | null>(null);
  const routeState = location.state as { editBatch?: InProcessBatch; editOrderId?: string | null } | null;
  const routeStateEditBatch = routeState?.editBatch;
  const routeStateEditOrderId = routeState?.editOrderId ?? routeStateEditBatch?.operationalOrderId ?? null;
  const isOperationsEditRoute = location.pathname.startsWith('/operations/orders/');
  const isOperationsOrderRoute = location.pathname === '/operations/orders/new' || isOperationsEditRoute;
  const mobileFloatingOrderViewEnabled = isOperationsOrderRoute && isPhoneViewport;
  const [loadedEditBatch, setLoadedEditBatch] = useState<InProcessBatch | null>(null);
  const [editLoadError, setEditLoadError] = useState('');
  const editBatchHydrated = useRef('');
  const filterEditBatchToOrder = useCallback((batch: InProcessBatch): InProcessBatch => {
    if (!routeStateEditOrderId) return batch;
    const serviceOrder = batch.serviceOrders.find((order) => order.orderId === routeStateEditOrderId);
    if (!serviceOrder) return batch;
    const rowPaymentSource =
      routeStateEditBatch?.isServiceOrderRow && routeStateEditBatch.operationalOrderId === serviceOrder.orderId
        ? routeStateEditBatch
        : null;
    return {
      ...batch,
      operationalOrderId: serviceOrder.orderId,
      operationalOrderNumber: serviceOrder.orderNumber,
      isServiceOrderRow: true,
      expectedDeliveryAt: serviceOrder.expectedDeliveryAt ?? batch.expectedDeliveryAt,
      expectedDeliveryTime: serviceOrder.expectedDeliveryTime ?? batch.expectedDeliveryTime,
      overallStage: serviceOrder.currentStage ?? serviceOrder.status ?? batch.overallStage,
      grandTotal: serviceOrder.subtotal,
      totalPaid: rowPaymentSource?.totalPaid ?? batch.totalPaid,
      balanceAmount: rowPaymentSource?.balanceAmount ?? (batch.paymentStatus === 'paid' ? 0 : serviceOrder.subtotal),
      paymentStatus: rowPaymentSource?.paymentStatus ?? batch.paymentStatus,
      paymentUnavailable: rowPaymentSource?.paymentUnavailable ?? batch.paymentUnavailable,
      totalPieces: serviceOrder.pieceCount,
      orderIds: serviceOrder.orderNumber ? [serviceOrder.orderNumber] : [],
      services: [serviceOrder],
      serviceOrders: [serviceOrder],
    };
  }, [routeStateEditBatch, routeStateEditOrderId]);
  const editBatch = loadedEditBatch ?? (routeStateEditBatch && routeStateEditBatch.orderBatchId === batchId ? filterEditBatchToOrder(routeStateEditBatch) : undefined);
  const loadEditBatch = useCallback((id: string) => (
    isOperationsEditRoute ? fetchOperationsOrderBatchForEdit(id) : fetchOrderBatchForEdit(id)
  ), [isOperationsEditRoute]);

  const employeeBranchName = employee?.branch_name ?? 'Assigned branch';
  const employeeBranchId = employee?.branch_id ?? '';
  const loadedEditBranchId = loadedEditBatch?.currentLocationBranchId ?? loadedEditBatch?.branchId ?? '';
  const branchName = batchId
    ? (loadedEditBatch?.currentLocationBranchName ?? loadedEditBatch?.branchName ?? 'Loading branch...')
    : employeeBranchName;
  const branchId = batchId ? loadedEditBranchId : employeeBranchId;
  const pricingBranchId = batchId ? loadedEditBranchId : employeeBranchId;
  const currentOrderId = displayOrderNumber || activeBatch?.batch_number || (selectedCustomer ? 'Select a service' : 'Select customer');
  const totalPaid = editBatch ? editBatch.totalPaid : 0;
  const balanceAmount = editBatch ? editBatch.balanceAmount : 0;
  const paymentStatus = editBatch?.paymentUnavailable ? 'allocation_unknown' : editBatch ? paymentStatusFor(editBatch.grandTotal, totalPaid) : 'unpaid';
  const isPartiallyPaidEdit = Boolean(editBatch && totalPaid > 0 && balanceAmount > 0);
  const isFullyPaidShopkeeperEdit = Boolean(editBatch && totalPaid > 0 && balanceAmount === 0 && employee?.role === 'shopkeeper');
  const isPaymentAllocationUnknown = Boolean(editBatch?.paymentUnavailable);
  const omConfirmedEditMode = Boolean(isOperationsEditRoute && employee?.role === 'operations_manager' && editBatch && editBatch.batchStatus !== 'draft');
  const canEditLocallyWithoutSave = omConfirmedEditMode;
  const canSaveOrderChanges = !editBatch || !omConfirmedEditMode || editBatch.serviceOrders.every((order) => order.orderEditVersion !== undefined);
  const canEditFinancial = canEditLocallyWithoutSave || (!isFullyPaidShopkeeperEdit && !isPaymentAllocationUnknown);
  const financialEditDisabledReason = omConfirmedEditMode && !canSaveOrderChanges
    ? 'Refresh this order before saving. The secure edit snapshot is incomplete.'
    : isPaymentAllocationUnknown && !omConfirmedEditMode
    ? 'This service order has unallocated batch payments. Financial edits are disabled until payment allocation is resolved.'
    : isFullyPaidShopkeeperEdit ? 'This order is fully paid. Only non-financial details can be changed.' : '';
  const selectedFabCustomer = useMemo(() => toFabCustomer(selectedCustomer), [selectedCustomer]);
  const hasUnsavedOrder = Boolean(
    !orderLocked &&
      (activeBatch ||
        selectedCustomer ||
        bagCount !== 1 ||
        items.length > 0 ||
        selectedServiceId ||
        expectedDeliveryAt ||
        expectedDeliveryTime ||
        notes.trim() ||
        isExpressDelivery ||
        deliveryType !== 'customer_pickup'),
  );
  const currentDraftSnapshot = useMemo<UnsavedNewOrderDraft | null>(() => {
    if (!selectedCustomer && !searchValue && !searchResults.length && !selectedServiceId && bagCount === 1 && !items.length && !expectedDeliveryAt && !expectedDeliveryTime && !notes && !isExpressDelivery && deliveryType === 'customer_pickup' && !customName && customQuantity === '1' && !customRate && !customNoPrint && !customNoCount && !customError && !manualPriceGarment && !manualPriceValue && manualQuantity === '1' && manualStainCount === '1' && !manualPriceNote && !manualPriceError && manualPriceKind === 'stain_removal' && !serviceTabsUnlocked && !editingPriceKey && !activeCartItemKey && orderDate === defaultOrderDate && !customerDialogOpen && !customerForm.customerName && !customerForm.mobile && !customerForm.alternateMobile && !customerForm.addressLine1 && !customerForm.addressLine2 && !customerForm.area && !customerForm.city && !customerForm.state && !customerForm.postalCode && !customerForm.landmark && !customerForm.notes) {
      return null;
    }
    return {
      version: 2,
      searchMode,
      searchValue,
      searchResults,
      searchCompleted,
      searchError,
      selectedCustomer,
      activeBatch,
      selectedServiceId,
      bagCount,
      items,
      deliveryType,
      isExpressDelivery,
      orderDate,
      expectedDeliveryAt,
      expectedDeliveryTime,
      notes,
      customName,
      customCategory,
      customQuantity,
      customRate,
      customNoPrint,
      customNoCount,
      customError,
      manualPriceGarment,
      manualPriceValue,
      manualQuantity,
      manualStainCount,
      manualPriceNote,
      manualPriceError,
      manualPriceKind,
      serviceTabsUnlocked,
      editingPriceKey,
      activeCartItemKey,
      customerDialogOpen,
      customerForm,
    };
  }, [
    activeBatch,
    activeCartItemKey,
    customCategory,
    customError,
    customName,
    customNoCount,
    customNoPrint,
    customQuantity,
    customRate,
    deliveryType,
    editingPriceKey,
    expectedDeliveryAt,
    expectedDeliveryTime,
    isExpressDelivery,
    items,
    manualPriceError,
    manualPriceGarment,
    manualPriceKind,
    manualPriceNote,
    manualPriceValue,
    manualQuantity,
    manualStainCount,
    notes,
    orderDate,
    searchCompleted,
    searchError,
    searchMode,
    searchResults,
    searchValue,
    selectedCustomer,
      selectedServiceId,
      bagCount,
      serviceTabsUnlocked,
      customerDialogOpen,
      customerForm,
  ]);

  const applyDraftSnapshot = useCallback((snapshot: UnsavedNewOrderDraft) => {
    restoredUnsavedDraftRef.current = snapshot;
    setSearchMode(snapshot.searchMode);
    setSearchValue(snapshot.searchValue);
    setSearchResults(snapshot.searchResults);
    setSearchCompleted(snapshot.searchCompleted);
    setSearchError(snapshot.searchError);
    setSelectedCustomer(snapshot.selectedCustomer);
    setActiveBatch(snapshot.activeBatch ?? null);
    setSelectedServiceId(snapshot.selectedServiceId);
    setBagCount(Math.max(1, snapshot.bagCount ?? 1));
    setItems(snapshot.items);
    setDeliveryType(snapshot.deliveryType);
    setIsExpressDelivery(snapshot.isExpressDelivery);
    setOrderDate(snapshot.orderDate);
    setExpectedDeliveryAt(snapshot.expectedDeliveryAt);
    setNotes(snapshot.notes);
    setCustomName(snapshot.customName);
    setCustomCategory(snapshot.customCategory);
    setCustomQuantity(snapshot.customQuantity);
    setCustomRate(snapshot.customRate);
    setCustomNoPrint(snapshot.customNoPrint);
    setCustomNoCount(snapshot.customNoCount);
    setCustomError(snapshot.customError);
    setManualPriceGarment(snapshot.manualPriceGarment);
    setManualPriceValue(snapshot.manualPriceValue);
    setManualQuantity(snapshot.manualQuantity);
    setManualStainCount(snapshot.manualStainCount);
    setManualPriceNote(snapshot.manualPriceNote);
    setManualPriceError(snapshot.manualPriceError);
    setManualPriceKind(snapshot.manualPriceKind);
    setServiceTabsUnlocked(snapshot.serviceTabsUnlocked);
    setEditingPriceKey(snapshot.editingPriceKey);
    setActiveCartItemKey(snapshot.activeCartItemKey);
    setCustomerDialogOpen(snapshot.customerDialogOpen);
    setCustomerForm(snapshot.customerForm);
  }, []);

  const hasHydratedUnsavedDraftRef = useRef(false);

  useLayoutEffect(() => {
    if (batchId || !draftSnapshot) return;
    if (hasHydratedUnsavedDraftRef.current) return;
    if (currentDraftSnapshot) return;
    applyDraftSnapshot(draftSnapshot);
    hasHydratedUnsavedDraftRef.current = true;
  }, [applyDraftSnapshot, batchId, currentDraftSnapshot, draftSnapshot]);

  useLayoutEffect(() => {
    if (batchId || orderLocked || paymentOpen) return;
    if (currentDraftSnapshot) {
      hasHydratedUnsavedDraftRef.current = true;
      setDraftSnapshot(currentDraftSnapshot);
    } else if (hasHydratedUnsavedDraftRef.current && draftSnapshot) {
      clearDraftSnapshot();
    }
  }, [batchId, clearDraftSnapshot, currentDraftSnapshot, draftSnapshot, orderLocked, paymentOpen, setDraftSnapshot]);

  useLayoutEffect(() => {
    if (!mobileFloatingOrderViewEnabled) return;
    const node = garmentScrollRef.current;
    if (!node) return;
    node.scrollTop = garmentScrollTopRef.current;
  }, [items, mobileFloatingOrderViewEnabled]);

  useLayoutEffect(() => {
    if (!mobileFloatingOrderViewEnabled) return;
    garmentScrollTopRef.current = 0;
    if (garmentScrollRef.current) garmentScrollRef.current.scrollTop = 0;
  }, [mobileFloatingOrderViewEnabled, searchValue, selectedServiceId]);

  useEffect(() => {
    void fetchActiveServices().then(setServices).catch((err) => setError((err as { message?: string }).message ?? 'Unable to load services'));
    void fetchGarmentsByCategory().then(setGarments).catch((err) => setError((err as { message?: string }).message ?? 'Unable to load garments'));
  }, []);

  useEffect(() => {
    if (!pricingBranchId) return;
    setPricesLoading(true);
    const loadPrices = batchId
      ? fetchExistingOrderServicePrices(batchId)
      : fetchBranchServicePrices(pricingBranchId);
    void loadPrices
      .then(setPrices)
      .catch((err) => setError((err as { message?: string }).message ?? 'Unable to load prices'))
      .finally(() => setPricesLoading(false));
  }, [batchId, pricingBranchId]);

  useEffect(() => {
    if (!batchId) return;
    setEditLoadError('');
    void loadEditBatch(batchId)
      .then((batch) => setLoadedEditBatch(isOperationsEditRoute ? batch : filterEditBatchToOrder(batch)))
      .catch((err) => setEditLoadError((err as { message?: string }).message ?? 'Unable to load order for editing.'));
  }, [batchId, filterEditBatchToOrder, isOperationsEditRoute, loadEditBatch]);

  useEffect(() => {
    if (!editBatch) return;
    const hydrateKey = [
      editBatch.orderBatchId,
      editBatch.bagCount,
      editBatch.totalPaid,
      editBatch.balanceAmount,
      editBatch.grandTotal,
      editBatch.serviceOrders.map((order) => `${order.orderId}:${order.currentStage}:${order.status}:${order.items?.length ?? 0}:${order.subtotal}`).join('|'),
    ].join(':');
    if (editBatchHydrated.current === hydrateKey) return;
    editBatchHydrated.current = hydrateKey;

    const editableItems: OrderDraftItem[] = editBatch.serviceOrders.flatMap((order) =>
      (order.items ?? []).map((item) => ({
        tempId: item.itemId,
        order_item_id: item.itemId,
        order_id: order.orderId,
        order_number: order.orderNumber,
        garment_item_id: item.garmentItemId,
        custom_item_name: item.customItemName,
        service_id: item.serviceId ?? order.serviceId ?? '',
        garment_name: item.garmentName,
        service_name: order.serviceName,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        line_total: item.amount,
        base_unit_price: item.baseUnitPrice,
        express_charge_unit: item.expressChargeUnit ?? 0,
        express_charge_rate: item.expressChargeRate ?? null,
        system_calculated_unit_price: item.systemCalculatedUnitPrice ?? item.finalUnitPrice,
        final_unit_price: item.finalUnitPrice,
        base_line_total: item.baseLineTotal ?? item.baseUnitPrice * item.quantity,
        express_charge_total: item.expressChargeTotal ?? 0,
        final_line_total: item.finalLineTotal ?? item.amount,
        price_source: item.priceSource,
        price_override_reason: item.priceOverrideReason ?? null,
        stain_count: item.stainCount,
        notes: item.notes ?? '',
        is_custom: item.isCustomItem,
        is_price_overridden: item.priceSource === 'manual_override',
      })),
    );

    setSelectedCustomer({
      id: '',
      customer_code: '',
      customer_name: editBatch.customerName,
      mobile: editBatch.customerMobile,
      alternate_mobile: null,
      email: null,
      address_line1: editBatch.customerAddress,
      address_line2: null,
      area: null,
      city: null,
      state: null,
      postal_code: null,
      landmark: null,
      notes: null,
      branch_id: editBatch.branchId,
      created_at: editBatch.placedAt,
      updated_at: editBatch.placedAt,
      address_summary: editBatch.customerAddress,
      last_visit_at: editBatch.placedAt,
      total_orders: 0,
      pending_balance: editBatch.balanceAmount,
    });
    setActiveBatch({
      id: editBatch.orderBatchId,
      batch_number: editBatch.orderIds[0] ?? null,
      customer_id: '',
      branch_id: editBatch.branchId,
      created_by_employee_id: null,
      order_date: editBatch.orderDate,
      source_type: 'walk_in',
      delivery_type: editBatch.deliveryType === 'home_delivery' ? 'home_delivery' : 'customer_pickup',
      expected_delivery_at: editBatch.expectedDeliveryAt,
      expected_delivery_time: editBatch.expectedDeliveryTime,
      is_express: Boolean(editBatch.isExpress),
      total_pieces: editBatch.totalPieces,
      base_subtotal: editBatch.grandTotal,
      express_charge_total: 0,
      grand_total: editBatch.grandTotal,
      notes: editBatch.notes,
      status: editBatch.batchStatus,
      created_at: editBatch.placedAt,
      updated_at: editBatch.placedAt,
    });
    setBagCount(Math.max(1, editBatch.bagCount ?? 1));
    setDisplayOrderNumber(editBatch.orderIds[0] ?? '');
    setItems(editableItems.filter((item) => item.service_id));
    setSelectedServiceId(editBatch.serviceOrders.find((order) => order.serviceId)?.serviceId ?? '');
    setDeliveryType(editBatch.deliveryType === 'home_delivery' ? 'home_delivery' : 'customer_pickup');
    setIsExpressDelivery(Boolean(editBatch.isExpress));
    setExpectedDeliveryAt(editBatch.expectedDeliveryAt ?? '');
    setNotes(editBatch.notes ?? '');
    setOrderLocked(editBatch.batchStatus !== 'draft');
    if (!keepPaymentOpenAfterEditRefreshRef.current) {
      setPaymentOpen(false);
      setConfirmedBatch(null);
    }
    setSearchResults([]);
    setSearchCompleted(false);
    if (!keepPaymentOpenAfterEditRefreshRef.current) {
      setSnack('Confirmed order loaded. Click Edit Order to make allowed changes.');
    }
  }, [editBatch]);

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
    if (batchId) return;
    if (selectedServiceId && approvedServices.length > 0 && !approvedServices.some((service) => service.id === selectedServiceId)) {
      setSelectedServiceId('');
    }
  }, [approvedServices, batchId, selectedServiceId]);

  const fabServices = useMemo<FabService[]>(() => {
    if (editBatch) {
      const existingServiceIds = new Set(editBatch.serviceOrders.map((order) => order.serviceId).filter((id): id is string => Boolean(id)));
      if (isAddServicePickerOpen) {
        return approvedServices
          .filter((service) => !existingServiceIds.has(service.id) && !additionalServiceIds.includes(service.id))
          .map((service) => ({ id: service.id, label: approvedServiceLabelById[service.id] ?? service.service_name }));
      }
      return editBatch.serviceOrders.reduce<FabService[]>((servicesForBatch, order) => {
        const serviceId = order.serviceId;
        if (!serviceId || servicesForBatch.some((service) => service.id === serviceId)) return servicesForBatch;
        servicesForBatch.push({ id: serviceId, label: approvedServiceLabelById[serviceId] ?? order.serviceName });
        return servicesForBatch;
      }, []).concat(
        additionalServiceIds
          .filter((serviceId) => !existingServiceIds.has(serviceId))
          .map((serviceId) => {
            const service = approvedServices.find((candidate) => candidate.id === serviceId);
            return { id: serviceId, label: service ? (approvedServiceLabelById[service.id] ?? service.service_name) : 'Service' };
          }),
      );
    }
    if (!primaryServiceId) return approvedServices.map((service) => ({ id: service.id, label: approvedServiceLabelById[service.id] ?? service.service_name }));
    const trackedServiceIds = [primaryServiceId, ...additionalServiceIds];
    if (isAddServicePickerOpen) {
      return approvedServices
        .filter((service) => !trackedServiceIds.includes(service.id))
        .map((service) => ({ id: service.id, label: approvedServiceLabelById[service.id] ?? service.service_name }));
    }
    return trackedServiceIds.flatMap((serviceId) => {
      const service = approvedServices.find((candidate) => candidate.id === serviceId);
      return service ? [{ id: service.id, label: approvedServiceLabelById[service.id] ?? service.service_name }] : [];
    });
  }, [additionalServiceIds, approvedServiceLabelById, approvedServices, editBatch, isAddServicePickerOpen, primaryServiceId]);

  const priceLookup = useMemo(() => {
    const map: Record<string, number> = {};
    prices.forEach((price) => {
      map[`${price.garment_item_id}:${price.service_id}`] = Number(price.price);
    });
    return map;
  }, [prices]);

  useEffect(() => {
    const restoredDraft = restoredUnsavedDraftRef.current;
    if (!restoredDraft) return;
    if (!restoredDraft.items.length) {
      restoredUnsavedDraftRef.current = null;
      return;
    }
    if (!prices.length) return;
    const normalizedItems = restoredDraft.items.map((item) => {
      if (item.is_custom || item.is_price_overridden || !item.garment_item_id) return item;
      const refreshedPrice = priceLookup[`${item.garment_item_id}:${item.service_id}`];
      if (refreshedPrice === undefined || refreshedPrice === item.unit_price) return item;
      return {
        ...item,
        unit_price: refreshedPrice,
        line_total: calculateLineTotal(refreshedPrice, item.quantity),
      };
    });
    const hasChanges = normalizedItems.some((item, index) => item !== restoredDraft.items[index]);
    if (hasChanges) {
      setItems(normalizedItems);
    }
    restoredUnsavedDraftRef.current = null;
  }, [priceLookup, prices.length]);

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
        requiresPriceEdit: item.is_price_overridden && toNumber(item.unit_price) === 0,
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
        bagLabel: `${orderNumber} Â· ${serviceLabel} Â· Bag ${index + 1} of ${Math.max(1, bagCount)}`,
        bagCount: Math.max(1, bagCount),
      };
    });
  }, [approvedServiceLabelById, approvedServices, bagCount, currentOrderId, items, orderLocked, selectedServiceId]);

  const activeItems = useMemo(() => cartItems.filter((item) => item.serviceId === selectedServiceId), [cartItems, selectedServiceId]);
  const selectedService = approvedServices.find((service) => service.id === selectedServiceId);
  const selectedServiceKey = selectedServiceId ? approvedServiceKeyById[selectedServiceId] : undefined;
  const activeServiceName = selectedService ? (approvedServiceLabelById[selectedService.id] ?? selectedService.service_name) : 'Select a service';
  const cartPriceItems = items.map((item) => ({
    serviceId: item.service_id,
    quantity: item.quantity,
    unitPrice: item.base_unit_price ?? item.unit_price,
    finalUnitPrice: item.is_price_overridden && !item.is_custom &&
      approvedServiceKeyById[item.service_id] !== 'stain_removal' && (
        priceLookup[`${item.garment_item_id}:${item.service_id}`] !== undefined ||
        (item.order_item_id && item.final_unit_price !== item.system_calculated_unit_price)
      )
      ? item.final_unit_price ?? item.unit_price
      : undefined,
  }));
  const cartTotals = calculateCartTotals(cartPriceItems, isExpressDelivery);
  const totalPieces = cartTotals.pieces;
  const subtotal = cartTotals.subtotal;
  const expressSurcharge = cartTotals.expressSurcharge;
  const grandTotal = cartTotals.grandTotal;
  const activeGroupPieces = activeItems.reduce((sum, item) => sum + item.quantity, 0);
  const activeGroupSubtotal = sumCartSubtotal(cartPriceItems.filter((item) => item.serviceId === selectedServiceId));
  const activeGroupShowsStains = activeServiceName.toLowerCase().includes('stain');
  const isStainRemovalService = selectedServiceKey === 'stain_removal';
  const isSareePrepleatingService = selectedServiceKey === 'saree_prepleating';
  const selectedServiceConfiguredPriceCount = selectedServiceId
    ? prices.filter((price) => price.service_id === selectedServiceId).length
    : 0;

  const visibleGarmentsByCategory = useMemo<Record<FabGarmentCategory, FabGarment[]>>(() => {
    if (!isSareePrepleatingService) {
      const hidden = selectedServiceKey && hiddenGarmentsByService[selectedServiceKey];
      if (!hidden) return garmentsByCategory;

      const visible = { ...garmentsByCategory };
      for (const category of Object.keys(hidden) as FabGarmentCategory[]) {
        const excluded = hidden[category];
        visible[category] = garmentsByCategory[category].filter(
          (garment) => !excluded?.includes(normalizeItemText(garment.name)),
        );
      }
      return visible;
    }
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
  }, [garmentsByCategory, isSareePrepleatingService, selectedServiceKey]);

  const resetWorkflow = () => {
    clearDraftSnapshot();
    setDiscardOpen(false);
    setSelectedCustomer(null);
    setActiveBatch(null);
    setDisplayOrderNumber('');
    setItems([]);
    setSelectedServiceId('');
    setBagCount(1);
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
    setManualQuantity('1');
    setManualStainCount('1');
    setManualPriceNote('');
    setManualPriceError('');
    setManualPriceKind('stain_removal');
    setIsAddServicePickerOpen(false);
    setServiceTabsUnlocked(false);
    setPrimaryServiceId('');
    setAdditionalServiceIds([]);
    setError('');
    setCustomerDialogOpen(false);
    setCustomerForm(emptyNewCustomerForm);
  };

  const selectServiceForEditing = (serviceId: string) => {
    if (batchId && editBatch && isAddServicePickerOpen) {
      setAdditionalServiceIds((current) => (current.includes(serviceId) ? current : [...current, serviceId]));
      setSelectedServiceId(serviceId);
      setIsAddServicePickerOpen(false);
      setServiceTabsUnlocked(false);
      setOrderLocked(false);
      setError('');
      return;
    }
    if (!batchId && isAddServicePickerOpen) {
      if (primaryServiceId && !additionalServiceIds.includes(serviceId)) {
        setAdditionalServiceIds((current) => [...current, serviceId]);
      } else if (!primaryServiceId) {
        setPrimaryServiceId(serviceId);
      }
      setSelectedServiceId(serviceId);
      setIsAddServicePickerOpen(false);
      setServiceTabsUnlocked(false);
      setError('');
      return;
    }
    if (!batchId && !primaryServiceId) setPrimaryServiceId(serviceId);
    const isCurrentNewOrderService = serviceId === primaryServiceId || additionalServiceIds.includes(serviceId);
    if (!batchId && !isAddServicePickerOpen && !isCurrentNewOrderService && selectedServiceId && serviceId !== selectedServiceId) {
      setError('Click Add Another Service before choosing a different service.');
      return;
    }
    setSelectedServiceId(serviceId);
    setServiceTabsUnlocked(false);
    setError('');
  };

  const cancelAddServicePicker = () => {
    setIsAddServicePickerOpen(false);
    setError('');
  };

  const removeUnsavedService = (serviceId: string) => {
    if (
      !additionalServiceIds.includes(serviceId) ||
      items.some((item) => item.service_id === serviceId)
    ) {
      return;
    }
    setAdditionalServiceIds((current) => current.filter((id) => id !== serviceId));
    const remainingPersistedService = editBatch?.serviceOrders.find((order) => order.serviceId && order.serviceId !== serviceId)?.serviceId;
    const remainingAdditionalService = additionalServiceIds.find((id) => id !== serviceId);
    setSelectedServiceId(remainingPersistedService ?? remainingAdditionalService ?? primaryServiceId);
    setServiceTabsUnlocked(false);
    setError('');
  };

  const openCustomerSearch = () => {
    if (hasUnsavedOrder) {
      setCustomerSearchConfirmOpen(true);
      return;
    }
    navigate('/shopkeeper/in-process/advanced-search', { state: { from: location.pathname } });
  };

  const openCustomerEdit = () => {
    if (!selectedCustomer) return;
    setCustomerEditName(selectedCustomer.customer_name ?? '');
    setCustomerEditMobile(selectedCustomer.mobile ?? '');
    setCustomerEditError('');
    setCustomerEditOpen(true);
  };

  const saveCustomerEdit = async () => {
    if (!selectedCustomer || customerEditSaving) return;

    const customerName = customerEditName.trim();
    const normalizedMobile = normalizeMobile(customerEditMobile);

    if (customerName.length < 2) {
      setCustomerEditError('Customer name is required.');
      return;
    }

    if (normalizedMobile.length !== 10) {
      setCustomerEditError('Enter a valid mobile number.');
      return;
    }

    setCustomerEditSaving(true);
    setCustomerEditError('');

    try {
      const updated = await updateCustomer({
        customerId: selectedCustomer.id,
        customerName,
        mobile: normalizedMobile,
      });
      const refreshed = await searchCustomerByMobile(updated.mobile);
      const nextCustomer = refreshed.find((customer) => customer.id === updated.id) ?? {
        ...selectedCustomer,
        ...updated,
        address_summary: selectedCustomer.address_summary,
        last_visit_at: selectedCustomer.last_visit_at,
        total_orders: selectedCustomer.total_orders,
        pending_balance: selectedCustomer.pending_balance,
      };

      setSelectedCustomer(nextCustomer);
      setSearchMode('mobile');
      setSearchValue(nextCustomer.mobile);
      setSearchResults((current) =>
        current.map((customer) => (customer.id === nextCustomer.id ? { ...customer, ...nextCustomer } : customer)),
      );
      setCustomerEditOpen(false);
      setSnack('Customer updated.');
    } catch (err) {
      setCustomerEditError((err as { message?: string }).message ?? 'Unable to update customer');
    } finally {
      setCustomerEditSaving(false);
    }
  };

  const confirmOpenCustomerSearch = () => {
    setCustomerSearchConfirmOpen(false);
    navigate('/shopkeeper/in-process/advanced-search', { state: { from: location.pathname } });
  };

  const requestDashboardLeave = useCallback((destination: string) => {
    if (!hasUnsavedOrder) {
      navigate(destination);
      return;
    }
    setPendingDashboardLeavePath(destination);
  }, [hasUnsavedOrder, navigate]);

  const confirmDashboardLeave = () => {
    if (!pendingDashboardLeavePath) return;
    const destination = pendingDashboardLeavePath;
    setPendingDashboardLeavePath(null);
    navigate(destination);
  };

  useEffect(() => registerSafeLeaveHandler(requestDashboardLeave), [registerSafeLeaveHandler, requestDashboardLeave]);

  const runSearch = async (mode: FabSearchMode, value: string) => {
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
        if (q.length < 2) return;
        results = await searchCustomers({ customerCode: q });
      }

      if (requestId === searchRequestId.current) {
        setSearchResults(results);
        setSearchCompleted(true);
      }
    } catch (err) {
      if (requestId === searchRequestId.current) {
        setSearchError((err as { message?: string }).message ? `Unable to search customers. Please try again. ${(err as { message?: string }).message}` : 'Unable to search customers. Please try again.');
        setSearchCompleted(true);
      }
    } finally {
      if (requestId === searchRequestId.current) setSearchLoading(false);
    }
  };

  const detectSmartSearchMode = (value: string): FabSearchMode => {
    const q = value.trim();
    if (/^\d+$/.test(q)) return 'mobile';
    if (/^CUS[-\s]?\d+/i.test(q)) return 'customerId';
    return 'name';
  };

  const runSmartSearch = (value = searchValue) => {
    const q = value.trim();
    if (!q) {
      searchRequestId.current += 1;
      setSearchResults([]);
      setSearchCompleted(false);
      setSearchError('');
      setSearchLoading(false);
      return;
    }
    const mode = detectSmartSearchMode(q);
    setSearchMode(mode);
    void runSearch(mode, q);
  };

  useEffect(() => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    const q = searchValue.trim();
    if (!q) {
      searchRequestId.current += 1;
      setSearchResults([]);
      setSearchCompleted(false);
      setSearchError('');
      setSearchLoading(false);
      return;
    }
    const detectedMode = detectSmartSearchMode(q);
    setSearchMode(detectedMode);
    if (detectedMode === 'mobile') {
      const digits = q.slice(0, 10);
      if (digits !== searchValue) {
        setSearchValue(digits);
        return;
      }
      if (digits.length === 10) void runSearch('mobile', digits);
      else {
        searchRequestId.current += 1;
        setSearchResults([]);
        setSearchCompleted(false);
        setSearchLoading(false);
      }
      return;
    }
    if (q.length < 2) {
      searchRequestId.current += 1;
      setSearchResults([]);
      setSearchCompleted(false);
      setSearchLoading(false);
      return;
    }
    searchTimer.current = window.setTimeout(() => void runSearch('name', q), 300);
  }, [searchValue]);

  useEffect(() => () => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
  }, []);

  const selectCustomer = (customer: CustomerSearchResult) => {
    setSelectedCustomer(customer);
    setSearchResults([]);
    setSearchCompleted(false);
    setError('');
    setOrderLocked(false);
    setPaymentOpen(false);
    setConfirmedBatch(null);
    setDisplayOrderNumber('');
    setStartingOrder(false);
  };

  const applyMutationTotals = (result: OrderItemMutationResult) => {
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
  };

  const addLocalLineItem = (item: Omit<OrderDraftItem, 'tempId'>) => {
    const tempId = makeTempId();
    setItems((current) => [...current, { ...item, tempId }]);
    setActiveCartItemKey(tempId);
    return tempId;
  };

  const applyLocalPriceEdit = (line: OrderDraftItem, price: number, removeOverride = false): OrderDraftItem => {
    const cataloguePrice = priceLookup[`${line.garment_item_id}:${line.service_id}`];
    const baseUnitPrice = removeOverride || line.is_custom
      ? price
      : line.base_unit_price ?? cataloguePrice ?? price;
    const expressChargeUnit = isExpressDelivery ? calculateExpressUnitCharge(baseUnitPrice) : 0;
    const finalUnitPrice = removeOverride || line.is_custom ? roundMoney(baseUnitPrice + expressChargeUnit) : price;
    const priceSource = removeOverride
      ? (line.is_custom ? 'custom' : 'catalogue')
      : (line.is_custom ? 'custom' : 'manual_override');

    return {
      ...line,
      unit_price: finalUnitPrice,
      line_total: calculateLineTotal(finalUnitPrice, line.quantity),
      base_unit_price: baseUnitPrice,
      express_charge_unit: expressChargeUnit,
      express_charge_rate: isExpressDelivery ? 0.5 : null,
      system_calculated_unit_price: roundMoney(baseUnitPrice + expressChargeUnit),
      final_unit_price: finalUnitPrice,
      base_line_total: calculateLineTotal(baseUnitPrice, line.quantity),
      express_charge_total: calculateLineTotal(expressChargeUnit, line.quantity),
      final_line_total: calculateLineTotal(finalUnitPrice, line.quantity),
      price_source: priceSource,
      price_override_reason: priceSource === 'manual_override' ? 'Operations Manager confirmed-order edit' : null,
      is_price_overridden: priceSource === 'manual_override',
    };
  };

  const applyLocalQuantityEdit = (line: OrderDraftItem, quantity: number): OrderDraftItem => {
    const baseUnitPrice = roundMoney(line.base_unit_price ?? line.unit_price);
    const expressChargeUnit = roundMoney(line.express_charge_unit ?? 0);
    const finalUnitPrice = roundMoney(line.final_unit_price ?? line.unit_price);
    return {
      ...line,
      quantity,
      unit_price: finalUnitPrice,
      line_total: calculateLineTotal(finalUnitPrice, quantity),
      base_unit_price: baseUnitPrice,
      express_charge_unit: expressChargeUnit,
      express_charge_rate: line.express_charge_rate ?? (expressChargeUnit > 0 ? 0.5 : null),
      system_calculated_unit_price: roundMoney(line.system_calculated_unit_price ?? baseUnitPrice + expressChargeUnit),
      final_unit_price: finalUnitPrice,
      base_line_total: calculateLineTotal(baseUnitPrice, quantity),
      express_charge_total: calculateLineTotal(expressChargeUnit, quantity),
      final_line_total: calculateLineTotal(finalUnitPrice, quantity),
    };
  };

  const setLocalLineQuantity = (key: string, quantity: number) => {
    setItems((current) =>
      quantity <= 0
        ? current.filter((line) => line.tempId !== key)
        : current.map((line) =>
            line.tempId === key
              ? applyLocalQuantityEdit(line, quantity)
              : line,
          ),
    );
    if (quantity <= 0) {
      if (activeCartItemKey === key) setActiveCartItemKey(null);
    } else {
      setActiveCartItemKey(key);
    }
  };

  const getExistingEditServiceOrder = (serviceId: string) =>
    editBatch?.serviceOrders.find((order) => order.serviceId === serviceId) ?? null;

  const setItemQuantity = async (key: string, quantity: number) => {
    const item = items.find((line) => line.tempId === key);
    if (!item || orderLocked || cartMutating || saveInFlightRef.current) return;
    if (!canEditFinancial) {
      setError(financialEditDisabledReason);
      return;
    }
    if (omConfirmedEditMode || !item.order_item_id || !activeBatch) {
      setLocalLineQuantity(key, quantity);
      return;
    }
    setCartMutating(true);
    setError('');
    try {
      if (quantity <= 0) {
        const result = await removeOrderItem(item.order_item_id);
        applyMutationTotals(result);
        setItems((current) => current.filter((line) => line.tempId !== key));
        if (activeCartItemKey === key) setActiveCartItemKey(null);
      } else {
        const result = await updateOrderItem({ orderItemId: item.order_item_id, quantity });
        applyMutationTotals(result);
        setItems((current) => current.map((line) => (line.tempId === key ? { ...line, quantity, line_total: calculateLineTotal(line.unit_price, quantity) } : line)));
        setActiveCartItemKey(key);
      }
    } catch (err) {
      setError((err as { message?: string }).message ?? 'Unable to update item');
    } finally {
      setCartMutating(false);
    }
  };

  const changeItemQuantity = async (key: string, delta: number) => {
    const item = items.find((line) => line.tempId === key);
    if (!item) return;
    await setItemQuantity(key, item.quantity + delta);
  };

  const handleDeliveryTypeChange = async (value: FabDeliveryType) => {
    setDeliveryType(value);
    if (omConfirmedEditMode) return;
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
    if (!canEditFinancial) {
      setError(financialEditDisabledReason);
      return;
    }
    setIsExpressDelivery(value);
    if (omConfirmedEditMode) return;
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
    if (!item || orderLocked || cartMutating || saveInFlightRef.current) return;
    if (!canEditFinancial) {
      setError(financialEditDisabledReason);
      return;
    }
    if (omConfirmedEditMode || !item.order_item_id || !activeBatch) {
      setItems((current) =>
        current.map((line) =>
          line.tempId === key
            ? applyLocalPriceEdit(line, price)
            : line,
        ),
      );
      setEditingPriceKey(null);
      setActiveCartItemKey(key);
      return;
    }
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
            ? {
                ...applyLocalPriceEdit(line, price),
                requiresPriceEdit: false,
                priceUnavailable: false,
              }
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
    if (!item || orderLocked || cartMutating || saveInFlightRef.current) return;
    if (!canEditFinancial) {
      setError(financialEditDisabledReason);
      return;
    }
    const defaultPrice =
      item.garment_item_id && priceLookup[`${item.garment_item_id}:${item.service_id}`] !== undefined
        ? priceLookup[`${item.garment_item_id}:${item.service_id}`]
        : item.unit_price;
    if (omConfirmedEditMode || !item.order_item_id || !activeBatch) {
      setItems((current) =>
        current.map((line) =>
          line.tempId === key
            ? applyLocalPriceEdit(line, defaultPrice, true)
            : line,
        ),
      );
      setActiveCartItemKey(key);
      return;
    }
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
            ? {
                ...applyLocalPriceEdit(line, defaultPrice, true),
                requiresPriceEdit: false,
                priceUnavailable: false,
              }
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

  const addGarment = async (garment: FabGarment) => {
    if (!canEditFinancial) {
      setSnack(financialEditDisabledReason);
      return;
    }
    if (!selectedCustomer) {
      setSnack('Select a customer before adding garments.');
      return;
    }
    if (!selectedServiceId) {
      setSnack('Select a service before adding garments.');
      return;
    }
    if (orderLocked) {
      setSnack('This order is locked. Use Edit Order before changing garments.');
      return;
    }
    if (cartMutating || saveInFlightRef.current) {
      setSnack('Please wait for the current cart update to finish.');
      return;
    }
    if (isStainRemovalService) {
      setManualPriceGarment(garment);
      setManualPriceValue('');
      setManualQuantity('1');
      setManualStainCount('1');
      setManualPriceNote('');
      setManualPriceError('');
      setManualPriceKind('stain_removal');
      return;
    }
    const price = priceLookup[`${garment.id}:${selectedServiceId}`];
    const isMissingCataloguePrice = price === undefined;
    const existing = items.find((item) => item.garment_item_id === garment.id && item.service_id === selectedServiceId && !item.is_custom);
    if (existing) {
      await changeItemQuantity(existing.tempId, 1);
      return;
    }

    if (omConfirmedEditMode || !activeBatch) {
      const resolvedPrice = isMissingCataloguePrice ? 0 : price;
      const existingServiceOrder = getExistingEditServiceOrder(selectedServiceId);
      addLocalLineItem({
        order_item_id: undefined,
        order_id: existingServiceOrder?.orderId ?? undefined,
        order_number: existingServiceOrder?.orderNumber ?? undefined,
        garment_item_id: garment.id,
        custom_item_name: null,
        service_id: selectedServiceId,
        garment_name: garment.name,
        service_name: activeServiceName,
        quantity: 1,
        unit_price: resolvedPrice,
        line_total: calculateLineTotal(resolvedPrice, 1),
        notes: isMissingCataloguePrice ? 'Missing catalogue price â€” pending manual edit' : '',
        is_custom: false,
        is_price_overridden: isMissingCataloguePrice,
      });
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
      resolvedPrice: isMissingCataloguePrice ? 0 : price,
    };
    try {
      const result = await addOrderItem({
        batchId: payload.batchId,
        serviceId: payload.serviceId,
        garmentItemId: payload.garmentItemId,
        customItemName: null,
        quantity: payload.quantity,
        baseUnitPrice: isMissingCataloguePrice ? 0 : null,
        stainCount: 0,
        notes: isMissingCataloguePrice ? 'Missing catalogue price â€” pending manual edit' : null,
        priceOverrideReason: isMissingCataloguePrice ? 'Missing catalogue price â€” pending manual edit' : null,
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
          unit_price: payload.resolvedPrice,
          line_total: calculateLineTotal(payload.resolvedPrice, toNumber(result.item_quantity) || 1),
          notes: isMissingCataloguePrice ? 'Missing catalogue price â€” pending manual edit' : '',
          is_custom: false,
          is_price_overridden: isMissingCataloguePrice,
        },
      ]);
      setActiveCartItemKey(tempId);
    } catch (err) {
      const message = (err as { message?: string }).message ?? 'Unable to add item';
      setError(`${message}. Tried batch ${payload.batchId}, service ${payload.serviceName} (${payload.serviceId}), garment ${payload.garmentName} (${payload.garmentItemId}), price â‚¹${payload.resolvedPrice}.`);
    } finally {
      setCartMutating(false);
    }
  };

  const addManualPriceGarment = async () => {
    if (!manualPriceGarment) return;
    if (!canEditFinancial) {
      setManualPriceError(financialEditDisabledReason);
      return;
    }
    if (!selectedCustomer) {
      setManualPriceError('Select a customer before adding garments.');
      return;
    }
    if (!selectedServiceId) {
      setManualPriceError('Select a service before adding this item.');
      return;
    }
    if (orderLocked) {
      setManualPriceError('This order is locked. Use Edit Order before changing garments.');
      return;
    }
    if (cartMutating || saveInFlightRef.current) {
      setManualPriceError('Please wait for the current cart update to finish.');
      return;
    }
    const price = Number(manualPriceValue);
    const quantity = Number(manualQuantity);
    const stainCount = Number(manualStainCount);
    const note = manualPriceNote.trim();
    if (!manualPriceValue.trim() || !Number.isFinite(price) || price < 0) {
      setManualPriceError('Enter a valid manual price of 0 or greater.');
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      setManualPriceError('Enter a quantity of at least 1.');
      return;
    }
    if (manualPriceKind === 'stain_removal' && (!Number.isInteger(stainCount) || stainCount < 1)) {
      setManualPriceError('Enter a stain count of at least 1.');
      return;
    }
    if (!note) {
      setManualPriceError(manualPriceKind === 'stain_removal' ? 'Enter a short stain/removal note.' : 'Enter a short price override reason.');
      return;
    }

    if (omConfirmedEditMode || !activeBatch) {
      const existingServiceOrder = getExistingEditServiceOrder(selectedServiceId);
      addLocalLineItem({
        order_item_id: undefined,
        order_id: existingServiceOrder?.orderId ?? undefined,
        order_number: existingServiceOrder?.orderNumber ?? undefined,
        garment_item_id: manualPriceGarment.id,
        custom_item_name: null,
        service_id: selectedServiceId,
        garment_name: manualPriceGarment.name,
        service_name: activeServiceName,
        quantity,
        unit_price: price,
        line_total: calculateLineTotal(price, quantity),
        notes: note,
        is_custom: false,
        is_price_overridden: true,
      });
      setManualPriceGarment(null);
      setManualPriceValue('');
      setManualQuantity('1');
      setManualStainCount('1');
      setManualPriceNote('');
      setManualPriceKind('stain_removal');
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
      quantity,
      manualPrice: price,
      stainCount: manualPriceKind === 'stain_removal' ? stainCount : 0,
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
        priceOverrideReason: manualPriceKind === 'stain_removal' ? 'Stain removal manual price' : payload.note,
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
          quantity: toNumber(result.item_quantity) || payload.quantity,
          unit_price: price,
          line_total: calculateLineTotal(price, toNumber(result.item_quantity) || payload.quantity),
          notes: note,
          is_custom: false,
          is_price_overridden: true,
        },
      ]);
      setActiveCartItemKey(tempId);
      setManualPriceGarment(null);
      setManualPriceValue('');
      setManualQuantity('1');
      setManualStainCount('1');
      setManualPriceNote('');
      setManualPriceKind('stain_removal');
      setSnack(manualPriceKind === 'stain_removal' ? 'Stain Removal item added.' : 'Manual-price item added.');
    } catch (err) {
      const message = (err as { message?: string }).message ?? 'Unable to add manual-price item';
      setManualPriceError(`${message}. Tried batch ${payload.batchId}, service ${payload.serviceName} (${payload.serviceId}), garment ${payload.garmentName} (${payload.garmentItemId}), manual price â‚¹${payload.manualPrice}.`);
    } finally {
      setCartMutating(false);
    }
  };

  const addCustomItem = async () => {
    if (!canEditFinancial) {
      setCustomError(financialEditDisabledReason);
      return;
    }
    if (!selectedCustomer) {
      setCustomError('Select a customer before adding a custom item.');
      return;
    }
    if (!selectedServiceId) {
      setCustomError('Select a service before adding a custom item.');
      return;
    }
    if (orderLocked || cartMutating || saveInFlightRef.current) return;
    const name = customName.trim();
    const quantity = Number(customQuantity);
    if (!name || !Number.isSafeInteger(quantity) || quantity <= 0) {
      setCustomError('Enter an item name and a whole-number quantity.');
      return;
    }
    const rateError = validatePriceDraft(customRate);
    if (rateError) {
      setCustomError(rateError);
      return;
    }
    const rate = Number(customRate);
    setCustomError('');
    const existing = items.find((item) => item.is_custom && item.service_id === selectedServiceId && item.custom_item_name?.trim().toLowerCase() === name.toLowerCase() && (item.base_unit_price ?? item.unit_price) === rate);
    if (existing) {
      await changeItemQuantity(existing.tempId, quantity);
      setCustomName('');
      setCustomQuantity('1');
      setCustomRate('');
      return;
    }
    if (omConfirmedEditMode || !activeBatch) {
      const existingServiceOrder = getExistingEditServiceOrder(selectedServiceId);
      addLocalLineItem({
        order_item_id: undefined,
        order_id: existingServiceOrder?.orderId ?? undefined,
        order_number: existingServiceOrder?.orderNumber ?? undefined,
        garment_item_id: null,
        custom_item_name: name,
        service_id: selectedServiceId,
        garment_name: name,
        service_name: activeServiceName,
        quantity,
        unit_price: rate,
        line_total: calculateLineTotal(rate, quantity),
        notes: '',
        is_custom: true,
      });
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
    if (saving || orderLocked || saveInFlightRef.current) return;
    if (editBatch && !canSaveOrderChanges) {
      setError(financialEditDisabledReason || 'You are not authorized to save changes to this order.');
      return;
    }
    // The selected service is display context only. Freeze the complete cart
    // at the save boundary so every service line is persisted exactly once.
    const saveItems = items.map((item) => ({
      ...item,
      create_request_id: !editBatch && !item.order_item_id
        ? item.create_request_id ?? crypto.randomUUID()
        : item.create_request_id,
    }));
    const invalidCustomRate = saveItems.find((item) =>
      item.is_custom && validatePriceDraft(String(item.base_unit_price ?? item.unit_price)),
    );
    if (invalidCustomRate) {
      setError(`Use up to two decimal places for the rate of ${invalidCustomRate.garment_name}.`);
      setActiveCartItemKey(invalidCustomRate.tempId);
      setEditingPriceKey(invalidCustomRate.tempId);
      return;
    }
    if (editBatch && grandTotal < totalPaid) {
      setError('The edited order total cannot be lower than the amount already paid.');
      return;
    }
    const zeroPriceItem = saveItems.find((item) => !item.is_custom && item.unit_price === 0 && item.quantity > 0);
    if (confirm && zeroPriceItem) {
      setError(`Enter the price for ${zeroPriceItem.garment_name} before saving the order.`);
      setActiveCartItemKey(zeroPriceItem.tempId);
      setEditingPriceKey(zeroPriceItem.tempId);
      return;
    }
    if (!editBatch && !selectedCustomer) {
      setError('Select a customer before saving the order.');
      return;
    }
    if (!editBatch && confirm && saveItems.length === 0) {
      setError('Add at least one garment before confirming the order.');
      return;
    }
    saveInFlightRef.current = true;
    setSaving(true);
    setError('');
    try {
      if (editBatch && omConfirmedEditMode) {
        if (!activeBatch) throw new Error('Order batch is not loaded.');
        const orderByServiceId = new Map(editBatch.serviceOrders.map((order) => [order.serviceId ?? '', order]));
        const unsupportedService = saveItems.find((item) => !item.service_id);
        if (unsupportedService) {
          throw new Error('Every garment item must belong to a service.');
        }

        const rpcItems = saveItems.map((item, index) => {
          const sourceOrder = orderByServiceId.get(item.service_id) ?? null;
          const linePricing = cartPriceItems[index];
          const baseUnitPrice = roundMoney(linePricing.unitPrice);
          const expressChargeUnit = isExpressDelivery ? calculateExpressUnitCharge(baseUnitPrice) : 0;
          const finalUnitPrice = roundMoney(linePricing.finalUnitPrice ?? baseUnitPrice + expressChargeUnit);
          return {
            itemId: item.order_item_id ?? null,
            orderId: sourceOrder?.orderId ?? item.order_id ?? null,
            serviceId: sourceOrder?.serviceId ?? item.service_id,
            garmentItemId: item.garment_item_id,
            customItemName: item.custom_item_name,
            garmentName: item.garment_name,
            quantity: item.quantity,
            baseUnitPrice,
            expressChargeUnit,
            expressChargeRate: isExpressDelivery ? 0.5 : null,
            systemCalculatedUnitPrice: roundMoney(baseUnitPrice + expressChargeUnit),
            finalUnitPrice,
            unitPrice: finalUnitPrice,
            baseLineTotal: roundMoney(baseUnitPrice * item.quantity),
            expressChargeTotal: roundMoney(expressChargeUnit * item.quantity),
            finalLineTotal: roundMoney(finalUnitPrice * item.quantity),
            lineTotal: roundMoney(finalUnitPrice * item.quantity),
            priceSource: item.price_source ?? (item.is_custom ? 'custom' : item.is_price_overridden ? 'manual_override' : 'catalogue'),
            priceOverrideReason: item.price_override_reason ?? (item.is_price_overridden ? 'Operations Manager confirmed-order edit' : null),
            notes: item.notes || null,
            stainCount: item.stain_count ?? 0,
            isCustomItem: item.is_custom,
          };
        });

        const saveConfirmedOrderBatch = hasStructuralOrderEdit(editBatch, saveItems)
          ? updateOperationsConfirmedOrderBatchStructural
          : updateOperationsConfirmedOrderBatch;

        await saveConfirmedOrderBatch({
          batchId: editBatch.orderBatchId,
          expectedSnapshot: buildOperationsConfirmedEditSnapshot(editBatch),
          batchDetails: {
            deliveryType,
            expectedDeliveryAt: expectedDeliveryAt || null,
            expectedDeliveryTime: expectedDeliveryTime || null,
            isExpress: isExpressDelivery,
            notes: notes || null,
          },
          items: rpcItems,
        });

        const refreshedEditBatch = await loadEditBatch(editBatch.orderBatchId);
        keepPaymentOpenAfterEditRefreshRef.current = true;
        setLoadedEditBatch(refreshedEditBatch);
        setConfirmedBatch(toEditedConfirmedBatchResult(refreshedEditBatch));
        setOrderLocked(true);
        window.sessionStorage.setItem('shopkeeper:in-process-refresh-token', String(Date.now()));
        setSnack('Order changes saved. Payment is optional.');
        setPaymentOpen(true);
        return;
      }

      if (editBatch) {
        const draft = await updateOrderBatchDraft(activeBatch!.id, {
          sourceType: 'walk_in',
          deliveryType,
          expectedDeliveryAt: expectedDeliveryAt || undefined,
          expectedDeliveryTime: expectedDeliveryTime || undefined,
          isExpress: isExpressDelivery,
          bagCount,
          notes: notes || undefined,
        });
        setActiveBatch(draft);
        const refreshedEditBatch = filterEditBatchToOrder(await loadEditBatch(activeBatch!.id));
        setLoadedEditBatch(refreshedEditBatch);
        setBagCount(Math.max(1, refreshedEditBatch.bagCount ?? bagCount));
        window.sessionStorage.setItem('shopkeeper:in-process-refresh-token', String(Date.now()));
        if (!confirm) {
          if (editBatch) setOrderLocked(true);
          setSnack(editBatch ? 'Order changes saved.' : 'Draft saved.');
          return;
        }
        const confirmed = await confirmOrderBatch(activeBatch!.id);
        setOrderLocked(true);
        setConfirmedBatch(toConfirmedBatchResult(confirmed));
        setPaymentOpen(true);
        setDisplayOrderNumber(confirmed.child_orders[0]?.order_number ?? displayOrderNumber);
        setSnack('Order batch confirmed. Payment is optional.');
        return;
      }

      let batch = activeBatch;
      const batchPayload = {
        customerId: selectedCustomer!.id,
        sourceType: 'walk_in' as const,
        deliveryType,
        priority: 'normal' as const,
        expectedDeliveryAt: expectedDeliveryAt || undefined,
        expectedDeliveryTime: expectedDeliveryTime || undefined,
        isExpress: isExpressDelivery,
        bagCount,
        stainCount: 0,
        notes: notes || undefined,
      };

      // Older session drafts kept saved lines but omitted their batch.
      const previouslySaved = saveItems.filter((item) => item.order_item_id);
      if (!batch && previouslySaved.length) {
        const childOrderIds = new Set(previouslySaved.map((item) => item.order_id));
        const batchIds = await Promise.all(Array.from(childOrderIds, (id) => (
          id ? fetchOrderBatchIdForChildOrder(id) : null
        )));
        const recoveredId = batchIds[0];
        if (recoveredId && batchIds.every((id) => id === recoveredId)) {
          batch = await fetchUnconfirmedBatchForCustomer(recoveredId, batchPayload.customerId);
        }
        if (!batch) throw new Error('The saved part of this order could not be recovered. Reopen the draft before confirming.');
      }

      if (!batch) {
        batch = await createOrderBatchDraft(batchPayload);
        setActiveBatch(batch);
        setDisplayOrderNumber(batch.batch_number ?? '');
      } else {
        batch = await updateOrderBatchDraft(batch.id, {
          sourceType: batchPayload.sourceType,
          deliveryType: batchPayload.deliveryType,
          expectedDeliveryAt: batchPayload.expectedDeliveryAt,
          expectedDeliveryTime: batchPayload.expectedDeliveryTime,
          isExpress: batchPayload.isExpress,
          bagCount: batchPayload.bagCount,
          notes: batchPayload.notes,
        });
        setActiveBatch(batch);
      }

      let savedPieces = toNumber(batch.total_pieces);
      let savedTotal = toNumber(batch.grand_total);
      const persistSaveProgress = () => {
        if (currentDraftSnapshot) {
          writeUnsavedNewOrderState(storageKey, { ...currentDraftSnapshot, activeBatch: batch, items: saveItems.slice() });
        }
      };
      // Keep request IDs in React state and in the reload snapshot before issuing any writes.
      setItems(saveItems);
      persistSaveProgress();

      for (const [index, item] of saveItems.entries()) {
        if (item.order_item_id) continue;
        let result: OrderItemMutationResult;
        try {
          result = await addOrderItem({
            requestId: item.create_request_id,
            batchId: batch.id,
            serviceId: item.service_id,
            garmentItemId: item.garment_item_id,
            customItemName: item.is_custom ? item.custom_item_name : null,
            quantity: item.quantity,
            // Catalogue prices are resolved by add_order_item. Supplying the
            // catalogue unit price here is interpreted as a final-price
            // override when Express adds its surcharge, which incorrectly
            // triggers the override-reason guard. Only send a price for custom
            // or explicitly overridden items.
            baseUnitPrice: item.is_custom ? item.base_unit_price ?? item.unit_price : item.is_price_overridden ? item.unit_price : null,
            bagCount,
            stainCount: 0,
            notes: item.notes || null,
            priceOverrideReason: item.is_price_overridden ? item.notes || 'Manual price override' : null,
          });
        } catch (itemError) {
          const message = (itemError as { message?: string }).message ?? 'Unknown error';
          throw new Error(`add_order_item failed for ${item.service_name} / ${item.garment_name}: ${message}`);
        }
        applyMutationTotals(result);
        savedPieces = toNumber(result.batch_total_pieces ?? savedPieces);
        savedTotal = toNumber(result.batch_grand_total ?? result.batch_total ?? savedTotal);
        const quantity = toNumber(result.item_quantity) || item.quantity;
        const savedItem = {
          ...item,
          order_item_id: result.order_item_id ?? undefined,
          order_id: result.order_id ?? undefined,
          order_number: result.order_number ?? undefined,
          quantity,
          line_total: calculateLineTotal(item.unit_price, quantity),
        };
        saveItems[index] = savedItem;
        persistSaveProgress();
        setItems((current) =>
          current.map((line) => line.tempId === item.tempId ? savedItem : line),
        );
      }

      if (!confirm) {
        resetWorkflow();
        setSearchMode('mobile');
        setSnack('Draft saved.');
        return;
      }

      if (savedPieces !== totalPieces || roundMoney(savedTotal) !== grandTotal) {
        throw new Error('The saved quantity or total differs from the cart. Reopen the draft and review it before confirming.');
      }
      const confirmed = await confirmOrderBatch(batch.id);
      clearDraftSnapshot();
      setOrderLocked(true);
      setConfirmedBatch(toConfirmedBatchResult(confirmed));
      setPaymentOpen(true);
      setDisplayOrderNumber(confirmed.child_orders[0]?.order_number ?? displayOrderNumber);
      setSnack('Order batch confirmed. Payment is optional.');
    } catch (err) {
      setSnack((err as { message?: string }).message ?? 'Unable to save order');
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  };

  const saveNewCustomer = async () => {
    try {
      const created = await registration.submit(customerForm);
      setCustomerDialogOpen(false);
      setCustomerForm(emptyNewCustomerForm);
      setSearchMode('mobile');
      setSearchValue(created.mobile);
      const selected = await searchCustomerByMobile(created.mobile);
      if (selected[0]) await selectCustomer(selected[0]);
    } catch (err) {
      setCustomerFormError((err as { message?: string }).message ?? 'Unable to register customer');
    }
  };

  const closeCustomerDialog = useCallback((resetDraftForm = false) => {
    setCustomerDialogOpen(false);
    setCustomerFormError('');
    if (!resetDraftForm) return;

    setCustomerForm(emptyNewCustomerForm);

    if (hasUnsavedOrder && currentDraftSnapshot) {
      setDraftSnapshot({
        ...currentDraftSnapshot,
        customerDialogOpen: false,
        customerForm: emptyNewCustomerForm,
      });
      return;
    }

    clearDraftSnapshot();
  }, [clearDraftSnapshot, currentDraftSnapshot, hasUnsavedOrder, setDraftSnapshot]);

  return (
    <Box sx={{ width: '100%', height: { xs: mobileFloatingOrderViewEnabled ? 'calc(100dvh - 72px)' : 'auto', sm: 'auto', lg: '100%' }, minHeight: 0, bgcolor: '#f3f6fb', p: { xs: mobileFloatingOrderViewEnabled ? 0 : 0.75, sm: 0.75 }, boxSizing: 'border-box', overflow: 'hidden' }}>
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
          hideSearchModes
          searchPlaceholder="Search by mobile, name, customer ID, or old order ID"
          onSearchModeChange={setSearchMode}
          onSearchValueChange={setSearchValue}
          onSearch={() => runSmartSearch(searchValue)}
          onSearchKeyDown={() => runSmartSearch(searchValue)}
          onAddNew={() => setCustomerDialogOpen(true)}
          onEditCustomer={openCustomerEdit}
          onClear={() => {
            if (!hasUnsavedOrder) {
              resetWorkflow();
              setSearchMode('mobile');
              return;
            }
            setDiscardOpen(true);
          }}
          onOpenCustomerSearch={openCustomerSearch}
        />

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) minmax(400px, 32%)' },
            gap: 0.75,
            minHeight: 0,
            minWidth: 0,
            overflow: 'hidden',
            alignItems: 'stretch',
          }}
        >
          <Box sx={{ minWidth: 0, minHeight: 0, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 0.5, overflow: 'hidden' }}>
            <Box sx={{ display: 'grid', gap: 0.4, minWidth: 0 }}>
            {(searchLoading || searchError || searchCompleted || searchResults.length > 0 || error || editLoadError) && (
              <Paper variant="outlined" sx={{ p: 0.75, borderRadius: 1 }}>
                {searchLoading && <Alert severity="info">Searching customers...</Alert>}
                {searchError && <Alert severity="error">{searchError}</Alert>}
                {error && <Alert severity="error">{error}</Alert>}
                {editLoadError && <Alert severity="error">{editLoadError}</Alert>}
                {!searchLoading && searchCompleted && searchResults.length === 0 && (
                  <Alert severity="info" action={<Button color="inherit" size="small" onClick={() => setCustomerDialogOpen(true)}>Register New Customer</Button>}>
                    No saved customer found
                  </Alert>
                )}
                {searchResults.length > 0 && (
                  <Box sx={{ display: 'grid', gap: 0.5 }}>
                    {searchResults.map((customer) => (
                      <Box key={customer.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, alignItems: 'center' }}>
                        <Typography sx={{ fontWeight: 800 }}>{customer.customer_name} Â· {customer.mobile}</Typography>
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
            {branchId && selectedServiceId && !pricesLoading && prices.length === 0 && (
              <Alert severity="warning">
                No active service prices loaded for {branchName}. Garments cannot be added until service_prices exist for this branch.
              </Alert>
            )}
            {branchId && selectedServiceId && !isStainRemovalService && prices.length > 0 && selectedServiceConfiguredPriceCount === 0 && (
              <Alert severity="warning">
                No active prices are configured for {activeServiceName} at {branchName}. Garments remain visible but disabled.
              </Alert>
            )}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
              <FabServiceTabs
                services={fabServices}
                selectedServiceId={selectedServiceId}
                lockedServiceId={batchId || !activeBatch || serviceTabsUnlocked || isAddServicePickerOpen ? null : selectedServiceId}
                onSelectService={selectServiceForEditing}
                removableServiceIds={editBatch || primaryServiceId ? additionalServiceIds.filter((serviceId) => !items.some((item) => item.service_id === serviceId)) : undefined}
                onRemoveService={editBatch || primaryServiceId ? removeUnsavedService : undefined}
              />
              {isAddServicePickerOpen && <Button type="button" size="small" onClick={cancelAddServicePicker}>Cancel</Button>}
            </Box>
            <Paper variant="outlined" sx={{ display: 'none' }}>
              <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }} noWrap>
                {activeItems.reduce((sum, item) => sum + item.quantity, 0)} pcs Â· {currentOrderId}
              </Typography>
            </Paper>
            <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }} noWrap>
              Active group: {activeServiceName} · Group Pieces {activeGroupPieces} · Group Subtotal ₹{activeGroupSubtotal.toFixed(2)} · Order Total {totalPieces} pcs / ₹{grandTotal.toFixed(2)}
            </Typography>
            </Box>

            <Box ref={garmentWorkspaceRef} sx={{ minHeight: 0, scrollMarginTop: 12 }}>
              <FabGarmentWorkspace
                selectedServiceId={selectedServiceId}
                garmentsByCategory={visibleGarmentsByCategory}
                quantityLookup={quantityLookup}
                priceLookup={priceLookup}
                canAddGarments={!orderLocked && !saving && !cartMutating && canEditFinancial}
                manualPriceService={isStainRemovalService}
                allowManualPriceForMissingPrice
                bagCount={bagCount}
                onBagCountChange={(value) => setBagCount(Math.max(1, Math.floor(value || 1)))}
                customName={customName}
                customCategory={customCategory}
                customQuantity={customQuantity}
                customRate={customRate}
                customNoPrint={customNoPrint}
                customNoCount={customNoCount}
                customError={customError}
                onGarmentClick={(garment) => void addGarment(garment)}
                onGarmentIncrease={(garment) => void addGarment(garment)}
                onGarmentDecrease={(garment) => {
                  const existing = items.find((item) => item.garment_item_id === garment.id && item.service_id === selectedServiceId && !item.is_custom);
                  if (existing) void changeItemQuantity(existing.tempId, -1);
                }}
                onCustomNameChange={setCustomName}
                onCustomCategoryChange={setCustomCategory}
                onCustomQuantityChange={setCustomQuantity}
                onCustomRateChange={setCustomRate}
                onCustomNoPrintChange={setCustomNoPrint}
                onCustomNoCountChange={setCustomNoCount}
                onAddCustomItem={() => void addCustomItem()}
                garmentScrollRef={mobileFloatingOrderViewEnabled ? garmentScrollRef : undefined}
                onGarmentScroll={mobileFloatingOrderViewEnabled ? (event) => {
                  garmentScrollTopRef.current = event.currentTarget.scrollTop;
                } : undefined}
                mobileFloatingOrderViewEnabled={mobileFloatingOrderViewEnabled}
              />
            </Box>
        </Box>

        <Box
          sx={{
            display: 'flex',
            minWidth: 0,
            maxWidth: '100%',
            width: '100%',
            minHeight: 0,
            height: { xs: mobileFloatingOrderViewEnabled ? (mobileOrderViewOpen ? 'min(68dvh, 680px)' : 'calc(56px + env(safe-area-inset-bottom))') : '100%', sm: '100%', lg: '100%' },
            maxHeight: { xs: mobileFloatingOrderViewEnabled && mobileOrderViewOpen ? 'calc(100dvh - env(safe-area-inset-bottom))' : 'none', sm: 'none', lg: 'none' },
            overflow: 'hidden',
            flexDirection: 'column',
            position: { xs: mobileFloatingOrderViewEnabled ? 'fixed' : 'static', sm: 'static', lg: 'static' },
            left: { xs: mobileFloatingOrderViewEnabled ? 6 : 'auto', sm: 'auto', lg: 'auto' },
            right: { xs: mobileFloatingOrderViewEnabled ? 6 : 'auto', sm: 'auto', lg: 'auto' },
            bottom: { xs: mobileFloatingOrderViewEnabled ? 0 : 'auto', sm: 'auto', lg: 'auto' },
            zIndex: { xs: mobileFloatingOrderViewEnabled ? 1200 : 'auto', sm: 'auto', lg: 'auto' },
            boxShadow: { xs: mobileFloatingOrderViewEnabled ? 4 : 'none', sm: 'none', lg: 'none' },
            pb: { xs: mobileFloatingOrderViewEnabled ? 'env(safe-area-inset-bottom)' : 0, sm: 0, lg: 0 },
            boxSizing: 'border-box',
          }}
        >
          <Paper
            component="button"
            type="button"
            aria-expanded={mobileOrderViewOpen}
            aria-label={mobileOrderViewOpen ? 'Collapse order view' : 'Expand order view'}
            onClick={() => setMobileOrderViewOpen((open) => !open)}
            sx={{
              display: { xs: mobileFloatingOrderViewEnabled ? 'flex' : 'none', sm: 'none', lg: 'none' },
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              width: '100%',
              minHeight: 56,
              px: 1.25,
              py: 0.65,
              border: 0,
              borderRadius: 1,
              color: 'text.primary',
              bgcolor: 'background.paper',
              textAlign: 'left',
              cursor: 'pointer',
              touchAction: 'manipulation',
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 950, lineHeight: 1.1 }}>Order View</Typography>
              <Typography variant="caption" color="text.secondary" noWrap>
                {totalPieces} pcs · {activeItems.length} lines
              </Typography>
            </Box>
            <Typography sx={{ fontWeight: 950, whiteSpace: 'nowrap' }}>₹{grandTotal.toFixed(2)}</Typography>
            {mobileOrderViewOpen ? <KeyboardArrowDownRoundedIcon aria-hidden="true" /> : <KeyboardArrowUpRoundedIcon aria-hidden="true" />}
          </Paper>

          {(!mobileFloatingOrderViewEnabled || mobileOrderViewOpen) && <>
          <Box sx={{ display: 'flex', minWidth: 0, minHeight: 0, flex: '1 1 auto', height: 'auto', flexDirection: 'column', overflow: 'hidden' }}>
          <FabOrderCartHeaderCards
            customer={selectedFabCustomer}
            orderId={currentOrderId}
            orderDateLabel={compactDate(orderDate)}
            branchName={branchName}
            activeBagLabel={selectedServiceId ? (serviceTabs.find((tab) => tab.id === selectedServiceId)?.bagLabel ?? `${currentOrderId} Â· ${activeServiceName} Â· Bag 1`) : 'Select a service'}
          />
          </Box>
          <Box sx={{ minHeight: 0, flex: '1 1 auto', overflow: 'hidden' }}>
          <FabOrderCart
            customer={selectedFabCustomer}
            orderId={currentOrderId}
            orderDateLabel={compactDate(orderDate)}
            branchName={branchName}
            orderDate={orderDate}
            items={activeItems}
            validationItems={cartItems}
            summary={{ pieces: totalPieces, subtotal, expressSurcharge, grandTotal }}
            paymentSummary={editBatch ? { totalPaid, balanceAmount, paymentStatus } : undefined}
            paymentNotice={
              financialEditDisabledReason
                ? financialEditDisabledReason
                : isPartiallyPaidEdit
                ? `â‚¹${totalPaid.toFixed(2)} has already been paid. The edited total cannot be lower than this amount.`
                : ''
            }
            canEditFinancial={canEditFinancial}
            canAddAnotherService
            canSaveOrderChanges={canSaveOrderChanges}
            canEditLocallyWithoutSave={canEditLocallyWithoutSave}
            deliveryType={deliveryType as FabDeliveryType}
            isExpressDelivery={isExpressDelivery}
            notes={notes}
            completed={saving || cartMutating}
            editingPriceKey={editingPriceKey}
            activeCartItemKey={activeCartItemKey ?? activeItems[0]?.key ?? null}
            serviceGroups={serviceTabs}
            activeServiceGroupId={selectedServiceId}
            activeGroupStatus={(orderLocked ? 'saved' : 'editing') as FabServiceGroupStatus}
            activeBagLabel={selectedServiceId ? (serviceTabs.find((tab) => tab.id === selectedServiceId)?.bagLabel ?? `${currentOrderId} Â· ${activeServiceName} Â· Bag 1`) : 'Select a service'}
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
            onIncrease={(key) => void changeItemQuantity(key, 1)}
            onDecrease={(key) => void changeItemQuantity(key, -1)}
            onQuantityChange={(key, quantity) => void setItemQuantity(key, quantity)}
            onIncreaseStains={() => undefined}
            onDecreaseStains={() => undefined}
            onDelete={(key) => void changeItemQuantity(key, -999999)}
            onActivateItem={setActiveCartItemKey}
            onSaveDraft={() => void saveOrder(false)}
            onSaveOrder={() => void saveOrder(true)}
            onAddAnotherGarment={mobileFloatingOrderViewEnabled ? () => setMobileOrderViewOpen(false) : undefined}
            onSelectServiceGroup={setSelectedServiceId}
            onEditOrder={() => setOrderLocked(false)}
            onAddAnotherService={() => {
              if (!canEditFinancial) {
                setError(financialEditDisabledReason);
                return;
              }
              if (!approvedServices.some((service) => !editBatch?.serviceOrders.some((order) => order.serviceId === service.id) && service.id !== primaryServiceId && !additionalServiceIds.includes(service.id))) {
                setError('No additional active services are available for this batch.');
                return;
              }
              setIsAddServicePickerOpen(true);
              setSnack('Select another service for this same customer batch.');
            }}
            onSaveConfirmedOrder={() => void saveOrder(false)}
            onCancelEdit={() => setOrderLocked(true)}
            showHeaderCards={false}
          />
          </Box>
          </>}
          </Box>
        </Box>
      </Box>
      <Fab
        variant="extended"
        color="primary"
        size="medium"
        aria-label="Jump to garments"
        onClick={() => garmentWorkspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        sx={{
          display: { xs: 'inline-flex', lg: 'none' },
          position: 'fixed',
          right: 16,
          bottom: 16,
          zIndex: (theme) => theme.zIndex.fab,
          fontWeight: 900,
          boxShadow: 4,
        }}
      >
        Garments
      </Fab>

      <Portal>
        <Snackbar
          open={Boolean(snack)}
          autoHideDuration={3000}
          onClose={() => setSnack('')}
          message={snack}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          sx={{ bottom: { xs: 72, lg: 24 } }}
        />
      </Portal>

      <PaymentWorkflowDialog
        open={paymentOpen}
        confirmedBatch={confirmedBatch}
        customerName={selectedCustomer?.customer_name ?? 'Customer'}
        customerMobile={selectedCustomer?.mobile ?? ''}
        customerAlternateMobile={selectedCustomer?.id ? selectedCustomer.alternate_mobile : undefined}
        branchName={branchName}
        branchId={branchId || null}
        orderDate={compactDate(orderDate)}
        onFinish={() => {
          setPaymentOpen(false);
          if (omConfirmedEditMode) {
            keepPaymentOpenAfterEditRefreshRef.current = false;
            window.sessionStorage.setItem('shopkeeper:in-process-refresh-token', String(Date.now()));
            navigate('/operations/in-process');
            return;
          }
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
        onClose={() => closeCustomerDialog(false)}
        onCancel={() => closeCustomerDialog(true)}
        onCustomerNameChange={(value) => setCustomerForm((current) => ({ ...current, customerName: value }))}
        onMobileChange={(value) => setCustomerForm((current) => ({ ...current, mobile: value }))}
        onAlternateMobileChange={(value) => setCustomerForm((current) => ({ ...current, alternateMobile: value }))}
        onAddressChange={(value) => setCustomerForm((current) => ({ ...current, addressLine1: value }))}
        onNotesChange={(value) => setCustomerForm((current) => ({ ...current, notes: value }))}
        onSave={() => void saveNewCustomer()}
      />

      <Dialog open={customerEditOpen} onClose={() => !customerEditSaving && setCustomerEditOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Edit Customer</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'grid', gap: 1.25, pt: 1 }}>
            {customerEditError && <Alert severity="error">{customerEditError}</Alert>}
            <TextField
              label="Customer Name"
              value={customerEditName}
              onChange={(event) => setCustomerEditName(event.target.value)}
              disabled={customerEditSaving}
            />
            <TextField
              label="Mobile Number"
              value={customerEditMobile}
              onChange={(event) => setCustomerEditMobile(event.target.value)}
              disabled={customerEditSaving}
              slotProps={{ htmlInput: { inputMode: 'numeric' } }}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomerEditOpen(false)} disabled={customerEditSaving}>Cancel</Button>
          <Button variant="contained" onClick={() => void saveCustomerEdit()} disabled={customerEditSaving}>
            {customerEditSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={discardOpen} onClose={() => setDiscardOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Discard Unsaved Order?</DialogTitle>
        <DialogContent>
          <Typography>You have an unfinished order draft. Discarding it will remove the local draft state only.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDiscardOpen(false)}>Keep Editing</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              resetWorkflow();
              setSearchMode('mobile');
            }}
          >
            Discard
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={customerSearchConfirmOpen} onClose={() => setCustomerSearchConfirmOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Unsaved Order</DialogTitle>
        <DialogContent>
          <Typography>You have an unsaved order. Opening Customer Search will leave this page.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomerSearchConfirmOpen(false)}>Stay Here</Button>
          <Button variant="contained" onClick={confirmOpenCustomerSearch}>Open Search</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(pendingDashboardLeavePath)} onClose={() => setPendingDashboardLeavePath(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Unsaved Order</DialogTitle>
        <DialogContent>
          <Typography>You have an unsaved order. Return to the dashboard?</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingDashboardLeavePath(null)}>Stay Here</Button>
          <Button variant="contained" onClick={confirmDashboardLeave}>Back to Dashboard</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(manualPriceGarment)} onClose={() => setManualPriceGarment(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{manualPriceKind === 'stain_removal' ? 'Stain Removal Manual Price' : 'Manual Price Required'}</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 1.25, pt: 1 }}>
          <Typography variant="caption" color="text.secondary">
            Service: {activeServiceName}
          </Typography>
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
            label="Quantity"
            type="number"
            size="small"
            value={manualQuantity}
            onChange={(event) => setManualQuantity(event.target.value)}
            slotProps={{ htmlInput: { min: 1, step: 1 } }}
            fullWidth
          />
          {manualPriceKind === 'stain_removal' && (
          <TextField
            label="Stain count"
            type="number"
            size="small"
            value={manualStainCount}
            onChange={(event) => setManualStainCount(event.target.value)}
            slotProps={{ htmlInput: { min: 1, step: 1 } }}
            fullWidth
          />
          )}
          <TextField
            label={manualPriceKind === 'stain_removal' ? 'Stain/removal note' : 'Price reason/note'}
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
