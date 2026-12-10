CREATE TABLE universities (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL UNIQUE
);

CREATE TABLE programmes (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  university_id INTEGER NOT NULL REFERENCES universities(id),
  years INTEGER NOT NULL,
  UNIQUE (university_id, name)
);

CREATE TABLE courses (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  programme_id INTEGER NOT NULL REFERENCES programmes(id),
  year INTEGER NOT NULL,
  UNIQUE (programme_id, year, code)
);

CREATE TABLE materials (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  type TEXT NOT NULL,
  exam_year INTEGER,
  file_url TEXT,
  file_size BIGINT,
  preview_url TEXT,
  course_id INTEGER NOT NULL REFERENCES courses(id),
  status TEXT NOT NULL DEFAULT 'pending',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CHECK (type IN ('exam', 'test', 'tutorial', 'notes', 'memo')),
  CHECK (status IN ('pending', 'approved', 'rejected'))
);

INSERT INTO universities (name, short_name) VALUES
  ('University of Zambia', 'UNZA'),
  ('Copperbelt University', 'CBU'),
  ('Levy Mwanawasa Medical University', 'LMMU');
