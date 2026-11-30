export function applyMigrations(
  connectionString: string,
  options?: { bootstrapSupabaseCompat?: boolean }
): Promise<{ totalFiles: number; newlyApplied: string[] }>;
