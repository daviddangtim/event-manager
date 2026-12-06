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

const password = 'password123';
const email = 'usher1@event.com';
const fullName = 'Somto Chukwu';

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
];

const grants: Record<string, string[]> = {
  super_admin: ['staff:register', 'attendees:write', 'attendees:read', 'checkins:operate'],
  registrar: ['attendees:write', 'attendees:read'],
  usher: ['attendees:read', 'checkins:operate'],
};

async function seed() {
  // 1. Gate
  await db.insert(gates).values({ id: 1, name: 'Main Gate' }).onConflictDoNothing();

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

  // 3. User (remove `role: 'usher'` if you dropped `users.role` from schema.ts)
  const passwordHash = await bcrypt.hash(password, 10);
  await db
    .insert(users)
    .values({
      fullName,
      email,
      passwordHash,
    })
    .onConflictDoNothing();

  // 4. Assign 'usher' role in user_roles
  const [seededUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const usherRoleId = roleMap.get('usher');

  if (seededUser && usherRoleId) {
    await db
      .insert(userRoles)
      .values({
        userId: seededUser.id,
        roleId: usherRoleId,
      })
      .onConflictDoNothing();
  }

  console.log(`Seeded successfully! Login with ${email} / ${password}`);
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});