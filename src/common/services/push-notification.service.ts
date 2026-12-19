import fs from 'fs';
import path from 'path';
import { App, ServiceAccount, cert, getApps, initializeApp } from 'firebase-admin/app';
import { Messaging, getMessaging } from 'firebase-admin/messaging';
import { prisma } from '../../config/database';
import { env } from '../../config/env.config';
import { logger } from '../utils/logger';

export type FirebaseTargetApp = 'customer' | 'vendor' | 'delivery';

export interface PushMessagePayload {
  title: string;
  body: string;
  channelId: string;
  sound?: string;
  dataOnly?: boolean;
  data?: Record<string, string>;
}

/**
 * Sends real-time high-priority FCM push notifications across the 3 ModaRappid
 * Firebase projects (`modarappid-app`, `moda-vendor-app`, `delivery-app-588f7`)
 * while gracefully falling back when Service Account credentials are not yet mounted.
 */
export class PushNotificationService {
  private static apps: Partial<Record<FirebaseTargetApp, App>> = {};
  private static warnedMissing: Set<FirebaseTargetApp> = new Set();

  private static loadServiceAccount(
    target: FirebaseTargetApp
  ): ServiceAccount | null {
    const rawJsonMap: Record<FirebaseTargetApp, string | undefined> = {
      customer:
        env.FIREBASE_CUSTOMER_SERVICE_ACCOUNT_JSON ||
        env.FIREBASE_SERVICE_ACCOUNT_JSON,
      vendor:
        env.FIREBASE_VENDOR_SERVICE_ACCOUNT_JSON ||
        env.FIREBASE_SERVICE_ACCOUNT_JSON,
      delivery:
        env.FIREBASE_DELIVERY_SERVICE_ACCOUNT_JSON ||
        env.FIREBASE_SERVICE_ACCOUNT_JSON,
    };

    const rawJson = rawJsonMap[target]?.trim();
    if (rawJson) {
      try {
        return JSON.parse(rawJson) as ServiceAccount;
      } catch (err) {
        logger.warn(
          `Invalid inline Firebase JSON for '${target}': ${(err as Error).message}`
        );
      }
    }

    const pathCandidates: Array<string | undefined> = [
      target === 'customer'
        ? env.FIREBASE_CUSTOMER_SERVICE_ACCOUNT_PATH
        : target === 'vendor'
        ? env.FIREBASE_VENDOR_SERVICE_ACCOUNT_PATH
        : env.FIREBASE_DELIVERY_SERVICE_ACCOUNT_PATH,
      env.FIREBASE_SERVICE_ACCOUNT_PATH,
      path.resolve(process.cwd(), 'secrets', `firebase-${target}.json`),
      path.resolve(process.cwd(), `firebase-${target}.json`),
      path.resolve(process.cwd(), 'secrets', 'firebase-service-account.json'),
    ];

    for (const candidate of pathCandidates) {
      if (!candidate) continue;
      const resolved = path.isAbsolute(candidate)
        ? candidate
        : path.resolve(process.cwd(), candidate);
      if (fs.existsSync(resolved)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(resolved, 'utf-8'));
          return parsed as ServiceAccount;
        } catch (err) {
          logger.warn(
            `Failed reading Firebase Service Account '${resolved}': ${(err as Error).message}`
          );
        }
      }
    }

    return null;
  }

  private static getMessaging(
    target: FirebaseTargetApp
  ): Messaging | null {
    if (this.apps[target]) {
      return getMessaging(this.apps[target]!);
    }

    const existing = getApps().find((a) => a.name === target);
    if (existing) {
      this.apps[target] = existing;
      return getMessaging(existing);
    }

    const account = this.loadServiceAccount(target);
    if (!account) {
      if (!this.warnedMissing.has(target)) {
        this.warnedMissing.add(target);
        logger.warn(
          `Firebase Admin credentials not configured for '${target}'. Push skipped until secrets/firebase-${target}.json or FIREBASE_${target.toUpperCase()}_SERVICE_ACCOUNT_JSON is set.`
        );
      }
      return null;
    }

    const app = initializeApp(
      { credential: cert(account) },
      target
    );
    this.apps[target] = app;
    return getMessaging(app);
  }

  private static async sendRaw(
    target: FirebaseTargetApp,
    token: string | null | undefined,
    payload: PushMessagePayload
  ): Promise<{ sent: boolean; invalidToken: boolean }> {
    const cleanToken = token?.trim();
    if (!cleanToken) {
      return { sent: false, invalidToken: false };
    }

    const messaging = this.getMessaging(target);
    if (!messaging) {
      return { sent: false, invalidToken: false };
    }

    try {
      const baseData = {
        title: payload.title,
        body: payload.body,
        channelId: payload.channelId,
        ...(payload.sound ? { sound: payload.sound } : {}),
        ...(payload.data || {}),
      };

      await messaging.send(
        payload.dataOnly
          ? {
              token: cleanToken,
              data: baseData,
              android: {
                priority: 'high',
                ttl: 60 * 1000,
              },
            }
          : {
              token: cleanToken,
              data: baseData,
              notification: {
                title: payload.title,
                body: payload.body,
              },
              android: {
                priority: 'high',
                ttl: 60 * 1000,
                notification: {
                  channelId: payload.channelId,
                  sound: payload.sound || 'default',
                  priority: 'max',
                  defaultSound: payload.sound ? false : true,
                  defaultVibrateTimings: true,
                  visibility: 'public',
                  clickAction: 'FLUTTER_NOTIFICATION_CLICK',
                },
              },
            }
      );
      return { sent: true, invalidToken: false };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const invalidToken =
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token';
      logger.warn(
        `FCM push to '${target}' failed (${code || 'unknown'}): ${(err as Error).message}`
      );
      return { sent: false, invalidToken };
    }
  }

  static async sendToVendor(params: {
    vendorId: string;
    title: string;
    body: string;
    orderId?: string;
    type?: string;
  }): Promise<void> {
    try {
      const vendor = await prisma.vendor.findUnique({
        where: { id: params.vendorId },
        select: {
          id: true,
          fcmToken: true,
          isNotificationsEnabled: true,
          isAudioOrderAlerts: true,
        },
      });

      if (!vendor || !vendor.isNotificationsEnabled || !vendor.fcmToken) {
        return;
      }

      const shouldRing = vendor.isAudioOrderAlerts !== false;
      const result = await this.sendRaw('vendor', vendor.fcmToken, {
        title: params.title,
        body: params.body,
        channelId: 'vendor_order_ring_v2',
        sound: shouldRing ? 'order_ring' : 'default',
        dataOnly: false,
        data: {
          type: params.type || 'NEW_ORDER',
          orderId: params.orderId || '',
          ring: shouldRing ? 'true' : 'false',
          click_action: 'FLUTTER_NOTIFICATION_CLICK',
        },
      });

      if (result.invalidToken) {
        await prisma.vendor.update({
          where: { id: vendor.id },
          data: { fcmToken: null },
        });
      }
    } catch (err) {
      logger.warn(
        `sendToVendor push error for vendor ${params.vendorId}: ${(err as Error).message}`
      );
    }
  }

  static async sendToDeliveryPartner(params: {
    partnerId: string;
    title: string;
    body: string;
    orderId?: string;
    type?: string;
    extraData?: Record<string, string>;
  }): Promise<void> {
    try {
      const partner = await prisma.deliveryPartner.findUnique({
        where: { id: params.partnerId },
        select: { id: true, fcmToken: true },
      });

      if (!partner || !partner.fcmToken) {
        return;
      }

      const result = await this.sendRaw('delivery', partner.fcmToken, {
        title: params.title,
        body: params.body,
        channelId: 'rider_order_ring_v2',
        sound: 'order_ring',
        dataOnly: false,
        data: {
          type: params.type || 'DISPATCH_OFFER',
          orderId: params.orderId || '',
          ring: 'true',
          click_action: 'FLUTTER_NOTIFICATION_CLICK',
          ...(params.extraData || {}),
        },
      });

      if (result.invalidToken) {
        await prisma.deliveryPartner.update({
          where: { id: partner.id },
          data: { fcmToken: null },
        });
      }
    } catch (err) {
      logger.warn(
        `sendToDeliveryPartner push error for partner ${params.partnerId}: ${(err as Error).message}`
      );
    }
  }

  /**
   * Sends a single multicast FCM push batch to multiple delivery partners in parallel
   * (up to 500 tokens per request) and cleans up invalid tokens in bulk.
   */
  static async sendToDeliveryPartnersBatch(params: {
    targets: Array<{ partnerId: string; fcmToken: string | null | undefined }>;
    title: string;
    body: string;
    orderId?: string;
    type?: string;
    extraData?: Record<string, string>;
  }): Promise<{ sentCount: number; failedCount: number }> {
    const validTargets = params.targets
      .map((t) => ({ partnerId: t.partnerId, token: t.fcmToken?.trim() || '' }))
      .filter((t) => t.token.length > 0);

    if (validTargets.length === 0) {
      return { sentCount: 0, failedCount: 0 };
    }

    const messaging = this.getMessaging('delivery');
    if (!messaging) {
      return { sentCount: 0, failedCount: 0 };
    }

    let sentCount = 0;
    let failedCount = 0;
    const invalidPartnerIds: string[] = [];

    const chunkSize = 500;
    for (let i = 0; i < validTargets.length; i += chunkSize) {
      const chunk = validTargets.slice(i, i + chunkSize);
      const tokens = chunk.map((c) => c.token);
      try {
        const res = await messaging.sendEachForMulticast({
          tokens,
          notification: {
            title: params.title,
            body: params.body,
          },
          data: {
            title: params.title,
            body: params.body,
            channelId: 'rider_order_ring_v2',
            sound: 'order_ring',
            type: params.type || 'DISPATCH_OFFER',
            orderId: params.orderId || '',
            ring: 'true',
            click_action: 'FLUTTER_NOTIFICATION_CLICK',
            ...(params.extraData || {}),
          },
          android: {
            priority: 'high',
            ttl: 60 * 1000,
            notification: {
              channelId: 'rider_order_ring_v2',
              sound: 'order_ring',
              priority: 'max',
              defaultSound: false,
              defaultVibrateTimings: true,
              visibility: 'public',
              clickAction: 'FLUTTER_NOTIFICATION_CLICK',
            },
          },
        });

        sentCount += res.successCount;
        failedCount += res.failureCount;

        res.responses.forEach((resp, idx) => {
          if (!resp.success) {
            const code = resp.error?.code || '';
            if (
              code === 'messaging/registration-token-not-registered' ||
              code === 'messaging/invalid-registration-token'
            ) {
              invalidPartnerIds.push(chunk[idx].partnerId);
            }
          }
        });
      } catch (err) {
        failedCount += chunk.length;
        logger.warn(
          `Batch FCM push to delivery partners failed: ${(err as Error).message}`
        );
      }
    }

    if (invalidPartnerIds.length > 0) {
      await prisma.deliveryPartner
        .updateMany({
          where: { id: { in: invalidPartnerIds } },
          data: { fcmToken: null },
        })
        .catch(() => null);
    }

    return { sentCount, failedCount };
  }

  static async sendToCustomer(params: {
    userId: string;
    title: string;
    body: string;
    orderId?: string;
    status?: string;
    type?: 'ORDER' | 'OFFER' | 'SYSTEM';
  }): Promise<void> {
    try {
      await prisma.notification
        .create({
          data: {
            userId: params.userId,
            title: params.title,
            message: params.body,
            type: params.type || 'ORDER',
            orderId: params.orderId || null,
          },
        })
        .catch(() => null);

      const user = await prisma.user.findUnique({
        where: { id: params.userId },
        select: { id: true, fcmToken: true },
      });

      if (!user || !user.fcmToken) {
        return;
      }

      const result = await this.sendRaw('customer', user.fcmToken, {
        title: params.title,
        body: params.body,
        channelId: 'customer_orders',
        sound: 'default',
        data: {
          type: 'ORDER_STATUS',
          orderId: params.orderId || '',
          status: params.status || '',
        },
      });

      if (result.invalidToken) {
        await prisma.user.update({
          where: { id: user.id },
          data: { fcmToken: null },
        });
      }
    } catch (err) {
      logger.warn(
        `sendToCustomer push error for user ${params.userId}: ${(err as Error).message}`
      );
    }
  }
}
