import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../config/db.ts';
import { webPushSubscriptions } from '../db/schema.ts';
import { HttpError } from './auth.service.ts';

export type BrowserPushSubscription = {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
};

export class PushService {
  static async saveSubscription(params: {
    userId: string;
    subscription: BrowserPushSubscription;
    userAgent?: string | undefined;
  }) {
    const { endpoint, keys } = params.subscription ?? {};
    if (!endpoint?.trim() || !keys?.p256dh?.trim() || !keys?.auth?.trim()) {
      throw new HttpError(400, 'Invalid browser push subscription payload.');
    }

    await db
      .insert(webPushSubscriptions)
      .values({
        userId: params.userId,
        endpoint: endpoint.trim(),
        p256dh: keys.p256dh.trim(),
        auth: keys.auth.trim(),
        userAgent: params.userAgent ?? null,
        isActive: true,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: webPushSubscriptions.endpoint,
        set: {
          userId: params.userId,
          p256dh: keys.p256dh.trim(),
          auth: keys.auth.trim(),
          userAgent: params.userAgent ?? null,
          isActive: true,
          updatedAt: new Date(),
        },
      });
  }

  static async deactivateSubscription(userId: string, endpoint: string) {
    await db
      .update(webPushSubscriptions)
      .set({ isActive: false, updatedAt: new Date() })
      .where(
        and(
          eq(webPushSubscriptions.userId, userId),
          eq(webPushSubscriptions.endpoint, endpoint.trim())
        )
      );
  }

  static async deactivateAllForUser(userId: string) {
    await db
      .update(webPushSubscriptions)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(webPushSubscriptions.userId, userId));
  }

  static async getActiveSubscriptionsForUsers(userIds: string[]) {
    if (userIds.length === 0) return [];

    return db
      .select({
        id: webPushSubscriptions.id,
        endpoint: webPushSubscriptions.endpoint,
        p256dh: webPushSubscriptions.p256dh,
        auth: webPushSubscriptions.auth,
      })
      .from(webPushSubscriptions)
      .where(
        and(
          inArray(webPushSubscriptions.userId, userIds),
          eq(webPushSubscriptions.isActive, true)
        )
      );
  }
}