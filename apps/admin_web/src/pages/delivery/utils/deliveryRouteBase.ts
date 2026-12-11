import { useLocation } from 'react-router-dom';

const DELIVERY_PREVIEW_PREFIX = '/delivery-preview';
const DELIVERY_PROD_PREFIX = '/delivery';

export function useDeliveryRouteBase() {
  const { pathname } = useLocation();
  return pathname.startsWith(DELIVERY_PREVIEW_PREFIX) ? DELIVERY_PREVIEW_PREFIX : DELIVERY_PROD_PREFIX;
}

export function deliveryRoute(basePath: string, path = '') {
  if (!path) return basePath;
  return `${basePath}${path.startsWith('/') ? path : `/${path}`}`;
}
