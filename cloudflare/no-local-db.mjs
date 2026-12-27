// Local-only PGlite includes a WASM engine that must stay out of the Worker.
export class PGlite {
  constructor() {
    throw Error('Workers require a hosted PostgreSQL database.')
  }
}
