export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.DATABASE_URL && process.env.DISABLE_JOBS !== "1") (await import("./lib/server/jobs")).startJobs();
}
