import { z } from 'zod';
import type { WidgetManifest } from './types.js';

const manifestSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional(),
  version: z.number().int().positive().default(1),
  size: z.object({ w: z.number().positive(), h: z.number().positive() }),
  settings: z.array(z.record(z.unknown())).default([]),
  actions: z.array(z.string()).default([]),
  obs: z
    .object({
      shutdownWhenNotVisible: z.boolean().optional(),
      refreshOnScene: z.boolean().optional(),
    })
    .optional(),
});

export function parseManifest(value: unknown): WidgetManifest {
  return manifestSchema.parse(value) as WidgetManifest;
}
