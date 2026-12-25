-- Clinic data is only read and changed as this role. Roles belong to the whole server, so it may exist already.
DO $$
BEGIN
  CREATE ROLE carecrew_app NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;
--> statement-breakpoint
GRANT carecrew_app TO CURRENT_USER;
--> statement-breakpoint
-- Columns of this type hold encrypted values only. Plain text is refused.
CREATE DOMAIN sealed AS text CHECK (VALUE LIKE 'v1.%');
