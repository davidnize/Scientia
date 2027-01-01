CREATE TABLE universities (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL UNIQUE
);

CREATE TABLE schools (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  university_id INTEGER NOT NULL REFERENCES universities(id),
  UNIQUE (university_id, name),
  UNIQUE (id, university_id)
);

CREATE TABLE programmes (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  university_id INTEGER NOT NULL REFERENCES universities(id),
  school_id INTEGER NOT NULL,
  years INTEGER NOT NULL,
  UNIQUE (university_id, name),
  FOREIGN KEY (school_id, university_id) REFERENCES schools(id, university_id)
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
  CHECK (type IN ('exam', 'test', 'quiz', 'assignment', 'tutorial', 'notes')),
  CHECK (status IN ('pending', 'approved', 'rejected'))
);

INSERT INTO universities (name, short_name) VALUES
  ('University of Zambia', 'UNZA'),
  ('Copperbelt University', 'CBU'),
  ('Levy Mwanawasa Medical University', 'LMMU');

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

CREATE TABLE suggestions (
  id SERIAL PRIMARY KEY,
  about TEXT NOT NULL,
  action TEXT NOT NULL,
  university TEXT,
  details TEXT NOT NULL,
  contact TEXT,
  status TEXT DEFAULT 'new',
  created_at TIMESTAMP DEFAULT NOW()
);
