import { relations } from 'drizzle-orm';
import {
  index,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. USUARIOS: credenciales y permisos administrativos
export const usuarios = pgTable('usuarios', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('admin'), // 'admin' | 'manager' | 'team'
  title: text('title').notNull().default(''), // cargo / especialidad
  phone: text('phone').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  // Team only: client ids this user may see. null = all clients
  allowedClientIds: jsonb('allowed_client_ids').$type<number[] | null>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. CLIENTES: información de las empresas propietarias
export const clientes = pgTable('clientes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  taxId: text('tax_id').default(''),
  contactName: text('contact_name').default(''),
  contactEmail: text('contact_email').default(''),
  contactPhone: text('contact_phone').default(''),
  address: text('address').default(''),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. EQUIPOS: identificación y características técnicas de cada máquina
export const equipos = pgTable('equipos', {
  id: serial('id').primaryKey(),
  clientId: integer('client_id')
    .references(() => clientes.id, { onDelete: 'restrict' })
    .notNull(),
  internalCode: text('internal_code').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  brand: text('brand').notNull(),
  model: text('model').notNull(),
  serialNumber: text('serial_number').notNull(),
  manufactureYear: integer('manufacture_year'),
  photoUrl: text('photo_url').default(''),
  currentHourMeter: doublePrecision('current_hour_meter').notNull().default(0),
  operationalStatus: text('operational_status').notNull().default('OPERATIVO'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => [index('equipos_client_id_idx').on(t.clientId)]);

// 4. MANTENCIONES: planificación y control de próximos mantenimientos
export const mantenciones = pgTable('mantenciones', {
  id: serial('id').primaryKey(),
  equipmentId: integer('equipment_id')
    .references(() => equipos.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  lastMaintenanceDate: text('last_maintenance_date').default(''),
  lastMaintenanceHours: doublePrecision('last_maintenance_hours').notNull().default(0),
  intervalHours: doublePrecision('interval_hours').notNull().default(250),
  nextMaintenanceHours: doublePrecision('next_maintenance_hours').notNull().default(250),
  isManualNextHours: boolean('is_manual_next_hours').notNull().default(false),
  estimatedNextDate: text('estimated_next_date').default(''),
  warningThresholdHours: doublePrecision('warning_threshold_hours').notNull().default(30),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 5. INTERVENCIONES: historial permanente de trabajos realizados
export const intervenciones = pgTable('intervenciones', {
  id: serial('id').primaryKey(),
  equipmentId: integer('equipment_id')
    .references(() => equipos.id, { onDelete: 'cascade' })
    .notNull(),
  interventionDate: text('intervention_date').notNull(), // YYYY-MM-DD
  folioNumber: text('folio_number').notNull(),
  hourMeter: doublePrecision('hour_meter').notNull(),
  workType: text('work_type').notNull(),
  initialDiagnosis: text('initial_diagnosis').default(''),
  faultDescription: text('fault_description').default(''),
  description: text('description').notNull(),
  partsUsed: text('parts_used').default(''),
  testsPerformed: text('tests_performed').default(''),
  finalResult: text('final_result').notNull(),
  finalEquipmentStatus: text('final_equipment_status').notNull(),
  observations: text('observations').default(''),
  authorizedBy: text('authorized_by').default(''),
  createdBy: text('created_by').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [index('intervenciones_equipment_id_idx').on(t.equipmentId)]);

// 5b. FOTOS_INTERVENCION: registro fotográfico permanente vinculado al equipo y la intervención
export const fotosIntervencion = pgTable('fotos_intervencion', {
  id: serial('id').primaryKey(),
  interventionId: integer('intervention_id')
    .references(() => intervenciones.id, { onDelete: 'cascade' })
    .notNull(),
  equipmentId: integer('equipment_id')
    .references(() => equipos.id, { onDelete: 'cascade' })
    .notNull(),
  imageData: text('image_data').notNull(),
  caption: text('caption').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => [
  index('fotos_intervencion_intervention_id_idx').on(t.interventionId),
  index('fotos_intervencion_equipment_id_idx').on(t.equipmentId),
]);

// 6. CODIGOS_QR: identificador permanente y enlace individual de cada equipo
export const codigosQr = pgTable('codigos_qr', {
  id: serial('id').primaryKey(),
  equipmentId: integer('equipment_id')
    .references(() => equipos.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  qrToken: text('qr_token').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. CONFIGURACION_EMPRESA: datos de la empresa administradora para etiquetas QR y reportes
export const configuracionEmpresa = pgTable('configuracion_empresa', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull().default('SEIMCO'),
  legalName: text('legal_name').notNull().default('SEIMCO ENGINEER GROUP SPA'),
  businessLine: text('business_line')
    .notNull()
    .default('Mantención y reparación de maquinaria pesada y equipos industriales'),
  representativeName: text('representative_name').notNull().default('Departamento de Ingeniería y Servicio'),
  representativeTitle: text('representative_title').notNull().default('Ingeniería Mecánica y Mantenimiento'),
  phone: text('phone').notNull().default('+56 9 4061 0665'),
  email: text('email').notNull().default('seimcoservicio@gmail.com'),
  address: text('address').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8b. GRUPOS_CATEGORIA: grupos para los filtros (Vehículos, Grúas, ...), administrados por Admin y Manager
export const gruposCategoria = pgTable('grupos_categoria', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. CATEGORIAS: catálogo de categorías de equipo (administrado por Admin y Manager)
export const categorias = pgTable('categorias', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  // Grupo para los filtros: 'VEHICULOS' | 'GRUAS' | 'GRUPOS_ELECTROGENOS'
  groupKey: text('group_key').notNull(),
  // false = el equipo no tiene horómetro (ej. semirremolque)
  hasHourMeter: boolean('has_hour_meter').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relaciones
export const clientesRelations = relations(clientes, ({ many }) => ({
  equipos: many(equipos),
}));

export const equiposRelations = relations(equipos, ({ one, many }) => ({
  cliente: one(clientes, {
    fields: [equipos.clientId],
    references: [clientes.id],
  }),
  mantencion: one(mantenciones, {
    fields: [equipos.id],
    references: [mantenciones.equipmentId],
  }),
  codigoQr: one(codigosQr, {
    fields: [equipos.id],
    references: [codigosQr.equipmentId],
  }),
  intervenciones: many(intervenciones),
  fotosIntervencion: many(fotosIntervencion),
}));

export const mantencionesRelations = relations(mantenciones, ({ one }) => ({
  equipo: one(equipos, {
    fields: [mantenciones.equipmentId],
    references: [equipos.id],
  }),
}));

export const intervencionesRelations = relations(intervenciones, ({ one, many }) => ({
  equipo: one(equipos, {
    fields: [intervenciones.equipmentId],
    references: [equipos.id],
  }),
  fotos: many(fotosIntervencion),
}));

export const fotosIntervencionRelations = relations(fotosIntervencion, ({ one }) => ({
  intervencion: one(intervenciones, {
    fields: [fotosIntervencion.interventionId],
    references: [intervenciones.id],
  }),
  equipo: one(equipos, {
    fields: [fotosIntervencion.equipmentId],
    references: [equipos.id],
  }),
}));

export const codigosQrRelations = relations(codigosQr, ({ one }) => ({
  equipo: one(equipos, {
    fields: [codigosQr.equipmentId],
    references: [equipos.id],
  }),
}));
