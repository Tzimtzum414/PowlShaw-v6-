#!/usr/bin/env node
import { getDatabase } from "../../../packages/db/src/client";
import { runCleanupExpired } from "../src/server/backup/cleanup";
import { getStorageProvider } from "../src/server/storage";

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf("--" + name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const { client } = await getDatabase();
  const result = await runCleanupExpired({
    client,
    provider: getStorageProvider(),
    ...(readArg("date") ? { dateKey: readArg("date") as string } : {}),
  });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
