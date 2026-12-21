-- Fictitious examples only. No documents, clinical text, images or real contacts.
INSERT INTO patients(name, phone) VALUES
  ('Paciente Exemplo 01 - Fictício', '00000000000'),
  ('Paciente Exemplo 02 - Fictício', '00000000000'),
  ('Paciente Exemplo 03 - Fictício', '00000000000');
INSERT INTO professionals(name) VALUES ('Profissional Demonstração 01'), ('Profissional Demonstração 02');
INSERT INTO procedures(name, duration_minutes) VALUES ('Procedimento demonstrativo A', 30), ('Procedimento demonstrativo B', 45);
INSERT INTO appointments(patient_id, professional_id, room_id, procedure_id, starts_at, ends_at, notes)
SELECT p.id, pr.id, r.id, proc.id, CURRENT_DATE + TIME '09:00', CURRENT_DATE + TIME '09:30', 'Agendamento fictício para demonstração'
FROM patients p CROSS JOIN professionals pr CROSS JOIN rooms r CROSS JOIN procedures proc
WHERE p.name = 'Paciente Exemplo 01 - Fictício' AND pr.name = 'Profissional Demonstração 01'
AND r.name = 'Sala 01' AND proc.name = 'Procedimento demonstrativo A';
