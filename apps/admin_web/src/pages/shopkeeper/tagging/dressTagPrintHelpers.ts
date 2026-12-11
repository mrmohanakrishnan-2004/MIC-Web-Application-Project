import type { GarmentPieceTag } from './garmentTagTypes';

export type DressTagPrintRow = {
  tag: GarmentPieceTag;
  serviceLabel: string;
  serviceSequence: number;
  serviceTotal: number;
  garmentLabel: string;
  garmentSequence: number;
  garmentTotal: number;
};

export type BagTagServiceSummaryRow = {
  serviceLabel: string;
  pieceCount: number;
};

const SERVICE_ABBREVIATION_MAP: Record<string, string> = {
  IRON: 'I',
  IRONING: 'I',
  DRYCLEAN: 'DC',
  DRYCLEANING: 'DC',
  DRYCLEANED: 'DC',
  LAUNDRYIRON: 'WI',
  WASHIRON: 'WI',
  WASHIRONING: 'WI',
  STEAMIRON: 'SI',
  STEAMIRONING: 'SI',
  SAREEPREPLEAT: 'SP',
  SPOTREMOVE: 'SR',
};

const SERVICE_PRINT_ORDER = ['I', 'DC', 'WI', 'SI', 'SP', 'SR'];

const normalizeToken = (value: string | null | undefined) => String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '');

export function formatTagDate(value: string) {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    return `${day}/${month}/${year}`;
  }

  const slashMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) return trimmed;

  const parsedDate = new Date(trimmed);
  if (!Number.isNaN(parsedDate.getTime())) {
    const day = String(parsedDate.getDate()).padStart(2, '0');
    const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
    const year = String(parsedDate.getFullYear());
    return `${day}/${month}/${year}`;
  }

  return trimmed;
}

export function formatTagCustomerName(value: string) {
  return String(value ?? '').trim().toUpperCase();
}

export function getDressServiceLabel(tag: Pick<GarmentPieceTag, 'serviceCode' | 'serviceName'>) {
  const normalizedCode = normalizeToken(tag.serviceCode);
  const normalizedName = normalizeToken(tag.serviceName);

  const mappedLabel =
    SERVICE_ABBREVIATION_MAP[normalizedCode] ??
    SERVICE_ABBREVIATION_MAP[normalizedName] ??
    (normalizedCode.length <= 4 ? normalizedCode : '') ??
    (normalizedName.length <= 4 ? normalizedName : '');

  return mappedLabel || normalizedCode || normalizedName || 'S';
}

function getDressServiceKey(tag: Pick<GarmentPieceTag, 'id' | 'serviceId' | 'serviceCode' | 'serviceName'>) {
  const serviceId = String(tag.serviceId ?? '').trim();
  if (serviceId) return `id:${serviceId}`;

  const serviceCode = normalizeToken(tag.serviceCode);
  if (serviceCode) return `code:${serviceCode}`;

  const serviceName = normalizeToken(tag.serviceName);
  if (serviceName) return `name:${serviceName}`;

  return `tag:${tag.id}`;
}

function getDressGarmentLabel(tag: Pick<GarmentPieceTag, 'garmentName' | 'serviceCode' | 'serviceName'>) {
  const garmentName = String(tag.garmentName ?? '').trim();
  return garmentName || getDressServiceLabel(tag);
}

function getDressGarmentKey(tag: Pick<GarmentPieceTag, 'id' | 'orderItemId' | 'sourceOrderItemId' | 'garmentName' | 'serviceId' | 'serviceCode' | 'serviceName'>) {
  const orderItemId = String(tag.orderItemId ?? '').trim();
  if (orderItemId) return `item:${orderItemId}`;

  const sourceOrderItemId = String(tag.sourceOrderItemId ?? '').trim();
  if (sourceOrderItemId) return `source:${sourceOrderItemId}`;

  const garmentName = normalizeToken(tag.garmentName);
  if (garmentName) return `garment:${garmentName}:${getDressServiceKey(tag)}`;

  return getDressServiceKey(tag);
}

export function buildDressTagPrintRows(tags: GarmentPieceTag[]): DressTagPrintRow[] {
  const serviceTotals = new Map<string, number>();
  const serviceSequence = new Map<string, number>();
  const serviceKeys = new Map<string, string>();
  const garmentTotals = new Map<string, number>();
  const garmentSequence = new Map<string, number>();
  const garmentKeys = new Map<string, string>();

  tags.forEach((tag) => {
    const serviceKey = getDressServiceKey(tag);
    const garmentKey = getDressGarmentKey(tag);
    serviceKeys.set(tag.id, serviceKey);
    garmentKeys.set(tag.id, garmentKey);
    serviceTotals.set(serviceKey, (serviceTotals.get(serviceKey) ?? 0) + 1);
    garmentTotals.set(garmentKey, (garmentTotals.get(garmentKey) ?? 0) + 1);
  });

  return tags
    .map((tag) => {
    const serviceKey = serviceKeys.get(tag.id) ?? getDressServiceKey(tag);
    const garmentKey = garmentKeys.get(tag.id) ?? getDressGarmentKey(tag);
    const nextServiceSequence = (serviceSequence.get(serviceKey) ?? 0) + 1;
    const nextGarmentSequence = (garmentSequence.get(garmentKey) ?? 0) + 1;
    serviceSequence.set(serviceKey, nextServiceSequence);
    garmentSequence.set(garmentKey, nextGarmentSequence);
    const garmentLabel = getDressGarmentLabel(tag);

    return {
      tag,
      serviceLabel: getDressServiceLabel(tag),
      serviceSequence: nextServiceSequence,
      serviceTotal: serviceTotals.get(serviceKey) ?? 1,
      garmentLabel,
      garmentSequence: nextGarmentSequence,
      garmentTotal: garmentTotals.get(garmentKey) ?? 1,
    };
  })
    .sort((left, right) => {
      const leftRank = getServicePrintOrderRank(left.serviceLabel);
      const rightRank = getServicePrintOrderRank(right.serviceLabel);
      if (leftRank !== rightRank) return leftRank - rightRank;
      if (left.serviceSequence !== right.serviceSequence) return left.serviceSequence - right.serviceSequence;
      return left.tag.orderNumber.localeCompare(right.tag.orderNumber);
    });
}

export function buildBagServiceSummaryRows(
  services: Array<{
    serviceCode: string | null;
    serviceName: string;
    pieceCount: number;
  }>,
): BagTagServiceSummaryRow[] {
  const summaryMap = new Map<string, BagTagServiceSummaryRow>();

  services.forEach((service) => {
    const label = getDressServiceLabel({
      serviceCode: service.serviceCode,
      serviceName: service.serviceName,
    });
    const key = normalizeToken(service.serviceCode) || normalizeToken(service.serviceName) || label;
    const nextCount = Number(service.pieceCount ?? 0);
    const current = summaryMap.get(key);
    summaryMap.set(key, {
      serviceLabel: current?.serviceLabel ?? label,
      pieceCount: (current?.pieceCount ?? 0) + nextCount,
    });
  });

  return Array.from(summaryMap.values()).sort((left, right) => {
    const leftRank = getServicePrintOrderRank(left.serviceLabel);
    const rightRank = getServicePrintOrderRank(right.serviceLabel);
    if (leftRank !== rightRank) return leftRank - rightRank;
    return left.serviceLabel.localeCompare(right.serviceLabel);
  });
}

function getServicePrintOrderRank(value: string) {
  const normalized = normalizeToken(value);
  const knownRank = SERVICE_PRINT_ORDER.indexOf(normalized);
  return knownRank >= 0 ? knownRank : SERVICE_PRINT_ORDER.length;
}
