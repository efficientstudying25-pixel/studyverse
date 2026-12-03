const { z } = require('zod');
const { isValidTz } = require('./time');

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/, 'Username: 3-20 letters, numbers or underscores');
const password = z.string().min(8, 'Password must be at least 8 characters').max(100);

const settingsSchema = z.object({
  dailyGoalMin: z.number().int().min(10).max(1440),
  timezone: z.string().refine(isValidTz, 'Invalid timezone'),
  bgCategory: z.string().max(30),
  bgMode: z.enum(['random', 'fixed']),
  bgFixed: z.string().max(60).nullable(),
  appearance: z.enum(['auto', 'light', 'dark']),
  pomodoroFocusMin: z.number().int().min(1).max(180),
  pomodoroShortMin: z.number().int().min(1).max(60),
  pomodoroLongMin: z.number().int().min(1).max(120),
  pomodoroLongEvery: z.number().int().min(2).max(12),
  autoSwitch: z.boolean(),
  countdownDefaultMin: z.number().int().min(1).max(720),
  motivationStyle: z.string().max(30),
  hourlyReminders: z.boolean(),
  breakReminders: z.boolean(),
  hydrationReminders: z.boolean(),
  milestoneMessages: z.boolean(),
  notificationsEnabled: z.boolean(),
  soundEnabled: z.boolean(),
  musicMuted: z.boolean(),
  musicVolume: z.number().min(0).max(1),
  musicRepeat: z.boolean(),
}).partial().strict();

const profileSchema = z.object({
  displayName: z.string().trim().min(1).max(40),
  avatarEmoji: z.string().min(1).max(8),
  avatarColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  bio: z.string().max(200),
}).partial().strict();

const toSnake = (s) => s.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const toCamel = (s) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

module.exports = { username, password, settingsSchema, profileSchema, toSnake, toCamel };
