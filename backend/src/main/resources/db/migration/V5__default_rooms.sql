INSERT INTO rooms(name)
SELECT candidate.name
FROM (VALUES ('Sala 01'), ('Sala 02'), ('Sala 03'), ('Sala 04'), ('Sala 05'), ('Sala 06')) AS candidate(name)
WHERE NOT EXISTS (SELECT 1 FROM rooms WHERE rooms.name = candidate.name)
ORDER BY candidate.name
LIMIT (SELECT GREATEST(6 - count(*), 0) FROM rooms)
ON CONFLICT (name) DO NOTHING;
