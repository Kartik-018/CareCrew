GRANT USAGE ON SCHEMA public TO carecrew_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO carecrew_app;
--> statement-breakpoint
-- Entries in the audit log can be removed when they are old enough, but never changed.
REVOKE UPDATE ON audit_log FROM carecrew_app;
--> statement-breakpoint
REVOKE ALL ON leases FROM carecrew_app;
