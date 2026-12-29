-- Sustituto mínimo de Supabase Realtime (lo crea su propio servicio, no la imagen de Postgres): la tabla de
-- mensajes, donde se escriben los permisos de los canales privados, y el canal por el que se pregunta.
CREATE SCHEMA IF NOT EXISTS realtime;
CREATE TABLE IF NOT EXISTS realtime.messages (
  id UUID NOT NULL DEFAULT gen_random_uuid(), topic TEXT NOT NULL, extension TEXT NOT NULL, payload JSONB,
  event TEXT, private BOOLEAN DEFAULT FALSE, inserted_at TIMESTAMP NOT NULL DEFAULT NOW(), updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE OR REPLACE FUNCTION realtime.topic() RETURNS TEXT LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('realtime.topic', TRUE), ''); $$;
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE realtime.messages OWNER TO postgres;
GRANT USAGE ON SCHEMA realtime TO postgres, anon, authenticated, service_role;
GRANT SELECT, INSERT ON realtime.messages TO anon, authenticated, service_role;
