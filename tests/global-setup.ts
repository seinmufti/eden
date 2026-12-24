import type { TestProject } from "vitest/node";
import { startPostgres } from "../dev/postgres.mjs";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const { url, stop } = await startPostgres();
  project.provide("databaseUrl", url);
  return stop;
}
