export function postgresConfig(connectionString: string, ca?: string): {
  connectionString: string;
  ssl: false | { rejectUnauthorized: true; ca: string | string[] };
};
export function assertLocalTestDatabase(connectionString: string): void;
