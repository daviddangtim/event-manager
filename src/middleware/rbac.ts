// src/middlewares/rbac.middleware.ts
import type { Request, Response, NextFunction } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../config/db.ts';
import { permissions, rolePermissions, roles, userRoles } from '../db/schema.ts';

export function requirePermission(permissionSlug: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ message: 'Unauthorized' });
      }

      const [match] = await db
        .select({ slug: permissions.slug })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .innerJoin(rolePermissions, eq(roles.id, rolePermissions.roleId))
        .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
        .where(and(eq(userRoles.userId, userId), eq(permissions.slug, permissionSlug)))
        .limit(1);

      if (!match) {
        return res.status(403).json({ message: 'Forbidden' });
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}