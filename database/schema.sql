-- STUDYVERSE schema (PostgreSQL 13+). Safe to re-run.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username      text NOT NULL CHECK (username ~ '^[a-z0-9_]{3,20}$'),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_uq ON users (lower(username));

CREATE TABLE IF NOT EXISTS profiles (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  avatar_emoji text NOT NULL DEFAULT '🦊',
  avatar_color text NOT NULL DEFAULT '#8b7cf6',
  bio          text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id               uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  daily_goal_min        int  NOT NULL DEFAULT 120 CHECK (daily_goal_min BETWEEN 10 AND 1440),
  timezone              text NOT NULL DEFAULT 'UTC',
  bg_category           text NOT NULL DEFAULT 'all',
  bg_mode               text NOT NULL DEFAULT 'random' CHECK (bg_mode IN ('random','fixed')),
  bg_fixed              text,
  appearance            text NOT NULL DEFAULT 'auto' CHECK (appearance IN ('auto','light','dark')),
  pomodoro_focus_min    int  NOT NULL DEFAULT 25 CHECK (pomodoro_focus_min BETWEEN 1 AND 180),
  pomodoro_short_min    int  NOT NULL DEFAULT 5  CHECK (pomodoro_short_min BETWEEN 1 AND 60),
  pomodoro_long_min     int  NOT NULL DEFAULT 15 CHECK (pomodoro_long_min BETWEEN 1 AND 120),
  pomodoro_long_every   int  NOT NULL DEFAULT 4  CHECK (pomodoro_long_every BETWEEN 2 AND 12),
  auto_switch           boolean NOT NULL DEFAULT true,
  countdown_default_min int  NOT NULL DEFAULT 50 CHECK (countdown_default_min BETWEEN 1 AND 720),
  motivation_style      text NOT NULL DEFAULT 'random',
  hourly_reminders      boolean NOT NULL DEFAULT true,
  break_reminders       boolean NOT NULL DEFAULT true,
  hydration_reminders   boolean NOT NULL DEFAULT true,
  milestone_messages    boolean NOT NULL DEFAULT true,
  notifications_enabled boolean NOT NULL DEFAULT true,
  sound_enabled         boolean NOT NULL DEFAULT true,
  music_muted           boolean NOT NULL DEFAULT false,
  music_volume          real NOT NULL DEFAULT 0.5 CHECK (music_volume BETWEEN 0 AND 1),
  music_repeat          boolean NOT NULL DEFAULT true,
  updated_at            timestamptz NOT NULL DEFAULT now()
);

-- One running/paused timer per user. The SERVER owns the clock: clients never send durations.
CREATE TABLE IF NOT EXISTS active_timers (
  user_id        uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mode           text NOT NULL CHECK (mode IN ('stopwatch','countdown','pomodoro')),
  phase          text NOT NULL DEFAULT 'focus' CHECK (phase IN ('focus','short_break','long_break')),
  status         text NOT NULL CHECK (status IN ('running','paused')),
  target_ms      bigint,                         -- null for stopwatch
  accumulated_ms bigint NOT NULL DEFAULT 0,      -- counted time before the last resume
  resumed_at     timestamptz,                    -- null while paused
  started_at     timestamptz NOT NULL DEFAULT now(),
  cycle_count    int NOT NULL DEFAULT 0,         -- focus phases completed in this pomodoro run
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Only the backend inserts rows here (derived from active_timers). Leaderboards sum this table.
CREATE TABLE IF NOT EXISTS study_sessions (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode       text NOT NULL CHECK (mode IN ('stopwatch','countdown','pomodoro')),
  status     text NOT NULL CHECK (status IN ('completed','stopped')),
  started_at timestamptz NOT NULL,
  ended_at   timestamptz NOT NULL,
  duration_s int NOT NULL CHECK (duration_s > 0 AND duration_s <= 43200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at >= started_at),
  UNIQUE (user_id, started_at, mode)             -- blocks duplicate submissions
);
CREATE INDEX IF NOT EXISTS sessions_user_ended_idx ON study_sessions (user_id, ended_at DESC);
CREATE INDEX IF NOT EXISTS sessions_ended_idx ON study_sessions (ended_at);

CREATE TABLE IF NOT EXISTS achievements (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  description text NOT NULL,
  icon        text NOT NULL,
  metric      text NOT NULL,
  target      numeric NOT NULL,
  sort_order  int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code        text NOT NULL REFERENCES achievements(code) ON DELETE CASCADE,
  unlocked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, code)
);

INSERT INTO achievements (code,name,description,icon,metric,target,sort_order) VALUES
 ('first_session','First Focus Session','Complete your first study session','🌱','sessions',1,1),
 ('first_25','First 25 Minutes','Focus for 25 minutes in one session','⏱️','longest_session_min',25,2),
 ('one_hour_club','One Hour Club','Focus for a full hour in one session','🕐','longest_session_min',60,3),
 ('five_hour_day','Five Hour Study Day','Study 5 hours in a single day','🔥','best_day_hours',5,4),
 ('streak_7','Seven Day Streak','Study 7 days in a row','📅','longest_streak',7,5),
 ('streak_30','Thirty Day Streak','Study 30 days in a row','🏆','longest_streak',30,6),
 ('pomodoro_master','Pomodoro Master','Complete 25 Pomodoro focus sessions','🍅','pomodoros',25,7),
 ('early_bird','Early Bird','Start 3 sessions between 4am and 7am','🌅','early_bird',3,8),
 ('night_owl','Night Owl','Start 3 sessions between 11pm and 4am','🦉','night_owl',3,9),
 ('weekend_warrior','Weekend Warrior','Study on both Saturday and Sunday of one weekend','⚔️','weekend_pairs',1,10),
 ('hours_10','10 Study Hours','Reach 10 lifetime study hours','📘','total_hours',10,11),
 ('hours_50','50 Study Hours','Reach 50 lifetime study hours','📚','total_hours',50,12),
 ('hours_100','100 Study Hours','Reach 100 lifetime study hours','🎓','total_hours',100,13),
 ('personal_best','Personal Best','Beat your best study day','🚀','personal_bests',1,14)
ON CONFLICT (code) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description,
  icon=EXCLUDED.icon, metric=EXCLUDED.metric, target=EXCLUDED.target, sort_order=EXCLUDED.sort_order;
