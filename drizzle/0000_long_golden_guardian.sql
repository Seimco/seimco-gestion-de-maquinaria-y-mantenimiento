CREATE TABLE "clientes" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"tax_id" text DEFAULT '',
	"contact_name" text DEFAULT '',
	"contact_email" text DEFAULT '',
	"contact_phone" text DEFAULT '',
	"address" text DEFAULT '',
	"notes" text DEFAULT '',
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "codigos_qr" (
	"id" serial PRIMARY KEY NOT NULL,
	"equipment_id" integer NOT NULL,
	"qr_token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "codigos_qr_equipment_id_unique" UNIQUE("equipment_id"),
	CONSTRAINT "codigos_qr_qr_token_unique" UNIQUE("qr_token")
);
--> statement-breakpoint
CREATE TABLE "configuracion_empresa" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_name" text DEFAULT 'SEIMCO' NOT NULL,
	"legal_name" text DEFAULT 'SEIMCO ENGINEER GROUP SPA' NOT NULL,
	"business_line" text DEFAULT 'Mantención y reparación de maquinaria pesada y equipos industriales' NOT NULL,
	"representative_name" text DEFAULT 'Departamento de Ingeniería y Servicio' NOT NULL,
	"representative_title" text DEFAULT 'Ingeniería Mecánica y Mantenimiento' NOT NULL,
	"phone" text DEFAULT '+56 9 4061 0665' NOT NULL,
	"email" text DEFAULT 'seimcoservicio@gmail.com' NOT NULL,
	"address" text DEFAULT '',
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equipos" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"internal_code" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"brand" text NOT NULL,
	"model" text NOT NULL,
	"serial_number" text NOT NULL,
	"manufacture_year" integer,
	"photo_url" text DEFAULT '',
	"current_hour_meter" double precision DEFAULT 0 NOT NULL,
	"operational_status" text DEFAULT 'OPERATIVO' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "equipos_internal_code_unique" UNIQUE("internal_code")
);
--> statement-breakpoint
CREATE TABLE "fotos_intervencion" (
	"id" serial PRIMARY KEY NOT NULL,
	"intervention_id" integer NOT NULL,
	"equipment_id" integer NOT NULL,
	"image_data" text NOT NULL,
	"caption" text DEFAULT '',
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intervenciones" (
	"id" serial PRIMARY KEY NOT NULL,
	"equipment_id" integer NOT NULL,
	"intervention_date" text NOT NULL,
	"folio_number" text NOT NULL,
	"hour_meter" double precision NOT NULL,
	"work_type" text NOT NULL,
	"initial_diagnosis" text DEFAULT '',
	"fault_description" text DEFAULT '',
	"description" text NOT NULL,
	"parts_used" text DEFAULT '',
	"tests_performed" text DEFAULT '',
	"final_result" text NOT NULL,
	"final_equipment_status" text NOT NULL,
	"observations" text DEFAULT '',
	"authorized_by" text DEFAULT '',
	"created_by" text DEFAULT '',
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mantenciones" (
	"id" serial PRIMARY KEY NOT NULL,
	"equipment_id" integer NOT NULL,
	"last_maintenance_date" text DEFAULT '',
	"last_maintenance_hours" double precision DEFAULT 0 NOT NULL,
	"interval_hours" double precision DEFAULT 250 NOT NULL,
	"next_maintenance_hours" double precision DEFAULT 250 NOT NULL,
	"is_manual_next_hours" boolean DEFAULT false NOT NULL,
	"estimated_next_date" text DEFAULT '',
	"warning_threshold_hours" double precision DEFAULT 30 NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mantenciones_equipment_id_unique" UNIQUE("equipment_id")
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"username" text NOT NULL,
	"email" text NOT NULL,
	"full_name" text NOT NULL,
	"password_hash" text,
	"role" text DEFAULT 'admin' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_uid_unique" UNIQUE("uid"),
	CONSTRAINT "usuarios_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "codigos_qr" ADD CONSTRAINT "codigos_qr_equipment_id_equipos_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos" ADD CONSTRAINT "equipos_client_id_clientes_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clientes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fotos_intervencion" ADD CONSTRAINT "fotos_intervencion_intervention_id_intervenciones_id_fk" FOREIGN KEY ("intervention_id") REFERENCES "public"."intervenciones"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fotos_intervencion" ADD CONSTRAINT "fotos_intervencion_equipment_id_equipos_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intervenciones" ADD CONSTRAINT "intervenciones_equipment_id_equipos_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mantenciones" ADD CONSTRAINT "mantenciones_equipment_id_equipos_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;