import { DeliveryKycStatus, DeliveryPartner, OrderStatusEnum } from '@prisma/client';
import { prisma } from '../../config/database';
import { PushNotificationService } from '../../common/services/push-notification.service';
import { logger } from '../../common/utils/logger';
import { TrackingGateway } from '../tracking/tracking.gateway';
import {
  calculateDistanceKm,
  OrderWithDeliveryDetails,
  toDeliveryOrderTaskDto,
} from './delivery.utils';

interface DispatchWaveConfig {
  waveNumber: number;
  radiusKm: number;
  maxRiders: number;
  nextWaveDelayMs: number;
  includeMissingCoordsFallback: boolean;
}

interface ActiveDispatchState {
  orderId: string;
  waveIndex: number;
  offeredPartnerIds: Set<string>;
  pendingWavePartnerIds: Set<string>;
  timer?: NodeJS.Timeout;
  isProcessing: boolean;
}

const DISPATCH_WAVES: DispatchWaveConfig[] = [
  {
    waveNumber: 1,
    radiusKm: 2.5,
    maxRiders: 3,
    nextWaveDelayMs: 15_000,
    includeMissingCoordsFallback: false,
  },
  {
    waveNumber: 2,
    radiusKm: 5.0,
    maxRiders: 6,
    nextWaveDelayMs: 15_000,
    includeMissingCoordsFallback: false,
  },
  {
    waveNumber: 3,
    radiusKm: 15.0,
    maxRiders: 15,
    nextWaveDelayMs: 0,
    includeMissingCoordsFallback: true,
  },
];

const ELIGIBLE_DISPATCH_STATUSES: OrderStatusEnum[] = [
  OrderStatusEnum.ORDER_ACCEPTED,
  OrderStatusEnum.PREPARING_ORDER,
  OrderStatusEnum.READY_FOR_PICKUP,
];

const FRESH_HEARTBEAT_MS = 5 * 60 * 1000; // 5 minutes
const EARTH_KM_PER_LAT_DEG = 111.0;

/**
 * High-speed, non-blocking, wave-based delivery dispatch engine:
 * - Ranks riders by distance (60%), acceptance rate (20%), rating (15%), & live heartbeat (5%)
 * - Expands radius automatically in fast waves (0-2.5km -> 5km -> 15km/fallback)
 * - Immediately skips empty waves with zero delay
 * - Immediately triggers next wave when all riders in current wave reject
 * - Sends socket offers immediately, inserts notifications via single `createMany`,
 *   and sends FCM pushes via a single multicast batch (`sendEachForMulticast`)
 * - Broadcasts instant dismissal when an order is claimed or cancelled
 */
export class DispatchService {
  private static activeDispatches: Map<string, ActiveDispatchState> = new Map();

  /** Non-blocking entry point so vendor HTTP responses return immediately. */
  static enqueueOrderDispatch(orderId: string): void {
    const cleanId = orderId?.trim();
    if (!cleanId) return;

    setImmediate(() => {
      void DispatchService.startOrAdvanceDispatch(cleanId).catch((err) => {
        logger.warn(
          `Dispatch error for order ${cleanId}: ${(err as Error)?.message || err}`
        );
      });
    });
  }

  /** Cancels any pending wave timer and dismisses offers across other riders. */
  static onOrderClaimed(orderId: string, claimedByPartnerId: string): void {
    const state = DispatchService.activeDispatches.get(orderId);
    if (!state) return;

    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }

    const otherPartners = Array.from(state.offeredPartnerIds).filter(
      (id) => id !== claimedByPartnerId
    );
    DispatchService.activeDispatches.delete(orderId);

    if (otherPartners.length > 0) {
      TrackingGateway.emitDispatchOfferClaimed(
        otherPartners,
        orderId,
        claimedByPartnerId
      );
      logger.info(
        `Order ${orderId} claimed by ${claimedByPartnerId}; dismissed stale offer for ${otherPartners.length} rider(s)`
      );
    }
  }

  /** Cancels dispatch and dismisses stale offers when an order is cancelled. */
  static onOrderCancelled(orderId: string): void {
    const state = DispatchService.activeDispatches.get(orderId);
    if (!state) return;

    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }

    const offered = Array.from(state.offeredPartnerIds);
    DispatchService.activeDispatches.delete(orderId);

    if (offered.length > 0) {
      TrackingGateway.emitDispatchOfferClaimed(offered, orderId);
    }
  }

  /** Instant re-dispatch if all riders in the current wave have rejected. */
  static onOrderRejected(orderId: string, partnerId: string): void {
    const state = DispatchService.activeDispatches.get(orderId);
    if (!state) return;

    state.pendingWavePartnerIds.delete(partnerId);
    if (
      state.pendingWavePartnerIds.size === 0 &&
      state.waveIndex < DISPATCH_WAVES.length &&
      !state.isProcessing
    ) {
      if (state.timer) {
        clearTimeout(state.timer);
        state.timer = undefined;
      }
      logger.info(
        `All riders in wave ${state.waveIndex} rejected order ${orderId}; advancing to next wave immediately`
      );
      setImmediate(() => {
        void DispatchService.runNextWave(orderId);
      });
    }
  }

  private static async startOrAdvanceDispatch(orderId: string): Promise<void> {
    let state = DispatchService.activeDispatches.get(orderId);
    if (!state) {
      state = {
        orderId,
        waveIndex: 0,
        offeredPartnerIds: new Set<string>(),
        pendingWavePartnerIds: new Set<string>(),
        isProcessing: false,
      };
      DispatchService.activeDispatches.set(orderId, state);
    }

    if (state.isProcessing) return;
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }

    // If order already exhausted all waves previously, do a clean fresh pass for newly online riders
    if (state.waveIndex >= DISPATCH_WAVES.length) {
      state.waveIndex = 0;
    }

    await DispatchService.runNextWave(orderId);
  }

  private static async runNextWave(orderId: string): Promise<void> {
    const state = DispatchService.activeDispatches.get(orderId);
    if (!state || state.isProcessing) return;

    state.isProcessing = true;
    try {
      const fullOrder = (await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          store: true,
          deliveryAddress: true,
          items: true,
          user: { select: { id: true, fullName: true, phoneNumber: true } },
          assignment: { include: { partner: true } },
        },
      })) as OrderWithDeliveryDetails | null;

      if (
        !fullOrder ||
        fullOrder.assignment ||
        !ELIGIBLE_DISPATCH_STATUSES.includes(fullOrder.orderStatus)
      ) {
        DispatchService.clearState(orderId);
        return;
      }

      const rejections = await prisma.orderRejection.findMany({
        where: { orderId },
        select: { partnerId: true },
      });
      const excludedIds = new Set<string>([
        ...rejections.map((r) => r.partnerId),
        ...state.offeredPartnerIds,
      ]);

      // Advance through waves immediately if a wave has 0 matching riders
      while (state.waveIndex < DISPATCH_WAVES.length) {
        const wave = DISPATCH_WAVES[state.waveIndex];
        state.waveIndex += 1;

        const candidates = await DispatchService.findRankedCandidates({
          order: fullOrder,
          wave,
          excludedIds: Array.from(excludedIds),
        });

        if (candidates.length === 0) {
          continue;
        }

        const selected = candidates.slice(0, wave.maxRiders);
        state.pendingWavePartnerIds = new Set(selected.map((c) => c.partner.id));
        for (const c of selected) {
          state.offeredPartnerIds.add(c.partner.id);
          excludedIds.add(c.partner.id);
        }

        await DispatchService.notifySelectedRiders({
          order: fullOrder,
          selected,
          waveNumber: wave.waveNumber,
        });

        if (wave.nextWaveDelayMs > 0 && state.waveIndex < DISPATCH_WAVES.length) {
          state.timer = setTimeout(() => {
            state.timer = undefined;
            void DispatchService.runNextWave(orderId);
          }, wave.nextWaveDelayMs);
          state.timer.unref?.();
        }
        return;
      }

      logger.info(
        `Dispatch finished all waves for order ${orderId} (total offered: ${state.offeredPartnerIds.size})`
      );
    } catch (err) {
      logger.warn(
        `Unable to run dispatch wave for order ${orderId}: ${(err as Error).message}`
      );
    } finally {
      const latest = DispatchService.activeDispatches.get(orderId);
      if (latest) {
        latest.isProcessing = false;
      }
    }
  }

  private static async findRankedCandidates(params: {
    order: OrderWithDeliveryDetails;
    wave: DispatchWaveConfig;
    excludedIds: string[];
  }): Promise<Array<{ partner: DeliveryPartner; distanceKm: number; score: number }>> {
    const { order, wave, excludedIds } = params;
    const storeLat = order.store.latitude;
    const storeLng = order.store.longitude;
    const hasStoreCoords =
      typeof storeLat === 'number' &&
      typeof storeLng === 'number' &&
      !Number.isNaN(storeLat) &&
      !Number.isNaN(storeLng);

    const baseWhere = {
      isOnline: true,
      isAvailable: true,
      kycStatus: DeliveryKycStatus.VERIFIED,
      ...(excludedIds.length > 0 ? { id: { notIn: excludedIds } } : {}),
    };

    let partners: DeliveryPartner[] = [];

    if (hasStoreCoords && !wave.includeMissingCoordsFallback) {
      // Fast SQL bounding-box pre-filter before exact Haversine ranking
      const latDelta = wave.radiusKm / EARTH_KM_PER_LAT_DEG;
      const cosLat = Math.max(0.1, Math.cos((storeLat * Math.PI) / 180));
      const lngDelta = wave.radiusKm / (EARTH_KM_PER_LAT_DEG * cosLat);

      partners = await prisma.deliveryPartner.findMany({
        where: {
          ...baseWhere,
          latitude: { gte: storeLat - latDelta, lte: storeLat + latDelta },
          longitude: { gte: storeLng - lngDelta, lte: storeLng + lngDelta },
        },
        take: 40,
      });
    } else {
      // Wide fallback wave (covers partners with missing GPS coordinates too)
      partners = await prisma.deliveryPartner.findMany({
        where: baseWhere,
        take: 50,
      });
    }

    if (partners.length === 0) return [];

    const now = Date.now();
    const storeCity = (order.store.city || '').trim().toLowerCase();

    const scored = partners
      .map((partner) => {
        const hasPartnerCoords =
          partner.latitude != null &&
          partner.longitude != null &&
          !Number.isNaN(partner.latitude) &&
          !Number.isNaN(partner.longitude);

        const distanceKm = hasPartnerCoords
          ? calculateDistanceKm(
              partner.latitude,
              partner.longitude,
              storeLat,
              storeLng,
              wave.radiusKm
            )
          : wave.radiusKm;

        if (!wave.includeMissingCoordsFallback && hasPartnerCoords && distanceKm > wave.radiusKm) {
          return null;
        }

        const isSocketLive = TrackingGateway.isPartnerSocketOnline(partner.id);
        const lastSeenMs = TrackingGateway.getPartnerLastSeen(partner.id);
        const isFresh =
          isSocketLive ||
          (lastSeenMs != null && now - lastSeenMs <= FRESH_HEARTBEAT_MS) ||
          now - partner.updatedAt.getTime() <= FRESH_HEARTBEAT_MS;

        const cityMatches =
          storeCity.length > 0 &&
          (partner.cityZone || '').trim().toLowerCase() === storeCity;

        // Weighted score: Distance (60%) + Acceptance Rate (20%) + Rating (15%) + Freshness (5%)
        const distanceScore = Math.max(0, 1 - distanceKm / Math.max(1, wave.radiusKm));
        const acceptanceScore = Math.min(1, Math.max(0, (partner.acceptanceRate || 90) / 100));
        const ratingScore = Math.min(1, Math.max(0, (partner.rating || 4.5) / 5));
        const freshnessScore = isSocketLive ? 1 : isFresh ? 0.6 : 0;
        const cityBonus = cityMatches ? 0.15 : 0;

        const score =
          distanceScore * 0.6 +
          acceptanceScore * 0.2 +
          ratingScore * 0.15 +
          freshnessScore * 0.05 +
          cityBonus;

        return { partner, distanceKm, score };
      })
      .filter(
        (item): item is { partner: DeliveryPartner; distanceKm: number; score: number } =>
          item !== null
      );

    scored.sort((a, b) => b.score - a.score || a.distanceKm - b.distanceKm);
    return scored;
  }

  private static async notifySelectedRiders(params: {
    order: OrderWithDeliveryDetails;
    selected: Array<{ partner: DeliveryPartner; distanceKm: number; score: number }>;
    waveNumber: number;
  }): Promise<void> {
    const { order, selected, waveNumber } = params;
    const offerTitle = 'New Pickup Order! 🛵';

    // 1. Instant non-blocking WebSocket broadcast to wave riders
    const sampleDto = toDeliveryOrderTaskDto(
      order,
      selected[0].partner.latitude,
      selected[0].partner.longitude
    );
    const basePayout = Math.round(sampleDto.riderEarning + sampleDto.surgeBonus);
    const offerBody = `${order.store.name} → ${order.deliveryAddress.area} • Earn ₹${basePayout}`;

    for (const candidate of selected) {
      const dto = toDeliveryOrderTaskDto(
        order,
        candidate.partner.latitude,
        candidate.partner.longitude
      );
      TrackingGateway.emitDispatchOffer(candidate.partner.id, {
        ...(dto as unknown as Record<string, unknown>),
        waveNumber,
      });
    }

    // 2. Single DB batch insert + single FCM multicast push in parallel
    await Promise.allSettled([
      prisma.deliveryNotification.createMany({
        data: selected.map((candidate) => ({
          partnerId: candidate.partner.id,
          title: offerTitle,
          message: offerBody,
          category: 'order',
          orderId: order.id,
        })),
      }),
      PushNotificationService.sendToDeliveryPartnersBatch({
        targets: selected.map((c) => ({
          partnerId: c.partner.id,
          fcmToken: c.partner.fcmToken,
        })),
        title: offerTitle,
        body: offerBody,
        orderId: order.id,
        type: 'DISPATCH_OFFER',
        extraData: {
          storeName: order.store.name,
          dropArea: order.deliveryAddress.area,
          payout: String(basePayout),
          waveNumber: String(waveNumber),
        },
      }),
    ]);

    logger.info(
      `Dispatched ${order.orderStatus} order ${order.id} (wave ${waveNumber}) to ${selected.length} ranked rider(s)`
    );
  }

  private static clearState(orderId: string): void {
    const state = DispatchService.activeDispatches.get(orderId);
    if (state?.timer) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }
    DispatchService.activeDispatches.delete(orderId);
  }
}
