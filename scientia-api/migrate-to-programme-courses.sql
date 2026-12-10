BEGIN;

ALTER TABLE courses DROP COLUMN group_id;
ALTER TABLE courses ADD COLUMN programme_id INTEGER NOT NULL REFERENCES programmes(id);
ALTER TABLE courses ADD COLUMN year INTEGER NOT NULL;
ALTER TABLE courses ADD UNIQUE (programme_id, year, code);

DROP TABLE programme_groups;
DROP TABLE groups;

COMMIT;
