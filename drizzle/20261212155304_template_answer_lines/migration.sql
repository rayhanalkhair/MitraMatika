ALTER TABLE "school_templates" ADD COLUMN "answer_lines" smallint DEFAULT 6 NOT NULL;--> statement-breakpoint
ALTER TABLE "school_templates" ADD CONSTRAINT "school_templates_answer_lines_check" CHECK ("answer_lines" between 2 and 20);--> statement-breakpoint
-- UPDATE on school_templates is granted per column, so a new column needs its own grant.
GRANT UPDATE ("answer_lines") ON "school_templates" TO authenticated;
