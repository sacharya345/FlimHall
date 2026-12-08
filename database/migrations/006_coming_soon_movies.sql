ALTER TABLE movies
ADD COLUMN IF NOT EXISTS release_date DATE
CHECK (release_date BETWEEN DATE '1888-01-01' AND DATE '2100-12-31');

INSERT INTO movies (title, description, genre, duration_min, age_rating, release_year, release_date)
VALUES
  ('Children of Blood and Bone', 'In Orisha, a young woman sets out to restore magic and challenge the rulers who took it from her people.', 'Fantasy / Adventure', 120, 'Not rated', 2027, DATE '2027-01-15'),
  ('The Rescue', 'A former rodeo cowboy and his dog race to rescue his kidnapped daughter.', 'Action / Drama', 120, 'Not rated', 2027, DATE '2027-01-29'),
  ('K-POP: The Debut', 'A Korean-American performer enters a televised Seoul competition for a place in a new K-pop group.', 'Drama / Music', 120, 'Not rated', 2027, DATE '2027-02-26'),
  ('Sonic the Hedgehog 4', 'Sonic and his friends return for another high-speed adventure.', 'Action / Adventure', 120, 'Not rated', 2027, DATE '2027-03-19')
ON CONFLICT (lower(title)) DO UPDATE
SET release_date = EXCLUDED.release_date
WHERE movies.release_date IS NULL;
