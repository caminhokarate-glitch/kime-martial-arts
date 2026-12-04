-- KIME MARTIAL ARTS: esquema D1 preparado para a API.
-- Atenção: este arquivo ainda não foi aplicado a nenhum banco.
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY,
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 display_name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','professor')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS classes (
 id TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 modality TEXT NOT NULL,
 schedule TEXT,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS students (
 id TEXT PRIMARY KEY,
 display_name TEXT NOT NULL,
 class_id TEXT NOT NULL REFERENCES classes(id),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 id TEXT PRIMARY KEY,
 class_id TEXT NOT NULL REFERENCES classes(id),
 lesson_date TEXT NOT NULL,
 created_by TEXT REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(class_id,lesson_date)
);
CREATE TABLE IF NOT EXISTS attendance (
 session_id TEXT NOT NULL REFERENCES sessions(id),
 student_id TEXT NOT NULL REFERENCES students(id),
 status TEXT NOT NULL CHECK(status IN ('pending','present','absent','justified')),
 reason TEXT,
 updated_by TEXT REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(session_id,student_id)
);
CREATE TABLE IF NOT EXISTS attendance_audit (
 id TEXT PRIMARY KEY,
 session_id TEXT NOT NULL REFERENCES sessions(id),
 student_id TEXT NOT NULL REFERENCES students(id),
 previous_status TEXT,
 next_status TEXT NOT NULL,
 reason TEXT,
 changed_by TEXT NOT NULL,
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(lesson_date);
CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);
CREATE INDEX IF NOT EXISTS idx_attendance_status ON attendance(status);
