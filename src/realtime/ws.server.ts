import type { Server as HttpServer, IncomingMessage } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { redis, redisSub } from '../config/redis.ts';
import { db } from '../config/db.ts';
import { users } from '../db/schema.ts';
import {
  MESSAGE_EVENT_CHANNEL,
  type MessageCreatedEvent,
} from '../services/message.service.ts';

interface AuthedSocket extends WebSocket {
  userId?: string;
  isAlive?: boolean;
}

const ONLINE_USERS_SET = 'online:users';
const socketsByUser = new Map<string, Set<AuthedSocket>>();

function extractToken(req: IncomingMessage): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const url = new URL(req.url ?? '', 'http://localhost');
  return url.searchParams.get('token');
}

export async function attachWebSocketServer(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  await redisSub.subscribe(MESSAGE_EVENT_CHANNEL);

  redisSub.on('message', (channel, rawPayload) => {
    if (channel !== MESSAGE_EVENT_CHANNEL) return;

    try {
      const event = JSON.parse(rawPayload) as MessageCreatedEvent;
      if (event.type !== 'MESSAGE_CREATED') return;

      const outbound = JSON.stringify(event);
      for (const recipientId of event.recipientUserIds) {
        const userSockets = socketsByUser.get(recipientId);
        if (!userSockets) continue;

        for (const client of userSockets) {
          if (client.readyState === WebSocket.OPEN) {
            client.send(outbound);
          }
        }
      }
    } catch (err) {
      console.error('[WS_FANOUT_FAILED]', err);
    }
  });

  wss.on('connection', async (ws: AuthedSocket, req) => {
    try {
      const token = extractToken(req);
      const secret = process.env.JWT_SECRET;
      if (!token || !secret) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const decoded = jwt.verify(token, secret) as { id?: string; sub?: string };
      const userId = decoded.id ?? decoded.sub;
      if (!userId) {
        ws.close(4001, 'Invalid token payload');
        return;
      }

      const [user] = await db
        .select({ id: users.id, isActive: users.isActive })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user || !user.isActive) {
        ws.close(4003, 'Account inactive');
        return;
      }

      ws.userId = user.id;
      ws.isAlive = true;

      let userSet = socketsByUser.get(user.id);
      if (!userSet) {
        userSet = new Set();
        socketsByUser.set(user.id, userSet);
      }
      userSet.add(ws);

      await redis.sadd(ONLINE_USERS_SET, user.id);
      ws.send(JSON.stringify({ type: 'CONNECTED', userId: user.id }));

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('close', async () => {
        const set = socketsByUser.get(user.id);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            socketsByUser.delete(user.id);
            await redis.srem(ONLINE_USERS_SET, user.id).catch(() => {});
          }
        }
      });
    } catch {
      ws.close(4001, 'Authentication failed');
    }
  });

  const interval = setInterval(() => {
    for (const client of wss.clients as Set<AuthedSocket>) {
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      client.ping();
    }
  }, 30_000);

  wss.on('close', () => {
    clearInterval(interval);
  });

  return wss;
}