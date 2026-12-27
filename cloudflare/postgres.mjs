import { env } from 'cloudflare:workers'
import postgres from 'postgres'

export function databaseUrl() {
  return env.HYPERDRIVE?.connectionString
}

// Hyperdrive manages the verified TLS connection to Supabase and pools
// upstream sessions. The virtual connection string is request-specific.
export function openPostgres(connection) {
  return postgres(connection, {
    prepare: false,
    fetch_types: false,
    max: 1,
    max_pipeline: 1,
    connect_timeout: 15,
    query_timeout: 25,
  })
}
