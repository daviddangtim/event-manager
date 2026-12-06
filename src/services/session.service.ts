import { redis } from '../config/redis.ts'; 

const SESSION_TTL_SECONDS = 12 * 60 * 60;

export type ActiveSessionData = {
  userId: string;
  fullName: string;
  role: string | null;
  assignedGateId: number | null;
  loggedInAt: string;
};

export class SessionService {
  static async setActiveSession(session: ActiveSessionData) {
    try {
      const key = `session:user:${session.userId}`;
      await redis.set(key, JSON.stringify(session), 'EX', SESSION_TTL_SECONDS);
    } catch (err) {
      console.error('[SESSION_SET_FAILED]', err);
    }
  }

  static async touchSession(userId: string) {
    try {
      await redis.expire(`session:user:${userId}`, SESSION_TTL_SECONDS);
    } catch (err) {
      console.error('[SESSION_TOUCH_FAILED]', err);
    }
  }

  static async getActiveStaffCounts() {
    const counts = {
      usher: 0,
      registrar: 0,
      total: 0,
      activeUsers: [] as ActiveSessionData[],
    };

    try {
      const keys: string[] = [];
      let cursor = '0';

      do {
        const [nextCursor, batch] = await redis.scan(
          cursor,
          'MATCH',
          'session:user:*',
          'COUNT',
          100
        );
        cursor = nextCursor;
        keys.push(...batch);
      } while (cursor !== '0');

      if (keys.length === 0) {
        return counts;
      }

      const values = await redis.mget(...keys);

      for (const raw of values) {
        if (!raw) continue;

        const parsed = JSON.parse(raw) as ActiveSessionData;
        counts.activeUsers.push(parsed);
        counts.total += 1;

        if (parsed.role === 'usher') counts.usher += 1;
        if (parsed.role === 'registrar') counts.registrar += 1;
      }
    } catch (err) {
      console.error('[SESSION_READ_FAILED]', err);
    }

    return counts;
  }
  static async deleteSession(userId: string) {
      try {
        await redis.del(`session:user:${userId}`);
      } catch (err) {
        console.error('[SESSION_DELETE_FAILED]', err);
      }
    }
}