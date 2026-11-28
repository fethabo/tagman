import path from "node:path";
import { z } from "zod";
import { readJson, fileExists } from "./utils/index.js";
import { formatSchemaError } from "./utils/schema-error.js";
import * as p from "@clack/prompts";

export const tagmanConfigSchema = z.object({
  tagName: z.enum(["version-only", "full"]).default("full"),
  packagesRoutes: z.array(z.string()).optional(),
  workspace: z.enum(["pnpm", "npm", "yarn", "bun"]).default("pnpm"),
  annotationMessage: z.string().optional(),
  github: z.object({
    createRelease: z.boolean().default(false),
    token: z.string().optional(),
    prerelease: z.boolean().default(false),
  }).optional(),
  npm: z.object({
    publish: z.boolean().default(false),
    access: z.enum(["public", "restricted"]).default("public"),
  }).optional(),
  plugins: z.array(z.string()).optional(),
  requireRemoteSync: z.boolean().optional(),
  // Commit types: the conventional type, or `merge` / `other` (#63, #69).
  commits: z.object({
    // Dropped from every commit list, the CHANGELOG and the tag message.
    exclude: z.array(z.string()).default([]),
    // Shown by the [f] "relevant only" view of the commit selection.
    relevant: z.array(z.string()).default(["feat", "fix", "perf"]),
  }).strict().optional(),
}).strict();

export type TagmanConfig = z.infer<typeof tagmanConfigSchema>;

const CONFIG_FILENAME = "tagman.config.json";

const DEFAULTS: TagmanConfig = {
  tagName: "full",
  workspace: "pnpm",
};

export async function loadConfig(cwd: string = process.cwd()): Promise<TagmanConfig> {
  const configPath = path.join(cwd, CONFIG_FILENAME);

  if (!(await fileExists(configPath))) {
    return DEFAULTS;
  }

  let raw: unknown;
  try {
    raw = await readJson(configPath);
  } catch (e) {
    p.log.error(`[tagman] Failed to parse ${CONFIG_FILENAME}: ${(e as Error).message}`);
    process.exit(1);
  }

  const result = tagmanConfigSchema.safeParse(raw);
  if (!result.success) {
    p.log.warn(`[tagman] Invalid config in ${CONFIG_FILENAME} — using defaults.\n${formatSchemaError(configPath, result.error)}`);
    return DEFAULTS;
  }

  return result.data;
}
