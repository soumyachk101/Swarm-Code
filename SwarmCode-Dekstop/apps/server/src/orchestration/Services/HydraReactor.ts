/**
 * HydraReactor - Service interface for the Hydra delegation reactor.
 *
 * A Hydra lead thread spawns head threads (`hydraParentThreadId`) to execute
 * delegated sub-tasks in parallel. This reactor watches for newly created head
 * threads, starts provider sessions for them, sends their delegation tasks,
 * and emits `hydra.head.*` stream events to the lead thread as heads progress.
 *
 * @module HydraReactor
 */
import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import type * as Scope from "effect/Scope";

export interface HydraReactorShape {
  /**
   * Start watching for head threads and processing delegation events.
   * Idempotent; called once when the server starts.
   */
  readonly start: () => Effect.Effect<void, never, Scope.Scope>;

  /**
   * Wait for any in-flight processing to complete. Used during graceful shutdown.
   */
  readonly drain: Effect.Effect<void>;
}

export class HydraReactor extends Context.Service<HydraReactor, HydraReactorShape>()(
  "t3/orchestration/Services/HydraReactor",
) {}
