import {
  Address,
  DeliveryPartner,
  Order,
  OrderAssignment,
  OrderItem,
  Store,
  User,
} from '@prisma/client';

export type OrderWithDeliveryDetails = Order & {
  store: Store;
  deliveryAddress: Address;
  items: OrderItem[];
  user: Pick<User, 'id' | 'fullName' | 'phoneNumber'>;
  assignment: (OrderAssignment & { partner?: DeliveryPartner | null }) | null;
};

export interface DeliveryOrderTaskDto {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  store: {
    id: string;
    name: string;
    addressText: string;
    phone: string;
    latitude: number;
    longitude: number;
  };
  customerName: string;
  deliveryAddress: {
    contactPhone: string;
    houseNo: string;
    area: string;
    city: string;
    pincode: string;
    latitude: number;
    longitude: number;
  };
  pickupDistanceKm: number;
  dropDistanceKm: number;
  estimatedDeliveryMinutes: number;
  totalAmount: number;
  riderEarning: number;
  surgeBonus: number;
  paymentMethod: string;
  items: Array<{
    productName: string;
    brand: string;
    size: string;
    color: string;
    quantity: number;
    unitPrice: number;
  }>;
  deliveryOtp: string;
  placedAt: string;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Calculates great-circle Haversine distance in kilometers rounded to 1 decimal. */
export function calculateDistanceKm(
  lat1?: number | null,
  lon1?: number | null,
  lat2?: number | null,
  lon2?: number | null,
  fallbackKm = 1.2
): number {
  if (
    lat1 == null ||
    lon1 == null ||
    lat2 == null ||
    lon2 == null ||
    Number.isNaN(lat1) ||
    Number.isNaN(lon1) ||
    Number.isNaN(lat2) ||
    Number.isNaN(lon2)
  ) {
    return fallbackKm;
  }

  const earthRadiusKm = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = earthRadiusKm * c;
  return Math.max(0.2, Math.round(distance * 10) / 10);
}

export function calculateDefaultRiderEarning(dropDistanceKm: number): number {
  return Math.max(45, Math.round(40 + dropDistanceKm * 8));
}

export function toDeliveryOrderTaskDto(
  order: OrderWithDeliveryDetails,
  partnerLat?: number | null,
  partnerLng?: number | null
): DeliveryOrderTaskDto {
  const pickupDistanceKm =
    order.assignment?.pickupDistanceKm ??
    calculateDistanceKm(
      partnerLat,
      partnerLng,
      order.store.latitude,
      order.store.longitude,
      1.2
    );

  const dropDistanceKm =
    order.assignment?.dropDistanceKm ??
    calculateDistanceKm(
      order.store.latitude,
      order.store.longitude,
      order.deliveryAddress.latitude,
      order.deliveryAddress.longitude,
      2.4
    );

  const riderEarning = order.assignment
    ? Number(order.assignment.riderEarning)
    : calculateDefaultRiderEarning(dropDistanceKm);

  const surgeBonus = order.assignment ? Number(order.assignment.surgeBonus) : 0;

  return {
    orderId: order.id,
    orderNumber: order.id,
    orderStatus: order.orderStatus,
    store: {
      id: order.store.id,
      name: order.store.name,
      addressText: order.store.addressText,
      phone: order.store.phone,
      latitude: order.store.latitude,
      longitude: order.store.longitude,
    },
    customerName:
      order.user.fullName?.trim() ||
      order.user.phoneNumber ||
      'Customer',
    deliveryAddress: {
      contactPhone: order.deliveryAddress.contactPhone,
      houseNo: order.deliveryAddress.houseNo,
      area: order.deliveryAddress.area,
      city: order.deliveryAddress.city,
      pincode: order.deliveryAddress.pincode,
      latitude: order.deliveryAddress.latitude,
      longitude: order.deliveryAddress.longitude,
    },
    pickupDistanceKm,
    dropDistanceKm,
    estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    totalAmount: Number(order.totalAmount),
    riderEarning,
    surgeBonus,
    paymentMethod: order.paymentMethod === 'COD' ? 'COD' : 'PREPAID',
    items: order.items.map((item) => ({
      productName: item.productName,
      brand: item.brand,
      size: item.size,
      color: item.color,
      quantity: item.quantity,
      unitPrice: Number(item.unitPrice),
    })),
    // Never leak pickupOtp or customer deliveryOtp to the Delivery Partner DTO.
    deliveryOtp: '',
    placedAt:
      order.placedAt instanceof Date
        ? order.placedAt.toISOString()
        : String(order.placedAt),
  };
}
