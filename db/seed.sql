INSERT INTO rooms (id, label)
VALUES ('101', 'Room 101'), ('204', 'Room 204'), ('307', 'Room 307')
ON CONFLICT (id) DO NOTHING;

-- All dates and times are hotel local. The stable IDs also link to Part 1 records.
INSERT INTO guest_stays (id, room_id, guest_name, guest_email, check_in, checkout)
VALUES
  ('stay-ayesha', '204', 'Ayesha Khan', 'ayesha.khan@example.com', '2026-12-07 14:00', '2026-12-09 10:00'),
  ('stay-bilal', '204', 'Bilal Ahmed', 'bilal.ahmed@example.com', '2026-12-09 14:00', '2026-12-11 10:00'),
  ('stay-mira', '101', 'Mira Patel', 'mira.patel@example.com', '2026-12-08 15:00', '2026-12-10 10:00'),
  ('stay-omar', '307', 'Omar Malik', 'omar.malik@example.com', '2026-12-08 14:00', '2026-12-12 10:00')
ON CONFLICT (id) DO NOTHING;
