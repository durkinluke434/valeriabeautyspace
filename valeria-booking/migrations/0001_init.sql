-- Salon settings, treatments and staff. "version" is the optimistic lock for every change.
CREATE TABLE studio (
 id INTEGER PRIMARY KEY CHECK (id = 1),
 version INTEGER NOT NULL,
 state TEXT NOT NULL
);
CREATE TRIGGER studio_version BEFORE UPDATE ON studio
WHEN NEW.version <> OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'salon_version_required'); END;

CREATE TABLE bookings (
 id TEXT PRIMARY KEY,
 token TEXT NOT NULL UNIQUE,
 staff_id TEXT NOT NULL,
 date TEXT NOT NULL,
 start_min INTEGER NOT NULL,
 end_min INTEGER NOT NULL,
 busy_end INTEGER NOT NULL,
 status TEXT NOT NULL CHECK (status IN ('confirmed','cancelled','completed','no-show')),
 email TEXT NOT NULL,
 data TEXT NOT NULL,
 CONSTRAINT salon_invalid_interval CHECK (end_min > start_min AND busy_end >= end_min)
);
CREATE INDEX bookings_date ON bookings (date);
CREATE INDEX bookings_email ON bookings (email);

CREATE TABLE waitlist (
 id TEXT PRIMARY KEY,
 token TEXT NOT NULL UNIQUE,
 status TEXT NOT NULL CHECK (status IN ('waiting','offered','booked','withdrawn','expired')),
 email TEXT NOT NULL,
 data TEXT NOT NULL
);
CREATE INDEX waitlist_status ON waitlist (status);
CREATE INDEX waitlist_email ON waitlist (email);

CREATE TABLE blocks (id TEXT PRIMARY KEY, date TEXT NOT NULL, data TEXT NOT NULL);
CREATE TABLE closures (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE customer_notes (id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE messages (id TEXT PRIMARY KEY, data TEXT NOT NULL);

-- Everything that occupies a technician's time. The trigger is the final guard against double bookings.
CREATE TABLE calendar (
 id TEXT PRIMARY KEY,
 staff_id TEXT NOT NULL,
 date TEXT NOT NULL,
 start_min INTEGER NOT NULL,
 end_min INTEGER NOT NULL,
 expires TEXT,
 CONSTRAINT salon_invalid_interval CHECK (typeof(start_min) = 'integer' AND typeof(end_min) = 'integer' AND start_min >= 0 AND end_min <= 1440 AND end_min > start_min)
);
CREATE INDEX calendar_day ON calendar (staff_id, date);
CREATE TRIGGER calendar_overlap BEFORE INSERT ON calendar
WHEN NEW.expires IS NULL OR julianday(NEW.expires) > julianday('now')
BEGIN
 SELECT RAISE(ABORT, 'salon_calendar_overlap') WHERE EXISTS (
  SELECT 1 FROM calendar c
  WHERE c.staff_id = NEW.staff_id AND c.date = NEW.date AND c.id <> NEW.id
   AND c.start_min < NEW.end_min AND NEW.start_min < c.end_min
   AND (c.expires IS NULL OR julianday(c.expires) > julianday('now'))
 );
END;
CREATE TRIGGER calendar_immutable BEFORE UPDATE ON calendar
BEGIN SELECT RAISE(ABORT, 'salon_calendar_immutable'); END;
