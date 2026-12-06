import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { db } from '../config/db.ts';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { users, roles, userRoles } from '../db/schema.ts';
import { AuditService } from './audit.service.ts';
import { SessionService } from './session.service.ts';

dotenv.config();

const ALLOWED_CREATED_ROLES = ['registrar', 'usher'] as const;
type AllowedCreatedRole = (typeof ALLOWED_CREATED_ROLES)[number];

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type RegisterStaffInput = {
  fullName: string;
  email: string;
  password: string;
  role: string;
  assignedGateId?: number | null | undefined;
  actorUserId?: string | null | undefined;
};

export class AuthService {
  static async login(email: string, pass: string) {
      const normalizedEmail = email.trim().toLowerCase();
  
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
  
      if (!user) {
        throw { statusCode: 401, message: 'Invalid credentials' };
      }
  
      const isValid = await bcrypt.compare(pass, user.passwordHash);
      if (!isValid) {
        throw { statusCode: 401, message: 'Invalid credentials' };
      }
  
      const assignedRoles = await db
        .select({ name: roles.name })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(eq(userRoles.userId, user.id));
  
      const roleNames = assignedRoles.map((r) => r.name);
      const primaryRole = roleNames[0] ?? null;
  
      const token = jwt.sign(
        {
          id: user.id,
          email: user.email,
          role: primaryRole,
          roles: roleNames,
          assignedGateId: user.assignedGateId,
        },
        process.env.JWT_SECRET!,
        { expiresIn: '12h' }
      );

      await SessionService.setActiveSession({
        userId: user.id,
        fullName: user.fullName,
        role: primaryRole,
        assignedGateId: user.assignedGateId,
        loggedInAt: new Date().toISOString(),
      });
  
      return {
        token,
        role: primaryRole,
        roles: roleNames,
        fullName: user.fullName,
      };
    }

  static async registerStaff(input: RegisterStaffInput) {
      const { fullName, email, password, role, assignedGateId, actorUserId } = input;
  
      if (typeof fullName !== 'string' || !fullName.trim()) {
        throw new HttpError(400, 'fullName is required.');
      }
  
      if (typeof email !== 'string' || !email.trim()) {
        throw new HttpError(400, 'email is required.');
      }
  
      if (typeof password !== 'string' || password.length < 8) {
        throw new HttpError(400, 'password is required and must be at least 8 characters.');
      }
  
      const normalizedRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
      if (!ALLOWED_CREATED_ROLES.includes(normalizedRole as AllowedCreatedRole)) {
        throw new HttpError(
          400,
          `role must be one of: ${ALLOWED_CREATED_ROLES.join(', ')}.`
        );
      }
  
      let normalizedGateId: number | null = null;
      if (
        normalizedRole === 'usher' &&
        assignedGateId !== undefined &&
        assignedGateId !== null
      ) {
        const parsedGate = Number(assignedGateId);
        if (!Number.isInteger(parsedGate) || parsedGate < 1 || parsedGate > 5) {
          throw new HttpError(400, 'assignedGateId must be an integer between 1 and 5.');
        }
        normalizedGateId = parsedGate;
      }
  
      const [targetRole] = await db
        .select({ id: roles.id, name: roles.name })
        .from(roles)
        .where(eq(roles.name, normalizedRole))
        .limit(1);
  
      if (!targetRole) {
        throw new HttpError(400, `Role '${normalizedRole}' is not configured in the database.`);
      }
  
      const normalizedEmail = email.trim().toLowerCase();
  
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
  
      if (existing.length > 0) {
        throw new HttpError(409, 'A user with this email already exists.');
      }
  
      const passwordHash = await bcrypt.hash(password, 10);
  
      const createdUser = await db.transaction(async (tx) => {
            const [insertedUser] = await tx
              .insert(users)
              .values({
                fullName: fullName.trim(),
                email: normalizedEmail,
                passwordHash,
                assignedGateId: normalizedRole === 'usher' ? normalizedGateId : null,
              })
              .returning({
                id: users.id,
                fullName: users.fullName,
                email: users.email,
                assignedGateId: users.assignedGateId,
                createdAt: users.createdAt,
              });
      
            if (!insertedUser) {
              throw new HttpError(500, 'Failed to create user record.');
            }
      
            await tx.insert(userRoles).values({
              userId: insertedUser.id,
              roleId: targetRole.id,
            });
      
            return insertedUser;
          });
      
    await AuditService.record({
        actorUserId: actorUserId ?? null,
        action: 'STAFF_REGISTERED',
        target: createdUser.email,
        metadata: {
          createdUserId: createdUser.id,
          role: targetRole.name,
          assignedGateId: createdUser.assignedGateId,
        },
      });
  
      return {
        ...createdUser,
        role: targetRole.name,
      };
    }
}