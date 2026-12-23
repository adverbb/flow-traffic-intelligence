CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE IF NOT EXISTS experiments (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    configuration jsonb NOT NULL,
    result jsonb NOT NULL,
    network jsonb,
    bounds geometry(Polygon, 4326)
);
CREATE INDEX IF NOT EXISTS experiment_created_idx ON experiments(created_at DESC);
CREATE INDEX IF NOT EXISTS experiment_bounds_idx ON experiments USING gist(bounds);
