import type { z } from 'zod'
import type { catalog } from './schema'
export type Store = z.infer<typeof catalog>
export type Product = Store['products'][number]
export class Problem extends Error {}
