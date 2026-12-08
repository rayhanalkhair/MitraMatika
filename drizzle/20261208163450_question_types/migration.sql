CREATE TABLE "stimuli" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"owner_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body_md" text DEFAULT '' NOT NULL,
	"figure" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stimuli_id_owner_unique" UNIQUE("id","owner_id"),
	CONSTRAINT "stimuli_kind_check" CHECK ("kind" in ('text', 'table', 'figure'))
);
--> statement-breakpoint
ALTER TABLE "stimuli" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "question_versions" ADD COLUMN "parts" jsonb;--> statement-breakpoint
ALTER TABLE "question_versions" ADD COLUMN "figure" jsonb;--> statement-breakpoint
ALTER TABLE "question_versions" ADD COLUMN "stimulus_id" uuid;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "batch_no" smallint;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "set_position" smallint;--> statement-breakpoint
CREATE INDEX "question_versions_stimulus_idx" ON "question_versions" ("stimulus_id");--> statement-breakpoint
ALTER TABLE "stimuli" ADD CONSTRAINT "stimuli_owner_id_profiles_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "question_versions" ADD CONSTRAINT "question_versions_stimulus_owner_fk" FOREIGN KEY ("stimulus_id","owner_id") REFERENCES "stimuli"("id","owner_id");--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_cognitive_level_check" CHECK ("cognitive_level" in ('lots', 'mots', 'hots'));--> statement-breakpoint
ALTER TABLE "questions" DROP CONSTRAINT "questions_type_check", ADD CONSTRAINT "questions_type_check" CHECK ("type" in ('multiple_choice', 'short_answer', 'complex_choice', 'essay', 'matching', 'two_tier'));--> statement-breakpoint
CREATE POLICY "stimuli_owner_select" ON "stimuli" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("stimuli"."owner_id" = auth.uid());--> statement-breakpoint

-- Hand-written, as in the privileges migration: a new table gets no privilege by default, and a
-- teacher only reads stimuli (the service connection writes them).
GRANT SELECT ON "stimuli" TO authenticated;--> statement-breakpoint

-- stimuli is immutable like question_versions: editing one inserts a new row. Rows can still be
-- deleted through the owner cascade (account deletion).
CREATE FUNCTION "stimuli_immutable"() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'stimuli rows are immutable' USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION "stimuli_immutable"() FROM PUBLIC, authenticated;--> statement-breakpoint
CREATE TRIGGER "stimuli_no_update" BEFORE UPDATE ON "stimuli" FOR EACH ROW EXECUTE FUNCTION "stimuli_immutable"();
