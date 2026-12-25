ALTER TABLE "patients" ALTER COLUMN "phone" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "phone_lookup" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "media" text COLLATE "C";--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_id" "sealed";--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "whatsapp_id_lookup" text;--> statement-breakpoint
ALTER TABLE "templates" ADD COLUMN "whatsapp_name" text COLLATE "C";--> statement-breakpoint
CREATE INDEX "patients_clinic_id_whatsapp_id_lookup_index" ON "patients" USING btree ("clinic_id","whatsapp_id_lookup");