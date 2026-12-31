CREATE TABLE "unclaimed_preferences" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
-- Preferences saved before sign-in have no user, and a primary key column
-- cannot be NULL. They wait in unclaimed_preferences until the first sign-in
-- on a machine claims them (ADR-0009).
INSERT INTO "unclaimed_preferences" ("key", "value", "updated_at") SELECT "key", "value", "updated_at" FROM "user_preferences";--> statement-breakpoint
DELETE FROM "user_preferences";--> statement-breakpoint
ALTER TABLE "user_preferences" DROP CONSTRAINT "user_preferences_pkey";--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "user_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_key_pk" PRIMARY KEY("user_id","key");--> statement-breakpoint
ALTER TABLE "execution_analysis_cycles" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "feedback_items" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "improvement_cycles" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "session_history" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "workspace_snapshots" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "threshold_alerts" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "project_context_files" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "skill_analysis_cycles" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "skill_context_files" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "execution_analysis_cycles" ADD CONSTRAINT "execution_analysis_cycles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "improvement_cycles" ADD CONSTRAINT "improvement_cycles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_history" ADD CONSTRAINT "session_history_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_snapshots" ADD CONSTRAINT "workspace_snapshots_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "threshold_alerts" ADD CONSTRAINT "threshold_alerts_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_context_files" ADD CONSTRAINT "project_context_files_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_analysis_cycles" ADD CONSTRAINT "skill_analysis_cycles_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_context_files" ADD CONSTRAINT "skill_context_files_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_exec_analysis_user" ON "execution_analysis_cycles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_feedback_user" ON "feedback_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_improvements_user" ON "improvement_cycles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_conversations_user" ON "conversations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_history_user" ON "session_history" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_workspace_user" ON "workspace_snapshots" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_threshold_alerts_user" ON "threshold_alerts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_project_context_files_user" ON "project_context_files" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_skill_analysis_user" ON "skill_analysis_cycles" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_context_files_user" ON "skill_context_files" USING btree ("user_id");