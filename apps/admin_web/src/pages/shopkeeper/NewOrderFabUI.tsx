import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Alert,
  MenuItem,
  Paper,
  Snackbar,
  TextField,
  Typography,
} from '@mui/material';

import { FabCustomerToolbar } from './fab-ui/FabCustomerToolbar';
import { FabGarmentWorkspace } from './fab-ui/FabGarmentWorkspace';
import { FabNewCustomerDialog } from './fab-ui/FabNewCustomerDialog';
import { FabOrderCart } from './fab-ui/FabOrderCart';
import { FabServiceTabs } from './fab-ui/FabServiceTabs';
import { calculateCartTotals, validatePriceDraft } from './fab-ui/cartPricing';
import { fabUiBranch, fabUiCustomer, fabUiGarments, fabUiOrderId, fabUiServices } from './fab-ui/fabUiMockData';
import type {
  FabCartItem,
  FabCustomCategory,
  FabCustomer,
  FabDeliveryType,
  FabGarment,
  FabGarmentCategory,
  FabSearchMode,
  FabServiceGroup,
  FabServiceGroupTab,
} from './fab-ui/fabUiTypes';

const defaultOrderDate = '2026-07-17';
const firstGroupId = 'group-1';
const stainRemovalServiceId = 'svc-stain-removal';

const BRANCH_CODE_MAP: Record<string, string> = {
  'T-Nagar': 'TN',
  'T. Nagar': 'TN',
  'Chromepet Branch 1': 'CM1',
  'Chromepet Branch 2': 'CM2',
};

const SERVICE_CODE_MAP: Record<string, string> = {
  'svc-ironing': 'I',
  'svc-washing': 'W',
  'svc-wash-iron': 'WI',
  'svc-dry-clean': 'DC',
  'svc-steam': 'SI',
  'svc-saree-pre': 'PR',
  'svc-stain-removal': 'SR',
};

const initialItems: FabCartItem[] = [
  { key: 'men-shirt|svc-ironing', garmentId: 'men-shirt', garmentName: 'Shirt', category: 'Men', serviceId: 'svc-ironing', serviceLabel: 'Ironing', quantity: 2, defaultUnitPrice: 25, unitPrice: 25, isPriceOverridden: false },
  { key: 'men-pant|svc-ironing', garmentId: 'men-pant', garmentName: 'Pant', category: 'Men', serviceId: 'svc-ironing', serviceLabel: 'Ironing', quantity: 1, defaultUnitPrice: 25, unitPrice: 25, isPriceOverridden: false },
];

const getBranchCode = (branchName: string) => BRANCH_CODE_MAP[branchName] ?? branchName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);

const getServiceCode = (serviceId: string) => SERVICE_CODE_MAP[serviceId] ?? 'XX';

const formatSequence = (sequence: number) => String(sequence).padStart(4, '0');

const formatServiceOrderId = (branchName: string, serviceId: string, sequence: number) =>
  `${getBranchCode(branchName)}-${getServiceCode(serviceId)}${formatSequence(sequence)}`;

const makeServiceGroup = (id: string, serviceId = '', serviceOrderId = ''): FabServiceGroup => {
  const serviceName = fabUiServices.find((service) => service.id === serviceId)?.label ?? 'Service';
  return { id, serviceOrderId, serviceId, serviceName, bagCount: 1, items: [], status: 'draft' };
};

const formatOrderDateLabel = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(
    new Date(year, month - 1, day),
  );
};

function groupGarments() {
  return fabUiGarments.reduce<Record<FabGarmentCategory, FabGarment[]>>(
    (acc, garment) => {
      acc[garment.category].push(garment);
      return acc;
    },
    { Men: [], Women: [], Kids: [], Household: [] },
  );
}

const summarizeItems = (items: FabCartItem[], express = false) =>
  calculateCartTotals(items, express, { countNoCountItems: false });

const summarizeStains = (items: FabCartItem[]) => items.reduce((sum, item) => sum + (item.stainCount ?? 0), 0);

const cloneGroup = (group: FabServiceGroup): FabServiceGroup => ({
  ...group,
  items: group.items.map((item) => ({ ...item })),
});

const getNextServiceOrderId = (branchName: string, serviceId: string, groups: FabServiceGroup[]) => {
  const prefix = `${getBranchCode(branchName)}-${getServiceCode(serviceId)}`;
  const usedSequences = groups
    .map((group) => group.serviceOrderId)
    .filter((id) => id.startsWith(prefix))
    .map((id) => Number(id.slice(prefix.length)))
    .filter((sequence) => Number.isInteger(sequence) && sequence > 0);
  let nextSequence = 1;
  while (usedSequences.includes(nextSequence)) nextSequence += 1;
  return formatServiceOrderId(branchName, serviceId, nextSequence);
};

export default function NewOrderFabUI() {
  const garmentsByCategory = useMemo(() => groupGarments(), []);
  const [searchMode, setSearchMode] = useState<FabSearchMode>('mobile');
  const [searchValue, setSearchValue] = useState('9876543210');
  const [selectedCustomer, setSelectedCustomer] = useState<FabCustomer | null>(fabUiCustomer);
  const [serviceGroups, setServiceGroups] = useState<FabServiceGroup[]>([
    { ...makeServiceGroup(firstGroupId, 'svc-ironing', formatServiceOrderId(fabUiBranch, 'svc-ironing', 1)), items: initialItems, status: 'draft' },
  ]);
  const [activeServiceGroupId, setActiveServiceGroupId] = useState(firstGroupId);
  const [savedSnapshots, setSavedSnapshots] = useState<Record<string, FabServiceGroup>>({});
  const [deliveryType, setDeliveryType] = useState<FabDeliveryType>('customer_pickup');
  const [isExpressDelivery, setIsExpressDelivery] = useState(false);
  const [orderDate, setOrderDate] = useState(defaultOrderDate);
  const [notes, setNotes] = useState('');
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [address, setAddress] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<FabCustomCategory>('Other');
  const [customQuantity, setCustomQuantity] = useState('1');
  const [customRate, setCustomRate] = useState('');
  const [customNoPrint, setCustomNoPrint] = useState(false);
  const [customNoCount, setCustomNoCount] = useState(false);
  const [customError, setCustomError] = useState('');
  const [editingPriceKey, setEditingPriceKey] = useState<string | null>(null);
  const [activeCartItemKey, setActiveCartItemKey] = useState<string | null>(null);
  const [changeServiceOpen, setChangeServiceOpen] = useState(false);
  const [changeServiceId, setChangeServiceId] = useState(fabUiServices[1]?.id ?? fabUiServices[0]?.id ?? '');
  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  const activeGroup = serviceGroups.find((group) => group.id === activeServiceGroupId) ?? serviceGroups[0];
  const selectedServiceId = activeGroup?.serviceId ?? fabUiServices[0]?.id ?? '';
  const cartItems = activeGroup?.items ?? [];
  const bagCount = activeGroup?.bagCount ?? 1;
  const groupEditable = activeGroup?.status !== 'saved';

  const priceLookup = useMemo(() => {
    const entries: Record<string, number> = {};
    fabUiGarments.forEach((garment) => {
      Object.entries(garment.prices).forEach(([serviceId, price]) => {
        entries[`${garment.id}:${serviceId}`] = price;
      });
    });
    return entries;
  }, []);

  const quantityLookup = useMemo(() => {
    const entries: Record<string, number> = {};
    cartItems.forEach((item) => {
      entries[`${item.garmentId}:${item.serviceId}`] = item.quantity;
    });
    return entries;
  }, [cartItems]);

  const groupSummary = useMemo(() => summarizeItems(cartItems, isExpressDelivery), [cartItems, isExpressDelivery]);
  const orderSummary = useMemo(() => {
    const flattened = serviceGroups.flatMap((group) => group.items);
    return calculateCartTotals(flattened, isExpressDelivery, { countNoCountItems: false });
  }, [isExpressDelivery, serviceGroups]);
  const orderStains = useMemo(
    () => serviceGroups.reduce((sum, group) => sum + (group.serviceId === stainRemovalServiceId ? summarizeStains(group.items) : 0), 0),
    [serviceGroups],
  );
  const bagLabelLookup = useMemo(() => {
    const labels: Record<string, string> = {};
    serviceGroups.forEach((group) => {
      const groupBagCount = Math.max(1, group.bagCount);
      const groupLabels = Array.from({ length: groupBagCount }, (_, index) =>
        `${group.serviceOrderId || fabUiOrderId} · ${group.serviceName} · Bag ${index + 1} of ${groupBagCount}`,
      );
      labels[group.id] = groupLabels.join(' / ');
    });
    return labels;
  }, [serviceGroups]);

  const serviceGroupTabs: FabServiceGroupTab[] = useMemo(
    () =>
      serviceGroups.map((group) => ({
        id: group.id,
        serviceOrderId: group.serviceOrderId || fabUiOrderId,
        label: group.serviceName,
        pieces: summarizeItems(group.items).pieces,
        status: group.status,
        bagLabel: bagLabelLookup[group.id] ?? `${group.serviceOrderId || fabUiOrderId} · ${group.serviceName} · Bag 1 of ${Math.max(1, group.bagCount)}`,
        bagCount: Math.max(1, group.bagCount),
        totalStains: group.serviceId === stainRemovalServiceId ? summarizeStains(group.items) : undefined,
      })),
    [bagLabelLookup, serviceGroups],
  );

  const activeBagLabel =
    serviceGroupTabs.find((group) => group.id === activeServiceGroupId)?.bagLabel ??
    `${activeGroup?.serviceOrderId || fabUiOrderId} · ${activeGroup?.serviceName ?? 'Service'} · Bag 1 of ${Math.max(1, activeGroup?.bagCount ?? 1)}`;
  const orderDateLabel = formatOrderDateLabel(orderDate);
  const isStainRemovalSelected = selectedServiceId === stainRemovalServiceId;
  const lockedServiceId = cartItems.length > 0 && activeGroup?.status !== 'editing' ? selectedServiceId : null;

  const updateActiveGroup = (updater: (group: FabServiceGroup) => FabServiceGroup) => {
    setServiceGroups((current) => current.map((group) => (group.id === activeServiceGroupId ? updater(group) : group)));
  };

  const markOrderDirty = () => {
    if (orderConfirmed) setHasUnsavedChanges(true);
  };

  const searchCustomer = () => {
    if (searchMode === 'mobile' && searchValue.replace(/\D/g, '').length === 10) {
      setSelectedCustomer(fabUiCustomer);
      return;
    }
    if (searchMode === 'name' && searchValue.trim().length >= 2) {
      setSelectedCustomer(fabUiCustomer);
      return;
    }
    if (searchMode === 'customerId' && searchValue.trim().length >= 3) {
      setSelectedCustomer(fabUiCustomer);
    }
  };

  const selectService = (serviceId: string) => {
    if (!activeGroup || !groupEditable) return;
    if (cartItems.length > 0 && activeGroup.status !== 'editing') return;
    const serviceName = fabUiServices.find((service) => service.id === serviceId)?.label ?? 'Service';
    const serviceOrderId =
      activeGroup.serviceOrderId && activeGroup.serviceId === serviceId
        ? activeGroup.serviceOrderId
        : getNextServiceOrderId(fabUiBranch, serviceId, serviceGroups.filter((group) => group.id !== activeServiceGroupId));
    updateActiveGroup((group) => ({
      ...group,
      serviceOrderId,
      serviceId,
      serviceName,
      items: group.items.map((item) => ({
        ...item,
        stainCount: serviceId === stainRemovalServiceId ? Math.max(1, item.stainCount || 1) : 0,
      })),
    }));
    markOrderDirty();
  };

  const addGarment = (garment: FabGarment) => {
    if (!selectedCustomer || !groupEditable) return;
    const price = garment.prices[selectedServiceId];
    if (price === undefined) return;
    const serviceLabel = activeGroup?.serviceName ?? 'Service';
    updateActiveGroup((group) => {
      const index = group.items.findIndex((item) => item.garmentId === garment.id && item.serviceId === group.serviceId);
      if (index >= 0) {
        setActiveCartItemKey(group.items[index].key);
        return {
          ...group,
          items: group.items.map((item, idx) => (idx === index ? { ...item, quantity: item.quantity + 1 } : item)),
        };
      }
      const key = `${group.id}|${garment.id}|${group.serviceId}`;
      setActiveCartItemKey(key);
      return {
        ...group,
        items: [
          ...group.items,
          {
            key,
            garmentId: garment.id,
            garmentName: garment.name,
            category: garment.category,
            serviceId: group.serviceId,
            serviceLabel,
            quantity: 1,
            defaultUnitPrice: price,
            unitPrice: price,
            isPriceOverridden: false,
            stainCount: group.serviceId === stainRemovalServiceId ? 1 : 0,
          },
        ],
      };
    });
    markOrderDirty();
  };

  const setQuantity = (key: string, delta: number) => {
    if (!groupEditable) return;
    setActiveCartItemKey(key);
    updateActiveGroup((group) => {
      const index = group.items.findIndex((item) => item.key === key);
      if (index < 0) return group;
      const nextQuantity = group.items[index].quantity + delta;
      if (nextQuantity > 0) {
        return { ...group, items: group.items.map((item) => (item.key === key ? { ...item, quantity: nextQuantity } : item)) };
      }
      const nextItems = group.items.filter((item) => item.key !== key);
      const nextActive = nextItems[index]?.key ?? nextItems[index - 1]?.key ?? null;
      setActiveCartItemKey(nextActive);
      return { ...group, items: nextItems };
    });
    markOrderDirty();
  };

  const deleteItem = (key: string) => {
    if (!groupEditable) return;
    updateActiveGroup((group) => {
      const index = group.items.findIndex((item) => item.key === key);
      const nextItems = group.items.filter((item) => item.key !== key);
      if (activeCartItemKey === key) setActiveCartItemKey(nextItems[index]?.key ?? nextItems[index - 1]?.key ?? null);
      return { ...group, items: nextItems };
    });
    if (editingPriceKey === key) setEditingPriceKey(null);
    markOrderDirty();
  };

  const updateCartPrice = (key: string, unitPrice: number) => {
    if (!groupEditable) return;
    setActiveCartItemKey(key);
    updateActiveGroup((group) => ({
      ...group,
      items: group.items.map((item) =>
        item.key === key
          ? { ...item, unitPrice, isPriceOverridden: item.defaultUnitPrice !== unitPrice, priceUnavailable: false }
          : item,
      ),
    }));
    setEditingPriceKey(null);
    markOrderDirty();
  };

  const resetCartPrice = (key: string) => {
    if (!groupEditable) return;
    setActiveCartItemKey(key);
    updateActiveGroup((group) => ({
      ...group,
      items: group.items.map((item) =>
        item.key === key
          ? { ...item, unitPrice: item.defaultUnitPrice, isPriceOverridden: false, priceUnavailable: false }
          : item,
      ),
    }));
    markOrderDirty();
  };

  const updateItemStainCount = (key: string, delta: number) => {
    if (!groupEditable || selectedServiceId !== stainRemovalServiceId) return;
    setActiveCartItemKey(key);
    updateActiveGroup((group) => ({
      ...group,
      items: group.items.map((item) =>
        item.key === key ? { ...item, stainCount: Math.max(1, (item.stainCount ?? 1) + delta) } : item,
      ),
    }));
    markOrderDirty();
  };

  const addCustomItem = () => {
    if (!groupEditable) return;
    const name = customName.trim();
    const quantity = Number(customQuantity);
    const rate = Number(customRate);
    if (!name) {
      setCustomError('Enter item name');
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      setCustomError('Quantity must be at least 1');
      return;
    }
    const rateError = validatePriceDraft(customRate);
    if (rateError) {
      setCustomError(rateError);
      return;
    }
    const serviceLabel = activeGroup?.serviceName ?? 'Service';
    const normalizedName = name.toLowerCase();
    updateActiveGroup((group) => {
      const index = group.items.findIndex(
        (item) =>
          item.isCustom &&
          item.garmentName.trim().toLowerCase() === normalizedName &&
          item.serviceId === group.serviceId &&
          item.unitPrice === rate &&
          item.category === customCategory &&
          Boolean(item.noPrint) === customNoPrint &&
          Boolean(item.noCount) === customNoCount,
      );
      if (index >= 0) {
        setActiveCartItemKey(group.items[index].key);
        return { ...group, items: group.items.map((item, itemIndex) => (itemIndex === index ? { ...item, quantity: item.quantity + quantity } : item)) };
      }
      const key = `${group.id}|custom-${Date.now()}|${group.serviceId}`;
      setActiveCartItemKey(key);
      return {
        ...group,
        items: [
          ...group.items,
          {
            key,
            garmentId: key,
            garmentName: name,
            category: customCategory,
            serviceId: group.serviceId,
            serviceLabel,
            quantity,
            defaultUnitPrice: rate,
            unitPrice: rate,
            isPriceOverridden: false,
            stainCount: group.serviceId === stainRemovalServiceId ? 1 : 0,
            isCustom: true,
            noPrint: customNoPrint,
            noCount: customNoCount,
          },
        ],
      };
    });
    setCustomName('');
    setCustomCategory('Other');
    setCustomQuantity('1');
    setCustomRate('');
    setCustomNoPrint(false);
    setCustomNoCount(false);
    setCustomError('');
    markOrderDirty();
  };

  const saveActiveGroup = () => {
    if (!selectedCustomer || cartItems.length === 0 || editingPriceKey || cartItems.some((item) => item.priceUnavailable)) return;
    updateActiveGroup((group) => ({ ...group, status: 'saved' }));
    setOrderConfirmed(true);
    setHasUnsavedChanges(false);
    setSuccessMessage('Order Confirmed Successfully');
  };

  const saveConfirmedOrder = () => {
    if (!orderConfirmed || editingPriceKey) return;
    if (serviceGroups.some((group) => group.items.some((item) => item.priceUnavailable))) return;
    setServiceGroups((current) =>
      current.map((group) => (group.items.length > 0 ? { ...group, status: 'saved' } : group)),
    );
    setSavedSnapshots({});
    setHasUnsavedChanges(false);
    setSuccessMessage('Order Updated Successfully');
  };

  const editOrder = () => {
    if (!activeGroup) return;
    setSavedSnapshots((current) => ({ ...current, [activeGroup.id]: cloneGroup(activeGroup) }));
    updateActiveGroup((group) => ({ ...group, status: 'editing' }));
  };

  const cancelEdit = () => {
    const snapshot = savedSnapshots[activeServiceGroupId];
    if (snapshot) {
      setServiceGroups((current) => current.map((group) => (group.id === activeServiceGroupId ? cloneGroup(snapshot) : group)));
    } else {
      updateActiveGroup((group) => ({ ...group, status: 'saved' }));
    }
    setEditingPriceKey(null);
    setSavedSnapshots((current) => {
      const next = { ...current };
      delete next[activeServiceGroupId];
      return next;
    });
    setHasUnsavedChanges(false);
  };

  const addAnotherService = () => {
    const nextId = `group-${Date.now()}`;
    const nextGroup = makeServiceGroup(nextId);
    setServiceGroups((current) => [...current, nextGroup]);
    setActiveServiceGroupId(nextId);
    setActiveCartItemKey(null);
    setEditingPriceKey(null);
    setCustomName('');
    setCustomCategory('Other');
    setCustomQuantity('1');
    setCustomRate('');
    setCustomNoPrint(false);
    setCustomNoCount(false);
    setCustomError('');
    markOrderDirty();
  };

  const confirmServiceChange = () => {
    const newService = fabUiServices.find((service) => service.id === changeServiceId);
    if (!newService) return;
    const nextServiceOrderId =
      changeServiceId === activeGroup?.serviceId
        ? activeGroup.serviceOrderId
        : getNextServiceOrderId(fabUiBranch, changeServiceId, serviceGroups.filter((group) => group.id !== activeServiceGroupId));
    updateActiveGroup((group) => ({
      ...group,
      serviceOrderId: nextServiceOrderId,
      serviceId: newService.id,
      serviceName: newService.label,
      items: group.items.map((item) => {
        const nextStainCount = newService.id === stainRemovalServiceId ? 1 : 0;
        if (item.isCustom) return { ...item, serviceId: newService.id, serviceLabel: newService.label, stainCount: nextStainCount };
        const nextPrice = priceLookup[`${item.garmentId}:${newService.id}`];
        if (nextPrice === undefined) {
          return {
            ...item,
            serviceId: newService.id,
            serviceLabel: newService.label,
            stainCount: nextStainCount,
            priceUnavailable: true,
          };
        }
        return {
          ...item,
          serviceId: newService.id,
          serviceLabel: newService.label,
          defaultUnitPrice: nextPrice,
          unitPrice: nextPrice,
          isPriceOverridden: false,
          stainCount: nextStainCount,
          priceUnavailable: false,
        };
      }),
    }));
    setChangeServiceOpen(false);
    markOrderDirty();
  };

  const affectedLines = cartItems.length;
  const affectedPieces = groupSummary.pieces;
  const pendingChangeServiceOrderId =
    changeServiceId === activeGroup?.serviceId
      ? activeGroup.serviceOrderId
      : getNextServiceOrderId(fabUiBranch, changeServiceId, serviceGroups.filter((group) => group.id !== activeServiceGroupId));

  return (
    <Box
      sx={{
        width: '100%',
        height: 'calc(100dvh - 72px)',
        minHeight: 0,
        p: { xs: 1, md: 1 },
        boxSizing: 'border-box',
        overflow: 'hidden',
      }}
    >
      <Box sx={{ height: '100%', minHeight: 0, display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 0.5 }}>
        <FabCustomerToolbar
          branchName={fabUiBranch}
          orderId={activeGroup?.serviceOrderId || fabUiOrderId}
          orderDateLabel={orderDateLabel}
          customer={selectedCustomer}
          searchMode={searchMode}
          searchValue={searchValue}
          onSearchModeChange={setSearchMode}
          onSearchValueChange={setSearchValue}
          onSearch={searchCustomer}
          onAddNew={() => setNewCustomerOpen(true)}
          onClear={() => {
            setSearchValue('');
            setSelectedCustomer(null);
          }}
        />

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: '1fr', lg: 'minmax(0, 1fr) minmax(420px, 470px)' },
            gap: 0.75,
            minHeight: 0,
            minWidth: 0,
            overflow: 'hidden',
            alignItems: 'stretch',
          }}
        >
          <Box sx={{ display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 0.5, minHeight: 0, minWidth: 0, overflow: 'hidden' }}>
            <Box sx={{ display: 'grid', gap: 0.4, minWidth: 0 }}>
              <Paper variant="outlined" sx={{ p: 0.5, borderRadius: 1, overflow: 'hidden', minWidth: 0 }}>
                <FabServiceTabs
                  services={fabUiServices}
                  selectedServiceId={selectedServiceId}
                  lockedServiceId={lockedServiceId}
                  onSelectService={selectService}
                />
              </Paper>
              <Typography sx={{ fontSize: 12, color: 'text.secondary', fontWeight: 700 }}>
                Active service: {activeGroup?.serviceName} · Order ID {activeGroup?.serviceOrderId || fabUiOrderId}
                {' '}Â· {bagCount} {bagCount === 1 ? 'bag' : 'bags'}
                {isStainRemovalSelected ? ` Â· Stains ${summarizeStains(cartItems)}` : ''}
                {' '}Â· Group Pieces {groupSummary.pieces} Â· Group Subtotal â‚¹{groupSummary.subtotal.toFixed(2)} Â· Order Total {orderSummary.pieces} pcs / â‚¹{orderSummary.grandTotal.toFixed(2)}
                {orderStains > 0 ? ` Â· Order Stains ${orderStains}` : ''}
              </Typography>
            </Box>

            <FabGarmentWorkspace
              selectedServiceId={selectedServiceId}
              garmentsByCategory={garmentsByCategory}
              quantityLookup={quantityLookup}
              priceLookup={priceLookup}
              bagCount={bagCount}
              onBagCountChange={(value) => {
                updateActiveGroup((group) => ({ ...group, bagCount: Math.max(1, value) }));
                markOrderDirty();
              }}
              customName={customName}
              customCategory={customCategory}
              customQuantity={customQuantity}
              customRate={customRate}
              customNoPrint={customNoPrint}
              customNoCount={customNoCount}
              customError={groupEditable ? customError : 'Click Edit Order to modify this saved service group'}
              onGarmentClick={addGarment}
              onCustomNameChange={(value) => {
                setCustomName(value);
                setCustomError('');
              }}
              onCustomCategoryChange={setCustomCategory}
              onCustomQuantityChange={(value) => {
                setCustomQuantity(value);
                setCustomError('');
              }}
              onCustomRateChange={(value) => {
                setCustomRate(value);
                setCustomError('');
              }}
              onCustomNoPrintChange={setCustomNoPrint}
              onCustomNoCountChange={setCustomNoCount}
              onAddCustomItem={addCustomItem}
            />
          </Box>

          <FabOrderCart
            orderDate={orderDate}
            items={cartItems}
            summary={orderSummary}
            deliveryType={deliveryType}
            isExpressDelivery={isExpressDelivery}
            onOrderDateChange={(value) => {
              setOrderDate(value);
              markOrderDirty();
            }}
            notes={notes}
            completed={false}
            editingPriceKey={editingPriceKey}
            activeCartItemKey={activeCartItemKey}
            serviceGroups={serviceGroupTabs}
            activeServiceGroupId={activeServiceGroupId}
            activeGroupStatus={activeGroup?.status ?? 'draft'}
            activeBagLabel={activeBagLabel}
            activeServiceLabel={activeGroup?.serviceName ?? 'Service'}
            showStainControls={isStainRemovalSelected}
            orderConfirmed={orderConfirmed}
            hasUnsavedChanges={hasUnsavedChanges}
            onSelectServiceGroup={(groupId) => {
              setActiveServiceGroupId(groupId);
              setActiveCartItemKey(null);
              setEditingPriceKey(null);
            }}
            onDeliveryTypeChange={(value) => {
              setDeliveryType(value);
              markOrderDirty();
            }}
            onExpressDeliveryChange={(value) => {
              setIsExpressDelivery(value);
              markOrderDirty();
            }}
            onNotesChange={(value) => {
              setNotes(value);
              markOrderDirty();
            }}
            onStartPriceEdit={(key) => {
              if (!groupEditable) return;
              setActiveCartItemKey(key);
              setEditingPriceKey(key);
            }}
            onCancelPriceEdit={() => setEditingPriceKey(null)}
            onConfirmPriceEdit={updateCartPrice}
            onResetPrice={resetCartPrice}
            onIncrease={(key) => setQuantity(key, 1)}
            onDecrease={(key) => setQuantity(key, -1)}
            onIncreaseStains={(key) => updateItemStainCount(key, 1)}
            onDecreaseStains={(key) => updateItemStainCount(key, -1)}
            onDelete={deleteItem}
            onActivateItem={setActiveCartItemKey}
            onSaveOrder={saveActiveGroup}
            onEditOrder={editOrder}
            onAddAnotherService={addAnotherService}
            onSaveConfirmedOrder={saveConfirmedOrder}
            onCancelEdit={cancelEdit}
            onChangeService={() => {
              setChangeServiceId(fabUiServices.find((service) => service.id !== selectedServiceId)?.id ?? selectedServiceId);
              setChangeServiceOpen(true);
            }}
          />
        </Box>
      </Box>

      <FabNewCustomerDialog
        open={newCustomerOpen}
        customerName={customerName}
        mobile={mobile}
        alternateMobile={alternateMobile}
        address={address}
        notes={customerNotes}
        onClose={() => setNewCustomerOpen(false)}
        onCancel={() => {
          setNewCustomerOpen(false);
          setCustomerName('');
          setMobile('');
          setAlternateMobile('');
          setAddress('');
          setCustomerNotes('');
        }}
        onCustomerNameChange={setCustomerName}
        onMobileChange={setMobile}
        onAlternateMobileChange={setAlternateMobile}
        onAddressChange={setAddress}
        onNotesChange={setCustomerNotes}
        onSave={() => {
          const nextCustomer: FabCustomer = {
            id: `cust-${Date.now()}`,
            customerId: `CUS-${String(Date.now()).slice(-6)}`,
            name: customerName || 'New Customer',
            mobile: mobile || '0000000000',
            alternateMobile,
            address,
            notes: customerNotes,
          };
          setSelectedCustomer(nextCustomer);
          setNewCustomerOpen(false);
        }}
      />

      <Dialog open={changeServiceOpen} onClose={() => setChangeServiceOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Change service for this group?</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 1.25, pt: 1 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
            <Box>
              <Typography variant="caption" color="text.secondary">Current Order ID</Typography>
              <Typography sx={{ fontWeight: 900 }}>{activeGroup?.serviceOrderId || fabUiOrderId}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">New Order ID</Typography>
              <Typography sx={{ fontWeight: 900, color: 'primary.dark' }}>{pendingChangeServiceOrderId}</Typography>
            </Box>
          </Box>
          <Typography variant="body2">Current Service: {activeGroup?.serviceName}</Typography>
          <TextField
            select
            size="small"
            label="New Service"
            value={changeServiceId}
            onChange={(event) => setChangeServiceId(event.target.value)}
            fullWidth
          >
            {fabUiServices.map((service) => (
              <MenuItem key={service.id} value={service.id}>{service.label}</MenuItem>
            ))}
          </TextField>
          <Typography variant="body2">
            {affectedLines} garment lines and {affectedPieces} total pieces will change service. Default prices will be recalculated. Quantities remain unchanged.
          </Typography>
          <Typography variant="caption" color="warning.dark" sx={{ fontWeight: 900 }}>
            Changing the service will generate a new service-specific Order ID.
          </Typography>
          {changeServiceId === stainRemovalServiceId && selectedServiceId !== stainRemovalServiceId && (
            <Typography variant="caption" color="warning.dark" sx={{ fontWeight: 800 }}>
              Changing to Stain Removal will initialize each garment line with one stain.
            </Typography>
          )}
          {selectedServiceId === stainRemovalServiceId && changeServiceId !== stainRemovalServiceId && (
            <Typography variant="caption" color="warning.dark" sx={{ fontWeight: 800 }}>
              Changing away from Stain Removal will remove the recorded garment stain counts.
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setChangeServiceOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={confirmServiceChange} disabled={changeServiceId === selectedServiceId}>
            Change Service
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(successMessage)}
        autoHideDuration={2600}
        onClose={() => setSuccessMessage('')}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity="success" variant="filled" onClose={() => setSuccessMessage('')}>
          {successMessage}
        </Alert>
      </Snackbar>
    </Box>
  );
}


