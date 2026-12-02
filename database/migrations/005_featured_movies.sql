ALTER TABLE movies
ADD COLUMN IF NOT EXISTS backdrop_url TEXT;

ALTER TABLE movies
ADD COLUMN IF NOT EXISTS trailer_url TEXT;

ALTER TABLE movies
ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;

-- Mark 6 showcase movies as featured using each movie's own poster_url image and official trailer embeds
UPDATE movies
SET is_featured = true,
    backdrop_url = COALESCE(NULLIF(backdrop_url, ''), poster_url),
    trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/d9MyW72ELq0')
WHERE lower(title) = 'avatar: the way of water';

UPDATE movies
SET is_featured = true,
    backdrop_url = COALESCE(NULLIF(backdrop_url, ''), poster_url),
    trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/Way9Dexny3w')
WHERE lower(title) = 'dune: part two';

UPDATE movies
SET is_featured = true,
    backdrop_url = COALESCE(NULLIF(backdrop_url, ''), poster_url),
    trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/zSWdZVtXT7E')
WHERE lower(title) = 'interstellar';

UPDATE movies
SET is_featured = true,
    backdrop_url = COALESCE(NULLIF(backdrop_url, ''), poster_url),
    trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/YoHD9XEInc0')
WHERE lower(title) = 'inception';

UPDATE movies
SET is_featured = true,
    backdrop_url = COALESCE(NULLIF(backdrop_url, ''), poster_url),
    trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/uYPbbksJxIg')
WHERE lower(title) = 'oppenheimer';

UPDATE movies
SET is_featured = true,
    backdrop_url = COALESCE(NULLIF(backdrop_url, ''), poster_url),
    trailer_url = COALESCE(NULLIF(trailer_url, ''), 'https://www.youtube.com/embed/gCcx85zbxz4')
WHERE lower(title) = 'blade runner 2049';
