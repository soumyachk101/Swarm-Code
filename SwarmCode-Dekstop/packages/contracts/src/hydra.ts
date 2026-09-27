import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { ProviderDriverKind } from "./providerInstance.ts";
import { IsoDateTime, NonNegativeInt, PositiveInt, ThreadId } from "./baseSchemas.ts";

// ── HydraHeadProfile ────────────────────────────────────────────────
// A named, purpose-tuned head configuration. When the lead's delegation
// names a profile (by name or slug), that head runs with this profile's
// model/effort instead of the pair's shared worker fields.

export const HydraHeadProfile = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  provider: Schema.optional(ProviderDriverKind),
  model: Schema.optional(Schema.String),
  effort: Schema.optional(Schema.String),
});
export type HydraHeadProfile = typeof HydraHeadProfile.Type;

// ── HydraPair ───────────────────────────────────────────────────────
// A provider + model pairing that determines how Hydra heads run.
// `orchestratorModel`/`orchestratorEffort` = the lead's own (nil = use whatever the thread picked).
// `workerProvider`/`workerModel`/`workerEffort` = where heads run (nil = same as lead).
// `maxHeads` = concurrency cap (nil = unlimited, falls back to a default).
// `headProfiles` = purpose-tuned overrides ("quick", "deep", etc.).

export const HydraPair = Schema.Struct({
  id: Schema.String,
  provider: ProviderDriverKind,
  orchestratorModel: Schema.optional(Schema.String),
  orchestratorEffort: Schema.optional(Schema.String),
  workerProvider: Schema.optional(ProviderDriverKind),
  workerModel: Schema.optional(Schema.String),
  workerEffort: Schema.optional(Schema.String),
  maxHeads: Schema.optional(NonNegativeInt),
  name: Schema.optional(Schema.String),
  headProfiles: Schema.Array(HydraHeadProfile),
});
export type HydraPair = typeof HydraPair.Type;

// ── HydraHeadInfo (runtime) ────────────────────────────────────────
// Runtime state of one spawned head thread.

export const HydraHeadStatus = Schema.Literals(["running", "completed", "failed", "stopped"]);
export type HydraHeadStatus = typeof HydraHeadStatus.Type;

export const HydraHeadInfo = Schema.Struct({
  headThreadId: ThreadId,
  leadThreadId: ThreadId,
  index: NonNegativeInt,
  task: Schema.String,
  profile: Schema.optional(Schema.String),
  status: HydraHeadStatus,
  summary: Schema.optional(Schema.String),
  activity: Schema.optional(Schema.String),
  toolCalls: NonNegativeInt,
  tokens: NonNegativeInt,
  startedAt: IsoDateTime,
  finishedAt: Schema.optional(IsoDateTime),
});
export type HydraHeadInfo = typeof HydraHeadInfo.Type;

// ── HydraDelegationStreamEvent ──────────────────────────────────────
// Server-to-client event streamed to the lead thread whenever a head
// changes state (completed, failed, stopped).

export const HydraDelegationEventType = Schema.Literals([
  "hydra.head.completed",
  "hydra.head.failed",
  "hydra.head.stopped",
  "hydra.head.started",
  "hydra.batch.completed",
]);
export type HydraDelegationEventType = typeof HydraDelegationEventType.Type;

export const HydraDelegationStreamEvent = Schema.Struct({
  type: HydraDelegationEventType,
  leadThreadId: ThreadId,
  headThreadId: Schema.optional(ThreadId),
  headIndex: Schema.optional(NonNegativeInt),
  headTask: Schema.optional(Schema.String),
  headSummary: Schema.optional(Schema.String),
  headStatus: Schema.optional(HydraHeadStatus),
  headToolCalls: Schema.optional(NonNegativeInt),
  headTokens: Schema.optional(NonNegativeInt),
  headsTotal: Schema.optional(PositiveInt),
  headsCompleted: Schema.optional(NonNegativeInt),
  headsFailed: Schema.optional(NonNegativeInt),
  headsRunning: Schema.optional(NonNegativeInt),
  createdAt: IsoDateTime,
});
export type HydraDelegationStreamEvent = typeof HydraDelegationStreamEvent.Type;

// ── HydraThreadMeta (stored on ThreadMeta) ──────────────────────────
// Extra fields appended to a thread's meta when it's a Hydra head or lead.

export const HydraThreadRole = Schema.Literals(["lead", "head"]);
export type HydraThreadRole = typeof HydraThreadRole.Type;

export const HydraThreadMeta = Schema.Struct({
  role: HydraThreadRole,
  leadThreadId: Schema.optional(ThreadId),
  pairId: Schema.optional(Schema.String),
  maxHeads: Schema.optional(NonNegativeInt),
  headProfiles: Schema.optional(Schema.Array(HydraHeadProfile)),
});
export type HydraThreadMeta = typeof HydraThreadMeta.Type;

// ── Hydra budget constants (server-side guidance) ───────────────────

export const HYDRA_DEFAULT_MAX_HEADS = 4;
export const HYDRA_ABSOLUTE_MAX_HEADS = 8;
