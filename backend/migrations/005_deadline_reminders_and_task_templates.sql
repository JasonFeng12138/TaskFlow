ALTER TABLE notifications ADD COLUMN reminder_due_date date;
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (
        (kind IN ('ASSIGNMENT', 'MENTION') AND reminder_due_date IS NULL)
        OR (kind IN ('DUE_SOON', 'OVERDUE') AND reminder_due_date IS NOT NULL AND actor_id IS NULL)
    );
CREATE UNIQUE INDEX notifications_deadline_once_idx
    ON notifications (task_id, recipient_id, reminder_due_date, kind)
    WHERE reminder_due_date IS NOT NULL;
CREATE INDEX tasks_open_due_idx ON tasks (due_date, project_id)
    WHERE archived_at IS NULL AND status <> 'COMPLETED' AND due_date IS NOT NULL;

CREATE TABLE task_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 240),
    description text NOT NULL,
    priority text NOT NULL CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
    tags text[] NOT NULL CHECK (cardinality(tags) <= 20),
    checklist text[] NOT NULL CHECK (cardinality(checklist) <= 100),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX task_templates_owner_title_idx ON task_templates (owner_id, lower(title));
