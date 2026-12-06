import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from '../config/db.ts';
import {
  users,
  gates,
  roles,
  permissions,
  rolePermissions,
  userRoles,
} from '../db/schema.ts';
import bcrypt from 'bcrypt';

const superAdmin = {
  fullName: 'System Super Admin',
  email: process.env.SUPER_ADMIN_EMAIL ?? 'superadmin@event.com',
  password: process.env.SUPER_ADMIN_PASSWORD ?? 'AdminPass123!',
};

const usher = {
  fullName: 'Somto Chukwu',
  email: 'usher1@event.com',
  password: 'password123',
  assignedGateId: 1,
};

const roleDefs = [
  { name: 'super_admin', description: 'Full system access' },
  { name: 'registrar', description: 'Registers attendees' },
  { name: 'usher', description: 'Operates gate check-ins' },
];

const permDefs = [
  { slug: 'staff:register', description: 'Create registrar and usher accounts' },
  { slug: 'attendees:write', description: 'Register single or bulk attendees' },
  { slug: 'attendees:read', description: 'View attendees' },
  { slug: 'checkins:operate', description: 'Verify check-ins, pull manifest, and sync batch' },
  { slug: 'admin:observe', description: 'View active staff sessions and audit logs' },
  { slug: 'users:manage', description: 'Update user status and reassign usher gates' },
];

const grants: Record<string, string[]> = {
  super_admin: [
    'staff:register',
    'attendees:write',
    'attendees:read',
    'checkins:operate',
    'admin:observe',
    'users:manage',
  ],
  registrar: ['attendees:write', 'attendees:read'],
  usher: ['attendees:read', 'checkins:operate'],
};

async function upsertUserWithRole(
  userInput: { fullName: string; email: string; password: string; assignedGateId?: number },
  roleId: string | undefined
) {
  const normalizedEmail = userInput.email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(userInput.password, 10);

  await db
    .insert(users)
    .values({
      fullName: userInput.fullName,
      email: normalizedEmail,
      passwordHash,
      ...(userInput.assignedGateId !== undefined
        ? { assignedGateId: userInput.assignedGateId }
        : {}),
    })
    .onConflictDoNothing({ target: users.email });

  const [seededUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (seededUser && roleId) {
    await db
      .insert(userRoles)
      .values({
        userId: seededUser.id,
        roleId,
      })
      .onConflictDoNothing();
  }
}

async function seed() {
  // 1. Gates (seed all 5 gates if your gate validation allows 1..5)
  await db
    .insert(gates)
    .values([
      { id: 1, name: 'Gate 1' },
      { id: 2, name: 'Gate 2' },
      { id: 3, name: 'Gate 3' },
      { id: 4, name: 'Gate 4' },
      { id: 5, name: 'Gate 5' },
    ])
    .onConflictDoNothing();

  // 2. Roles & permissions
  await db.insert(roles).values(roleDefs).onConflictDoNothing();
  await db.insert(permissions).values(permDefs).onConflictDoNothing();

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);

  const roleMap = new Map(allRoles.map((r) => [r.name, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.slug, p.id]));

  const links: Array<{ roleId: string; permissionId: string }> = [];
  for (const [roleName, slugs] of Object.entries(grants)) {
    const roleId = roleMap.get(roleName);
    if (!roleId) continue;
    for (const slug of slugs) {
      const permissionId = permMap.get(slug);
      if (permissionId) {
        links.push({ roleId, permissionId });
      }
    }
  }

  if (links.length > 0) {
    await db.insert(rolePermissions).values(links).onConflictDoNothing();
  }

  // 3. Seed Super Admin + test Usher
  await upsertUserWithRole(superAdmin, roleMap.get('super_admin'));
  await upsertUserWithRole(usher, roleMap.get('usher'));

  console.log(`Seeded Super Admin: ${superAdmin.email}`);
  console.log(`Seeded Usher: ${usher.email}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});