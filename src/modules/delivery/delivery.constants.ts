import { DeliveryVehicleType } from '@prisma/client';
import { OrderStatus, OrderStatusType } from '../../common/constants/order-status';

export const DELIVERY_ROLE = 'DELIVERY_PARTNER' as const;

export const VALID_DELIVERY_TRANSITIONS: Record<string, OrderStatusType[]> = {
  [OrderStatus.ORDER_ACCEPTED]: [OrderStatus.PARTNER_ASSIGNED],
  [OrderStatus.PREPARING_ORDER]: [OrderStatus.PARTNER_ASSIGNED],
  [OrderStatus.READY_FOR_PICKUP]: [OrderStatus.PARTNER_ASSIGNED],
  [OrderStatus.PARTNER_ASSIGNED]: [OrderStatus.PICKED_UP, OrderStatus.CANCELLED],
  [OrderStatus.PICKED_UP]: [OrderStatus.OUT_FOR_DELIVERY, OrderStatus.CANCELLED],
  [OrderStatus.OUT_FOR_DELIVERY]: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
};

export const DELIVERY_VEHICLE_TYPES = ['BIKE', 'SCOOTER', 'EV', 'CYCLE'] as const;

export function normalizeDeliveryPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }
  return raw.trim().replace(/\s+/g, '');
}

export function mapVehicleTypeToEnum(raw?: string | null): DeliveryVehicleType {
  switch ((raw || '').trim().toUpperCase()) {
    case 'SCOOTER':
      return DeliveryVehicleType.SCOOTER;
    case 'EV':
      return DeliveryVehicleType.EV;
    case 'CYCLE':
      return DeliveryVehicleType.CYCLE;
    case 'BIKE':
    default:
      return DeliveryVehicleType.BIKE;
  }
}

export function mapEnumToVehicleLabel(vehicleType: DeliveryVehicleType): string {
  switch (vehicleType) {
    case DeliveryVehicleType.SCOOTER:
      return 'Scooter';
    case DeliveryVehicleType.EV:
      return 'EV';
    case DeliveryVehicleType.CYCLE:
      return 'Cycle';
    case DeliveryVehicleType.BIKE:
    default:
      return 'Bike';
  }
}
