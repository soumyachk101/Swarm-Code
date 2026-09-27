/**
 * HydraPairService - Service interface for storing and resolving Hydra pairs.
 *
 * Hydra pairs are user-defined configurations that determine which provider
 * and model a Hydra lead's head threads run on. Pairs live in a simple JSON
 * file for v1; future migrations could move to SQLite.
 *
 * @module HydraPairService
 */
import type { HydraPair } from "@swarmcode/contracts";
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";

export interface HydraPairServiceShape {
  /** List all stored Hydra pairs. */
  readonly listPairs: () => Effect.Effect<ReadonlyArray<HydraPair>>;

  /** Get a single pair by id, or undefined. */
  readonly getPair: (id: string) => Effect.Effect<HydraPair | undefined>;

  /** Upsert a pair. Returns the upserted pair. */
  readonly upsertPair: (pair: HydraPair) => Effect.Effect<HydraPair>;

  /** Delete a pair by id. Returns whether one was removed. */
  readonly deletePair: (id: string) => Effect.Effect<boolean>;
}

export class HydraPairService extends Context.Service<HydraPairService, HydraPairServiceShape>()(
  "t3/orchestration/Services/HydraPairService",
) {}
