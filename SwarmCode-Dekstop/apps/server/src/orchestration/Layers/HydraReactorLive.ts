/**
 * HydraReactorLive - Implementation.
 *
 * Watches for threads created as Hydra heads (marked by `hydraParentThreadId`),
 * starts provider sessions for them, sends their delegation tasks, and emits
 * `hydra.head.*` events back to the lead thread as heads progress.
 *
 * @module HydraReactorLive
 */
import * as Cause from "effect/Cause";
import * as Crypto from "effect/Crypto";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";

import * as ServerActivation from "../../serverActivation.ts";

import {
  ProviderDriverKind,
  ProviderSession,
  ThreadId,
  CommandId,
  EventId,
} from "@swarmcode/contracts";

import { HydraReactor, type HydraReactorShape } from "../Services/HydraReactor.ts";
import { HydraPairService } from "../Services/HydraPairService.ts";
import { ProviderService } from "../../provider/Services/ProviderService.ts";
import { OrchestrationEngineService } from "../Services/OrchestrationEngine.ts";
import { ProjectionSnapshotQuery } from "../Services/ProjectionSnapshotQuery.ts";
import { makeDrainableWorker } from "@swarmcode/shared/DrainableWorker";

const HYDRA_DEFAULT_MAX_HEADS = 4;
const HYDRA_ABSOLUTE_MAX_HEADS = 8;

function buildHydraHeadPrompt(task: string, index: number): string {
  return `[Swarm Code Hydra - Head #${index + 1}]\nYou are one agent in a multi-agent team. Your specific task:\n\n${task}\n\nWhen done, reply with a concise report of what you accomplished.`;
}

/**
 * Normalize a possibly-undefined model selection into a clean record.
 */
const cleanModelSelection = (
  modelSelection: Record<string, unknown> | undefined,
): Record<string, unknown> => {
  if (!modelSelection || Object.keys(modelSelection).length === 0) return {};
  const out: Record<string, unknown> = {};
  if (modelSelection.model) out.model = modelSelection.model;
  if (modelSelection.effort) out.effort = modelSelection.effort;
  return out;
};

interface ActiveHeadRecord {
  head: {
    headThreadId: ThreadId;
    leadThreadId: ThreadId;
    index: number;
    task: string;
    profile: string | undefined;
    status: "running" | "completed" | "failed" | "stopped";
    summary: string | undefined;
    activity: string | undefined;
    toolCalls: number;
    tokens: number;
    startedAt: string;
    finishedAt: string | undefined;
  };
  pair: {
    id: string;
    provider: string;
    orchestratorModel?: string;
    orchestratorEffort?: string;
    workerProvider?: string;
    workerModel?: string;
    workerEffort?: string;
    maxHeads?: number;
    name?: string;
    headProfiles: Array<{
      id: string;
      name: string;
      provider?: string;
      model?: string;
      effort?: string;
    }>;
  };
  task: string;
  profile: string | undefined;
}

const make = Effect.gen(function* () {
  const crypto = yield* Crypto.Crypto;
  const randomUUID = crypto.randomUUIDv4;
  const orchestrationEngine = yield* OrchestrationEngineService;
  const providerService = yield* ProviderService;
  const projectionSnapshotQuery = yield* ProjectionSnapshotQuery;
  const hydraPairService = yield* HydraPairService;

  const nowIso = Effect.map(DateTime.now, DateTime.formatIso);

  const activeHeads = new Map<ThreadId, ActiveHeadRecord>();

  const emitHeadEvent = (input: {
    readonly leadThreadId: ThreadId;
    readonly type: string;
    readonly headThreadId?: ThreadId;
    readonly headIndex?: number;
    readonly headTask?: string;
    readonly headSummary?: string;
    readonly headStatus?: string;
    readonly headsTotal?: number;
    readonly headsCompleted?: number;
    readonly headsFailed?: number;
  }) =>
    Effect.gen(function* () {
      const uuid = yield* randomUUID;
      const commandId = `server:hydra:delegation-stream:${uuid}`;
      const now = yield* nowIso;

      yield* orchestrationEngine.dispatch({
        type: "thread.activity.append",
        commandId: CommandId.make(commandId as never),
        threadId: input.leadThreadId,
        activity: {
          id: EventId.make(`hydra-${uuid}` as never),
          tone: "info" as const,
          kind: "hydra.delegation-stream" as never,
          summary: `Hydra: ${input.type}` as never,
          payload: {
            type: input.type,
            leadThreadId: input.leadThreadId,
            headThreadId: input.headThreadId ?? null,
            headIndex: input.headIndex ?? null,
            headTask: input.headTask ?? null,
            headSummary: input.headSummary ?? null,
            headStatus: input.headStatus ?? null,
            headsTotal: input.headsTotal ?? null,
            headsCompleted: input.headsCompleted ?? null,
            headsFailed: input.headsFailed ?? null,
            createdAt: now,
          },
          turnId: null,
          createdAt: now as never,
        },
        createdAt: now as never,
      });
    });

  const checkBatchComplete = (leadThreadId: ThreadId) =>
    Effect.gen(function* () {
      const leadHeads = [...activeHeads.values()].filter(
        (h) => h.head.leadThreadId === leadThreadId,
      );
      const allFinished = leadHeads.every((h) => h.head.status !== "running");
      if (!allFinished) return;

      const completed = leadHeads.filter((h) => h.head.status === "completed").length;
      const done = leadHeads.filter((h) => h.head.status !== "running").length;
      const failed = done - completed;

      yield* emitHeadEvent({
        leadThreadId,
        type: "hydra.batch.completed",
        headsTotal: leadHeads.length,
        headsCompleted: completed,
        headsFailed: failed,
      });

      yield* Effect.logInfo("hydraReactor: batch completed", {
        leadThreadId,
        total: leadHeads.length,
        completed,
        failed,
      });
    });

  const handleRuntimeEvent = (
    headThreadId: ThreadId,
    type: string,
    payload: Record<string, unknown>,
  ) =>
    Effect.gen(function* () {
      const slot = activeHeads.get(headThreadId);
      if (!slot) return;

      const { head, pair } = slot;
      const maxHeads = pair.maxHeads ?? HYDRA_DEFAULT_MAX_HEADS;

      switch (type) {
        case "turn.completed": {
          head.status = "completed";
          head.finishedAt = yield* nowIso;
          head.summary =
            (payload.content as { text?: string } | undefined)?.text?.slice(0, 500) ?? "Completed";

          yield* emitHeadEvent({
            leadThreadId: head.leadThreadId,
            type: "hydra.head.completed",
            headThreadId,
            headIndex: head.index,
            headTask: head.task,
            headSummary: head.summary,
            headStatus: "completed",
            headsTotal: maxHeads,
          });
          yield* checkBatchComplete(head.leadThreadId);
          break;
        }

        case "turn.aborted":
        case "session.exited": {
          head.status = "stopped";
          head.finishedAt = yield* nowIso;

          yield* emitHeadEvent({
            leadThreadId: head.leadThreadId,
            type: "hydra.head.stopped",
            headThreadId,
            headIndex: head.index,
            headTask: head.task,
            headsTotal: maxHeads,
          });
          yield* checkBatchComplete(head.leadThreadId);
          break;
        }

        case "session.failed": {
          const reason = (payload as { reason?: string }).reason ?? "Session failed";
          head.status = "failed";
          head.finishedAt = yield* nowIso;
          head.summary = reason;

          yield* emitHeadEvent({
            leadThreadId: head.leadThreadId,
            type: "hydra.head.failed",
            headThreadId,
            headIndex: head.index,
            headTask: head.task,
            headSummary: head.summary,
            headsTotal: maxHeads,
          });
          yield* checkBatchComplete(head.leadThreadId);
          break;
        }

        default:
          break;
      }
    });

  const handleThreadCreated = (payload: Record<string, unknown>) =>
    Effect.gen(function* () {
      const hydraParentThreadId = payload.hydraParentThreadId as ThreadId | undefined;
      if (!hydraParentThreadId) {
        return;
      }

      const headThreadId = payload.threadId as ThreadId;

      // Look up the lead thread to find its Hydra pair
      const leadDetail = yield* projectionSnapshotQuery
        .getThreadDetailById(hydraParentThreadId, { activityKinds: ["hydra.delegation"] })
        .pipe(
          Effect.map(Option.getOrUndefined),
          Effect.orElseSucceed(() => undefined),
        );

      if (!leadDetail) {
        yield* Effect.logWarning("hydraReactor: lead thread not found", {
          leadThreadId: hydraParentThreadId,
        });
        return;
      }

      const leadMeta = (leadDetail as Record<string, unknown>).meta as
        | Record<string, unknown>
        | undefined;
      const pairId = leadMeta?.hydraPairId as string | undefined;
      if (!pairId) {
        yield* Effect.logWarning("hydraReactor: lead thread has no hydraPairId", {
          leadThreadId: hydraParentThreadId,
        });
        return;
      }

      const pair = yield* hydraPairService.getPair(pairId);
      if (!pair) {
        yield* Effect.logWarning("hydraReactor: pair not found", { pairId });
        return;
      }

      // Find pending delegation tasks from lead thread
      const leadActivities = (leadDetail as Record<string, unknown>).activities as
        | Array<{ kind: string; payload: Record<string, unknown> }>
        | undefined;
      const pendingTasks = (leadActivities ?? [])
        .filter((a) => a.kind === "hydra.delegation")
        .filter((a) => !(a.payload as Record<string, unknown> | null)?.assignedTo);

      if (pendingTasks.length === 0 || !pendingTasks[0]) {
        yield* Effect.logWarning("hydraReactor: no pending delegation tasks", { headThreadId });
        return;
      }

      const taskEntry = pendingTasks[0];
      const task = (taskEntry.payload as Record<string, unknown>).task as string;
      const profile = (taskEntry.payload as Record<string, unknown>).profile as string | undefined;
      const headIndex = activeHeads.size;
      const startedAt = yield* nowIso;

      const head: ActiveHeadRecord["head"] = {
        headThreadId,
        leadThreadId: hydraParentThreadId,
        index: headIndex,
        task,
        profile,
        status: "running",
        summary: undefined,
        activity: undefined,
        toolCalls: 0,
        tokens: 0,
        startedAt,
        finishedAt: undefined,
      };

      activeHeads.set(headThreadId, {
        head,
        pair: pair as never,
        task,
        profile,
      });

      // Resolve provider/model for this head
      const workerProvider = pair.workerProvider ?? pair.provider;
      const workerModel = pair.workerModel;
      const workerEffort = pair.workerEffort;

      const profileEntry = profile
        ? pair.headProfiles.find((p) => p.name.toLowerCase() === profile.toLowerCase())
        : null;
      const headProvider = profileEntry?.provider ?? workerProvider;
      const headModel = profileEntry?.model ?? workerModel;
      const headEffort = profileEntry?.effort ?? workerEffort;

      const headModelSelection = cleanModelSelection({
        ...(headModel ? { model: headModel } : {}),
        ...(headEffort ? { effort: headEffort } : {}),
      });

      // Start provider session for the head thread
      yield* providerService
        .startSession(headThreadId, {
          threadId: headThreadId,
          provider: headProvider as never,
          modelSelection: headModelSelection as never,
          runtimeMode: "full-access",
        })
        .pipe(
          Effect.catch((error) =>
            Effect.gen(function* () {
              head.status = "failed";
              head.finishedAt = yield* nowIso;
              head.summary = String(error);
              yield* Effect.logError("hydraReactor: failed to start head session", {
                headThreadId,
                error: String(error),
              });
            }),
          ),
        );

      // Send the delegation task as the first turn
      yield* providerService
        .sendTurn({
          threadId: headThreadId,
          input: buildHydraHeadPrompt(task, headIndex) as never,
          modelSelection: headModelSelection as never,
        })
        .pipe(
          Effect.catch((error) =>
            Effect.gen(function* () {
              head.status = "failed";
              head.finishedAt = yield* nowIso;
              head.summary = `Failed to send task: ${String(error)}`;
            }),
          ),
        );

      // Emit head-started event to lead thread
      const uuid = yield* randomUUID;
      const commandId = `server:hydra:head-started:${uuid}`;
      yield* orchestrationEngine.dispatch({
        type: "thread.activity.append",
        commandId: CommandId.make(commandId as never),
        threadId: hydraParentThreadId,
        activity: {
          id: EventId.make(`hydra-${uuid}` as never),
          tone: "info" as const,
          kind: "hydra.head.started" as never,
          summary: `Head #${headIndex + 1} started` as never,
          payload: {
            headThreadId,
            headIndex,
            headTask: task,
            headProvider,
            headModel: headModelSelection.model ?? null,
          },
          turnId: null,
          createdAt: (yield* nowIso) as never,
        },
        createdAt: (yield* nowIso) as never,
      });
    });

  const processInput = (input: {
    source: "domain" | "runtime";
    type: string;
    threadId: ThreadId;
    payload: Record<string, unknown>;
  }) =>
    Effect.gen(function* () {
      if (input.source === "domain" && input.type === "thread.created") {
        yield* handleThreadCreated(input.payload);
      } else if (input.source === "runtime" && activeHeads.has(input.threadId)) {
        yield* handleRuntimeEvent(input.threadId, input.type, input.payload);
      }
    });

  // Drainable worker processes domain + runtime events sequentially
  const domainWorker = yield* makeDrainableWorker(
    (evt: {
      source: "domain" | "runtime";
      type: string;
      threadId: ThreadId;
      payload: Record<string, unknown>;
    }) =>
      processInput(evt).pipe(
        Effect.catchCauseIf(
          (cause) => !Cause.hasInterruptsOnly(cause),
          (cause) =>
            Effect.logWarning("hydraReactor: error processing event", {
              source: evt.source,
              eventType: evt.type,
              error: Cause.pretty(cause),
            }),
        ),
      ),
  );

  const start: () => Effect.Effect<void, never, Scope.Scope> = () =>
    Effect.gen(function* () {
      // Fan domain events (thread.created with hydra parent)
      yield* ServerActivation.forkParked(
        Stream.runForEach(orchestrationEngine.streamDomainEvents, (event) => {
          if ((event as unknown as { type: string }).type !== "thread.created") {
            return Effect.void;
          }
          const evt = event as unknown as {
            type: string;
            threadId: ThreadId;
            payload: Record<string, unknown>;
          };
          return domainWorker.enqueue({
            source: "domain" as const,
            type: evt.type,
            threadId: evt.threadId,
            payload: evt.payload,
          });
        }),
      );

      // Fan runtime events (track head progress)
      yield* ServerActivation.forkParked(
        Stream.runForEach(providerService.streamEvents, (event) => {
          const evt = event as unknown as {
            type: string;
            threadId: ThreadId;
            payload: Record<string, unknown>;
          };
          if (
            evt.type !== "turn.completed" &&
            evt.type !== "turn.aborted" &&
            evt.type !== "session.exited" &&
            evt.type !== "session.failed"
          ) {
            return Effect.void;
          }
          return domainWorker.enqueue({
            source: "runtime" as const,
            type: evt.type,
            threadId: evt.threadId,
            payload: evt.payload,
          });
        }),
      );

      yield* Effect.logInfo("hydraReactor started");
    });

  return {
    start,
    drain: domainWorker.drain,
  } satisfies HydraReactorShape;
});

export const HydraReactorLive = Layer.effect(HydraReactor, make);
