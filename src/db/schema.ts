import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  uuid,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// Staff / System Users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  fullName: varchar('full_name', { length: 120 }).notNull(),
  email: varchar('email', { length: 150 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  assignedGateId: integer('assigned_gate_id').references(() => gates.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

// Hall Entry Points
export const gates = pgTable('gates', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 50 }).notNull().unique(),
  isActive: boolean('is_active').default(true).notNull(),
});

// Pre-registered Event Attendees
export const attendees = pgTable('attendees', {
  id: uuid('id').defaultRandom().primaryKey(),
  fullName: varchar('full_name', { length: 150 }).notNull(),
  email: varchar('email', { length: 150 }),
  phone: varchar('phone', { length: 30 }),
  ticketTier: varchar('ticket_tier', { length: 50 }).default('standard').notNull(),

  accessCode: varchar('access_code', { length: 16 }).notNull().unique(),
  qrPayload: text('qr_payload').unique(),

  isCheckedIn: boolean('is_checked_in').default(false).notNull(),
  checkedInAt: timestamp('checked_in_at'),
  checkedInGateId: integer('checked_in_gate_id').references(() => gates.id),
  checkedInBy: uuid('checked_in_by').references(() => users.id),

  registeredBy: uuid('registered_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Audit & Sync Logs
export const checkinLogs = pgTable('checkin_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  attendeeId: uuid('attendee_id')
    .references(() => attendees.id)
    .notNull(),
  gateId: integer('gate_id')
    .references(() => gates.id)
    .notNull(),
  usherId: uuid('usher_id')
    .references(() => users.id)
    .notNull(),
  deviceScannedAt: timestamp('device_scanned_at').notNull(),
  syncedAt: timestamp('synced_at').defaultNow().notNull(),
  syncSource: varchar('sync_source', { length: 30 }).default('online').notNull(),
});

export const permissions = pgTable('permissions', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roles = pgTable('roles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('role_permissions_role_permission_idx').on(
      table.roleId,
      table.permissionId
    ),
  ]
);

export const userRoles = pgTable(
  'user_roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_roles_user_role_idx').on(table.userId, table.roleId),
  ]
);

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorUserId: uuid('actor_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  action: text('action').notNull(), // e.g., 'STAFF_REGISTERED', 'ROLE_ASSIGNED', 'OFFLINE_SYNC', 'ACCESS_DENIED'
  target: text('target'), // e.g., target user email, attendee code, or route path
  metadata: text('metadata'), // JSON-serialized string with extra context (counts, role name, gateId)
  createdAt: timestamp('created_at').defaultNow().notNull(),
});