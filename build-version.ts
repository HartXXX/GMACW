// @ts-ignore -- Node types are not installed; this runs only in Node at build time.
import { execSync } from "node:child_process";
import pkg from "./package.json" with { type: "json" };

/** "v0.1.42 (af7c295) · built 2026-12-25": the commit count is the build number. The site reads it (lib/server/versions.js). */
export function buildVersion(): string {
  const git = (args: string) => {
    try {
      return execSync(`git ${args}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    } catch {
      return "";
    }
  };
  const [major, minor] = pkg.version.split(".");
  return `v${major}.${minor}.${git("rev-list --count HEAD") || 0} (${git("rev-parse --short HEAD") || "0000000"}) · built ${new Date().toISOString().slice(0, 10)}`;
}
