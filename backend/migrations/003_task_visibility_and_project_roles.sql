ALTER TABLE tasks ADD COLUMN created_by uuid REFERENCES users(id) ON DELETE SET NULL;
CREATE INDEX tasks_project_creator_idx ON tasks (project_id, created_by);

ALTER TABLE project_members DROP CONSTRAINT project_members_role_check;
ALTER TABLE project_members ADD CONSTRAINT project_members_role_check
    CHECK (role IN ('OWNER', 'MANAGER', 'MEMBER'));
