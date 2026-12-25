CREATE TABLE "agent_runs" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"conversation_id" text COLLATE "C",
	"agent" text COLLATE "C" NOT NULL,
	"trigger" text NOT NULL,
	"input" "sealed" NOT NULL,
	"tools" jsonb NOT NULL,
	"output" "sealed",
	"violations" "sealed" NOT NULL,
	"decision" text NOT NULL,
	"cost_paise" double precision NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_settings" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"agent" text COLLATE "C" NOT NULL,
	"enabled" boolean NOT NULL,
	"autonomy" text COLLATE "C" NOT NULL,
	"tone" text COLLATE "C" NOT NULL,
	"hours" jsonb,
	"languages" jsonb
);
--> statement-breakpoint
ALTER TABLE "agent_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"doctor_id" text COLLATE "C" NOT NULL,
	"starts_at" timestamp (3) with time zone NOT NULL,
	"ends_at" timestamp (3) with time zone NOT NULL,
	"token" integer NOT NULL,
	"status" text COLLATE "C" NOT NULL,
	"visit_type" text COLLATE "C" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "appointments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"conversation_id" text COLLATE "C" NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"agent" text COLLATE "C" NOT NULL,
	"draft" "sealed" NOT NULL,
	"purpose" text COLLATE "C" NOT NULL,
	"reason" "sealed" NOT NULL,
	"violations" "sealed" NOT NULL,
	"template" "sealed",
	"asks" "sealed",
	"status" text COLLATE "C" NOT NULL,
	"decided_by" text COLLATE "C",
	"note" "sealed"
);
--> statement-breakpoint
ALTER TABLE "approvals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"actor" jsonb NOT NULL,
	"action" text COLLATE "C" NOT NULL,
	"entity" text COLLATE "C" NOT NULL,
	"entity_id" text COLLATE "C",
	"patient_id" text COLLATE "C",
	"detail" "sealed"
);
--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "care_plans" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"doctor_id" text COLLATE "C" NOT NULL,
	"kind" text COLLATE "C" NOT NULL,
	"text" "sealed" NOT NULL,
	"due_at" timestamp (3) with time zone NOT NULL,
	"last_sent_at" timestamp (3) with time zone,
	"repeat_days" integer,
	"status" text COLLATE "C" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "care_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "clinics" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"name" text COLLATE "C" NOT NULL,
	"kind" text COLLATE "C" NOT NULL,
	"city" text NOT NULL,
	"address" text NOT NULL,
	"phone" text NOT NULL,
	"emergency_numbers" jsonb NOT NULL,
	"hours" jsonb NOT NULL,
	"consent_texts" jsonb NOT NULL,
	"retention_days" integer NOT NULL,
	"rates" jsonb,
	"review_link" text
);
--> statement-breakpoint
ALTER TABLE "clinics" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "consents" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"purpose" text COLLATE "C" NOT NULL,
	"granted" boolean NOT NULL,
	"channel" text COLLATE "C" NOT NULL,
	"text" "sealed" NOT NULL,
	"recorded_at" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"status" text COLLATE "C" NOT NULL,
	"agents_paused_at" timestamp (3) with time zone,
	"last_inbound_at" timestamp (3) with time zone,
	"identity_verified_until" timestamp (3) with time zone,
	"identity_failures" integer,
	"identity_locked_until" timestamp (3) with time zone,
	"pending" "sealed"
);
--> statement-breakpoint
ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "doctors" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"name" text COLLATE "C" NOT NULL,
	"speciality" text COLLATE "C" NOT NULL,
	"consult_minutes" integer NOT NULL,
	"fee_paise" bigint NOT NULL,
	"sessions" jsonb NOT NULL,
	"leave_days" jsonb NOT NULL,
	"active" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "doctors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "documents" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"title" "sealed" NOT NULL,
	"kind" text COLLATE "C" NOT NULL,
	"file_key" text COLLATE "C" NOT NULL,
	"content_type" text COLLATE "C" NOT NULL,
	"added_by" text COLLATE "C" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "emergency_alerts" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"conversation_id" text COLLATE "C" NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"message_id" text COLLATE "C" NOT NULL,
	"level" text COLLATE "C" NOT NULL,
	"categories" "sealed" NOT NULL,
	"raised_by" text COLLATE "C",
	"status" text COLLATE "C" NOT NULL,
	"acknowledged_by" text COLLATE "C",
	"acknowledged_at" timestamp (3) with time zone,
	"closed_by" text COLLATE "C",
	"closing_note" "sealed"
);
--> statement-breakpoint
ALTER TABLE "emergency_alerts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "feedback" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"appointment_id" text COLLATE "C" NOT NULL,
	"rating" integer NOT NULL,
	"comment" "sealed",
	"escalated_at" timestamp (3) with time zone,
	"review_requested_at" timestamp (3) with time zone,
	"resolved_at" timestamp (3) with time zone,
	"resolved_by" text COLLATE "C",
	"resolution_note" "sealed"
);
--> statement-breakpoint
ALTER TABLE "feedback" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "files" (
	"clinic_id" text COLLATE "C" NOT NULL,
	"key" text COLLATE "C" NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_clinic_id_key_pk" PRIMARY KEY("clinic_id","key")
);
--> statement-breakpoint
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "handoffs" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"conversation_id" text COLLATE "C" NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"message_id" text COLLATE "C",
	"queue" text COLLATE "C" NOT NULL,
	"blocked_reason" "sealed",
	"topics" "sealed" NOT NULL,
	"unexplained_words" "sealed" NOT NULL,
	"status" text COLLATE "C" NOT NULL,
	"handled_by" text COLLATE "C"
);
--> statement-breakpoint
ALTER TABLE "handoffs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"description" "sealed" NOT NULL,
	"amount_paise" bigint NOT NULL,
	"status" text COLLATE "C" NOT NULL,
	"due_at" timestamp (3) with time zone NOT NULL,
	"paid_at" timestamp (3) with time zone,
	"reminders_sent" integer,
	"claim_status" text COLLATE "C" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"type" text COLLATE "C" NOT NULL,
	"payload" "sealed" NOT NULL,
	"run_at" timestamp (3) with time zone NOT NULL,
	"attempts" integer NOT NULL,
	"status" text COLLATE "C" NOT NULL,
	"locked_until" timestamp (3) with time zone,
	"key" text COLLATE "C",
	"last_error" "sealed"
);
--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "knowledge" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"kind" text COLLATE "C" NOT NULL,
	"title" text COLLATE "C" NOT NULL,
	"body" text NOT NULL,
	"price_paise" bigint
);
--> statement-breakpoint
ALTER TABLE "knowledge" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "leases" (
	"key" text COLLATE "C" PRIMARY KEY NOT NULL,
	"holder" text COLLATE "C" NOT NULL,
	"until" timestamp (3) with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "links" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"purpose" text COLLATE "C" NOT NULL,
	"target_id" text COLLATE "C",
	"token_hash" text COLLATE "C" NOT NULL,
	"expires_at" timestamp (3) with time zone NOT NULL,
	"used_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"conversation_id" text COLLATE "C" NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"direction" text COLLATE "C" NOT NULL,
	"author" jsonb NOT NULL,
	"text" "sealed" NOT NULL,
	"template_id" text COLLATE "C",
	"status" text COLLATE "C" NOT NULL,
	"sent_at" timestamp (3) with time zone NOT NULL,
	"external_id" "sealed",
	"external_id_lookup" text,
	"clinical" boolean
);
--> statement-breakpoint
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "patients" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"name" "sealed" NOT NULL,
	"phone" "sealed" NOT NULL,
	"phone_lookup" text NOT NULL,
	"date_of_birth" "sealed",
	"language" text COLLATE "C" NOT NULL,
	"guardian" "sealed",
	"insurer" "sealed",
	"phone_verified_at" timestamp (3) with time zone,
	"opted_out_at" timestamp (3) with time zone,
	"hold" "sealed",
	"erased_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "patients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "privacy_requests" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"kind" text COLLATE "C" NOT NULL,
	"note" "sealed",
	"status" text COLLATE "C" NOT NULL,
	"outcome" "sealed",
	"handled_by" text COLLATE "C",
	"closed_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "privacy_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reports" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"title" "sealed" NOT NULL,
	"status" text COLLATE "C" NOT NULL,
	"file_key" text COLLATE "C",
	"shared_at" timestamp (3) with time zone,
	"viewed_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "staff" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"name" "sealed" NOT NULL,
	"email" "sealed" NOT NULL,
	"email_lookup" text NOT NULL,
	"role" text COLLATE "C" NOT NULL,
	"doctor_id" text COLLATE "C",
	"on_duty" boolean NOT NULL,
	"active" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "staff" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "templates" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"name" text COLLATE "C" NOT NULL,
	"language" text COLLATE "C" NOT NULL,
	"category" text COLLATE "C" NOT NULL,
	"body" text NOT NULL,
	"approval" text COLLATE "C" NOT NULL,
	"proposed" jsonb
);
--> statement-breakpoint
ALTER TABLE "templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "waitlist" (
	"id" text COLLATE "C" PRIMARY KEY NOT NULL,
	"clinic_id" text COLLATE "C" NOT NULL,
	"created_at" timestamp (3) with time zone NOT NULL,
	"updated_at" timestamp (3) with time zone NOT NULL,
	"patient_id" text COLLATE "C" NOT NULL,
	"doctor_id" text COLLATE "C" NOT NULL,
	"from" timestamp (3) with time zone NOT NULL,
	"until" timestamp (3) with time zone NOT NULL,
	"status" text COLLATE "C" NOT NULL,
	"offered_slot_at" timestamp (3) with time zone
);
--> statement-breakpoint
ALTER TABLE "waitlist" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "agent_runs_clinic_id_created_at_index" ON "agent_runs" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_runs_clinic_id_conversation_id_index" ON "agent_runs" USING btree ("clinic_id","conversation_id");--> statement-breakpoint
CREATE INDEX "agent_runs_clinic_id_agent_created_at_index" ON "agent_runs" USING btree ("clinic_id","agent","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_settings_agent" ON "agent_settings" USING btree ("clinic_id","agent");--> statement-breakpoint
CREATE INDEX "appointments_clinic_id_doctor_id_starts_at_index" ON "appointments" USING btree ("clinic_id","doctor_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointments_clinic_id_patient_id_starts_at_index" ON "appointments" USING btree ("clinic_id","patient_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointments_clinic_id_status_starts_at_index" ON "appointments" USING btree ("clinic_id","status","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "appointments_one_per_slot" ON "appointments" USING btree ("clinic_id","doctor_id","starts_at") WHERE status = 'booked';--> statement-breakpoint
CREATE INDEX "approvals_clinic_id_status_index" ON "approvals" USING btree ("clinic_id","status");--> statement-breakpoint
CREATE INDEX "approvals_clinic_id_conversation_id_index" ON "approvals" USING btree ("clinic_id","conversation_id");--> statement-breakpoint
CREATE INDEX "approvals_clinic_id_patient_id_index" ON "approvals" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "audit_log_clinic_id_created_at_index" ON "audit_log" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_log_clinic_id_action_created_at_index" ON "audit_log" USING btree ("clinic_id","action","created_at");--> statement-breakpoint
CREATE INDEX "care_plans_clinic_id_patient_id_index" ON "care_plans" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "care_plans_clinic_id_status_due_at_index" ON "care_plans" USING btree ("clinic_id","status","due_at");--> statement-breakpoint
CREATE INDEX "clinics_clinic_id_index" ON "clinics" USING btree ("clinic_id");--> statement-breakpoint
CREATE INDEX "consents_clinic_id_patient_id_recorded_at_index" ON "consents" USING btree ("clinic_id","patient_id","recorded_at");--> statement-breakpoint
CREATE INDEX "conversations_clinic_id_patient_id_index" ON "conversations" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "conversations_clinic_id_status_updated_at_index" ON "conversations" USING btree ("clinic_id","status","updated_at");--> statement-breakpoint
CREATE INDEX "doctors_clinic_id_index" ON "doctors" USING btree ("clinic_id");--> statement-breakpoint
CREATE INDEX "documents_clinic_id_patient_id_index" ON "documents" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "emergency_alerts_clinic_id_status_index" ON "emergency_alerts" USING btree ("clinic_id","status");--> statement-breakpoint
CREATE INDEX "emergency_alerts_clinic_id_conversation_id_index" ON "emergency_alerts" USING btree ("clinic_id","conversation_id");--> statement-breakpoint
CREATE INDEX "emergency_alerts_clinic_id_patient_id_index" ON "emergency_alerts" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "feedback_clinic_id_patient_id_index" ON "feedback" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "feedback_clinic_id_appointment_id_index" ON "feedback" USING btree ("clinic_id","appointment_id");--> statement-breakpoint
CREATE INDEX "handoffs_clinic_id_status_queue_index" ON "handoffs" USING btree ("clinic_id","status","queue");--> statement-breakpoint
CREATE INDEX "handoffs_clinic_id_conversation_id_index" ON "handoffs" USING btree ("clinic_id","conversation_id");--> statement-breakpoint
CREATE INDEX "handoffs_clinic_id_patient_id_index" ON "handoffs" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "invoices_clinic_id_patient_id_index" ON "invoices" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "invoices_clinic_id_status_due_at_index" ON "invoices" USING btree ("clinic_id","status","due_at");--> statement-breakpoint
CREATE INDEX "jobs_status_run_at_index" ON "jobs" USING btree ("status","run_at");--> statement-breakpoint
CREATE INDEX "jobs_clinic_id_status_run_at_index" ON "jobs" USING btree ("clinic_id","status","run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_one_waiting_per_key" ON "jobs" USING btree ("clinic_id","key") WHERE status = 'waiting';--> statement-breakpoint
CREATE INDEX "knowledge_clinic_id_kind_title_index" ON "knowledge" USING btree ("clinic_id","kind","title");--> statement-breakpoint
CREATE UNIQUE INDEX "links_token" ON "links" USING btree ("clinic_id","token_hash");--> statement-breakpoint
CREATE INDEX "links_clinic_id_patient_id_index" ON "links" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "messages_clinic_id_conversation_id_sent_at_index" ON "messages" USING btree ("clinic_id","conversation_id","sent_at");--> statement-breakpoint
CREATE INDEX "messages_clinic_id_patient_id_sent_at_index" ON "messages" USING btree ("clinic_id","patient_id","sent_at");--> statement-breakpoint
CREATE INDEX "messages_clinic_id_sent_at_index" ON "messages" USING btree ("clinic_id","sent_at");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_external_id" ON "messages" USING btree ("clinic_id","external_id_lookup");--> statement-breakpoint
CREATE INDEX "patients_clinic_id_phone_lookup_index" ON "patients" USING btree ("clinic_id","phone_lookup");--> statement-breakpoint
CREATE INDEX "patients_clinic_id_created_at_index" ON "patients" USING btree ("clinic_id","created_at");--> statement-breakpoint
CREATE INDEX "privacy_requests_clinic_id_patient_id_index" ON "privacy_requests" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "privacy_requests_clinic_id_status_index" ON "privacy_requests" USING btree ("clinic_id","status");--> statement-breakpoint
CREATE INDEX "reports_clinic_id_patient_id_index" ON "reports" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE INDEX "reports_clinic_id_status_index" ON "reports" USING btree ("clinic_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_email" ON "staff" USING btree ("clinic_id","email_lookup");--> statement-breakpoint
CREATE INDEX "templates_clinic_id_name_language_index" ON "templates" USING btree ("clinic_id","name","language");--> statement-breakpoint
CREATE INDEX "waitlist_clinic_id_doctor_id_status_index" ON "waitlist" USING btree ("clinic_id","doctor_id","status");--> statement-breakpoint
CREATE INDEX "waitlist_clinic_id_patient_id_index" ON "waitlist" USING btree ("clinic_id","patient_id");--> statement-breakpoint
CREATE POLICY "one_clinic" ON "agent_runs" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "agent_settings" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "appointments" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "approvals" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "audit_log" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "care_plans" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "clinics" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "consents" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "conversations" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "doctors" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "documents" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "emergency_alerts" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "feedback" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "files" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "handoffs" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "invoices" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "jobs" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "knowledge" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "links" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "messages" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "patients" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "privacy_requests" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "reports" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "staff" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "templates" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));--> statement-breakpoint
CREATE POLICY "one_clinic" ON "waitlist" AS PERMISSIVE FOR ALL TO "carecrew_app" USING (clinic_id = current_setting('app.clinic_id', true)) WITH CHECK (clinic_id = current_setting('app.clinic_id', true));