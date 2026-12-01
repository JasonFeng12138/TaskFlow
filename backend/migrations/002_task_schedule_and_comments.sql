ALTER TABLE tasks ADD COLUMN planned_start_date date;
ALTER TABLE tasks ADD CONSTRAINT tasks_planned_dates_in_order
    CHECK (planned_start_date IS NULL OR due_date IS NULL OR planned_start_date <= due_date);

CREATE TABLE task_comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    author_id uuid REFERENCES users(id) ON DELETE SET NULL,
    body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX task_comments_task_created_idx ON task_comments (task_id, created_at DESC, id DESC);
