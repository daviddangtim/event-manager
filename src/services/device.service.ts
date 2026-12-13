import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../config/db.ts';
import { deviceTokens } from '../db/schema.ts';
import { HttpError } from './auth.service.ts';

export class DeviceService {
  static async registerToken(params: {
    userId: string;
    token: string;
    platform: string;
  }) {
    const trimmedToken = params.token?.trim();
    if (!trimmedToken) {
      throw new HttpError(400, 'Push token is required.');
    }

    const normalizedPlatform =
      params.platform === 'ios' || params.platform === 'android'
        ? params.platform
        : 'android';

    await db
      .insert(deviceTokens)
      .values({
        userId: params.userId,
        token: trimmedToken,
        platform: normalizedPlatform,
        isActive: true,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: deviceTokens.token,
        set: {
          userId: params.userId,
          platform: normalizedPlatform,
          isActive: true,
          updatedAt: new Date(),
        },
      });
  }

  static async deactivateToken(userId: string, token: string) {
    await db
      .update(deviceTokens)
      .set({ isActive: false, updatedAt: new Date() })
      .where(
        and(
          eq(deviceTokens.userId, userId),
          eq(deviceTokens.token, token.trim())
        )
      );
  }

  static async deactivateAllForUser(userId: string) {
    await db
      .update(deviceTokens)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(deviceTokens.userId, userId));
  }

  static async getActiveTokensForUsers(userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) return [];

    const rows = await db
      .select({ token: deviceTokens.token })
      .from(deviceTokens)
      .where(
        and(
          inArray(deviceTokens.userId, userIds),
          eq(deviceTokens.isActive, true)
        )
      );

    return rows.map((r) => r.token);
  }
}