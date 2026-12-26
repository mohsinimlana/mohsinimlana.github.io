#!/usr/bin/env node
/**
 * Convenience CLI to inspect routes or promote a hidden showcase project
 * to the General Portfolio (equivalent to setting "public": true in config/projects.json).
 *
 * Usage:
 *   npm run list
 *   npm run promote <slug>
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.resolve(__dirname, "../config/projects.json");

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const arg = process.argv[2];

if (!arg || arg === "--list") {
  console.log("Configured Portfolio Systems:\n");
  for (const p of config.projects) {
    if (p.public) {
      console.log(`  [PUBLIC (General) ]  ${p.slug.padEnd(36)}  ->  /projects/${p.slug}/`);
    } else {
      console.log(`  [HIDDEN (Combined)]  ${p.slug.padEnd(36)}  ->  /r/${p.slug}/`);
      console.log(`  [HIDDEN (Only)    ]  ${p.slug.padEnd(36)}  ->  /r/s/${p.slug}/`);
    }
  }
  process.exit(0);
}

const target = config.projects.find((p) => p.slug === arg);
if (!target) {
  console.error(`Project slug "${arg}" not found in config/projects.json`);
  process.exit(1);
}

if (target.public) {
  console.log(`"${arg}" is already public (General Portfolio).`);
  process.exit(0);
}

target.public = true;
fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n");
console.log(`Promoted "${arg}" -> public: true in config/projects.json`);
build();
