import { BadRequestException, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  SETTINGS_GROUPS,
  type Settings,
  type SettingsGroup,
  settingsSchema,
} from './settings.schema.js';

const CACHE_MS = 5_000;

@Injectable()
export class SettingsService {
  private cache?: { value: Settings; expires: number };

  constructor(private readonly prisma: PrismaService) {}

  /** All groups with defaults applied. Cached for a few seconds. */
  async getAll(): Promise<Settings> {
    if (this.cache && this.cache.expires > Date.now()) return this.cache.value;
    const rows = await this.prisma.appSetting.findMany({
      where: { key: { in: SETTINGS_GROUPS } },
    });
    const stored = new Map(rows.map((row) => [row.key, row.value]));
    const value = Object.fromEntries(
      SETTINGS_GROUPS.map((group) => [group, parseGroup(group, stored.get(group) ?? {})]),
    ) as Settings;
    this.cache = { value, expires: Date.now() + CACHE_MS };
    return value;
  }

  async get<K extends SettingsGroup>(group: K): Promise<Settings[K]> {
    return (await this.getAll())[group];
  }

  /** Merges a partial update into a group, validates it, and stores the result. */
  async update<K extends SettingsGroup>(
    group: K,
    patch: Record<string, unknown>,
  ): Promise<{ before: Settings[K]; after: Settings[K] }> {
    const before = await this.get(group);
    const schema = settingsSchema[group];
    const unknownKeys = Object.keys(patch).filter((key) => !(key in schema.shape));
    if (unknownKeys.length) {
      throw new BadRequestException(`Unknown ${group} settings: ${unknownKeys.join(', ')}`);
    }
    const result = schema.safeParse({ ...before, ...patch });
    if (!result.success) {
      throw new BadRequestException(z.prettifyError(result.error).split('\n'));
    }
    const after = result.data as Settings[K];
    await this.prisma.appSetting.upsert({
      where: { key: group },
      update: { value: after },
      create: { key: group, value: after },
    });
    this.cache = undefined;
    return { before, after };
  }

  invalidate(): void {
    this.cache = undefined;
  }
}

/** Applies defaults; values that no longer validate fall back to the default per field. */
function parseGroup(group: SettingsGroup, stored: unknown) {
  const schema = settingsSchema[group];
  const input = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {};
  const full = schema.safeParse(input);
  if (full.success) return full.data;
  const defaults = schema.parse({});
  const merged: Record<string, unknown> = { ...defaults };
  for (const [key, value] of Object.entries(input)) {
    if (!(key in schema.shape)) continue;
    if (schema.safeParse({ ...defaults, [key]: value }).success) merged[key] = value;
  }
  return schema.parse(merged);
}
