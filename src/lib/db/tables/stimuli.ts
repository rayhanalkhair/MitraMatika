import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, ownerId, ownerSelectPolicy } from "./columns";

// The shared text, table or figure of a stimulus set. Rows are immutable (the trigger is in the
// migration): editing one inserts a new row and a new version of each question in the set. A
// version points at its stimulus, so an assessment pin also pins the stimulus.
export const stimuli = pgTable.withRLS(
  "stimuli",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: ownerId(),
    kind: text("kind").notNull(),
    bodyMd: text("body_md").notNull().default(""),
    figure: jsonb("figure"),
    createdAt: createdAt(),
  },
  (t) => [
    check("stimuli_kind_check", sql`${t.kind} in ('text', 'table', 'figure')`),
    // Target of the owner-scoped foreign key from question_versions.
    unique("stimuli_id_owner_unique").on(t.id, t.ownerId),
    ownerSelectPolicy("stimuli", t),
  ],
);
