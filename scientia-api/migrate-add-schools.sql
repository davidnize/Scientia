BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'courses' AND column_name = 'group_id'
  ) THEN
    IF EXISTS (SELECT 1 FROM courses) THEN
      RAISE EXCEPTION 'courses already has rows, nothing was changed. Move them by hand first.';
    END IF;

    ALTER TABLE courses DROP COLUMN group_id;
    ALTER TABLE courses ADD COLUMN programme_id INTEGER NOT NULL REFERENCES programmes(id);
    ALTER TABLE courses ADD COLUMN year INTEGER NOT NULL;
    ALTER TABLE courses ADD UNIQUE (programme_id, year, code);

    DROP TABLE IF EXISTS programme_groups;
    DROP TABLE IF EXISTS groups;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'programmes' AND column_name = 'school_id'
  ) THEN
    IF EXISTS (SELECT 1 FROM programmes) THEN
      RAISE EXCEPTION 'programmes already has rows, nothing was changed. Each programme needs a school_id, so add the schools and update the programmes by hand.';
    END IF;

    CREATE TABLE IF NOT EXISTS schools (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      university_id INTEGER NOT NULL REFERENCES universities(id),
      UNIQUE (university_id, name),
      UNIQUE (id, university_id)
    );

    ALTER TABLE programmes ADD COLUMN school_id INTEGER NOT NULL;
    ALTER TABLE programmes ADD FOREIGN KEY (school_id, university_id) REFERENCES schools(id, university_id);
  END IF;
END
$$;

INSERT INTO schools (university_id, name)
SELECT universities.id, school_names.name
FROM universities
CROSS JOIN (VALUES
  ('School of Agricultural Sciences'),
  ('School of Education'),
  ('School of Engineering'),
  ('Graduate School of Business'),
  ('School of Health Sciences'),
  ('School of Humanities and Social Sciences'),
  ('School of Law'),
  ('School of Medicine'),
  ('School of Mines'),
  ('School of Natural and Applied Sciences'),
  ('School of Nursing Sciences'),
  ('School of Public Health'),
  ('School of Veterinary Medicine')
) AS school_names(name)
WHERE universities.name = 'University of Zambia'
ON CONFLICT (university_id, name) DO NOTHING;

COMMIT;

SELECT universities.short_name, COUNT(schools.id) AS schools
FROM universities
LEFT JOIN schools ON schools.university_id = universities.id
GROUP BY universities.short_name
ORDER BY universities.short_name;
