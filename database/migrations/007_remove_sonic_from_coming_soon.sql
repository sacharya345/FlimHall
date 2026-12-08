DELETE FROM movies
WHERE lower(title) = lower('Sonic the Hedgehog 4')
  AND NOT EXISTS (
    SELECT 1 FROM screenings WHERE screenings.movie_id = movies.id
  );
