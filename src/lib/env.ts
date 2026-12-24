import "server-only";

export const missingEnv = () =>
  ["DATABASE_URL", "SESSION_SECRET"].filter((name) => !process.env[name]);
