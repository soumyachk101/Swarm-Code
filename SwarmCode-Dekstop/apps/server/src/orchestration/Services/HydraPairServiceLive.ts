// @effect-diagnostics preferSchemaOverJson:off schemaSyncInEffect:off tryCatchInEffectGen:off
/**
 * HydraPairService Live - JSON-file-backed Hydra pair store.
 *
 * Pairs are persisted as a JSON array in `{dataDir}/hydra-pairs.json`. The
 * file is written atomically so a crash mid-write cannot corrupt it.
 *
 * @module HydraPairServiceLive
 */
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../../config.ts";

import { HydraPair } from "@swarmcode/contracts";
import { HydraPairService, type HydraPairServiceShape } from "./HydraPairService.ts";
import { writeFileStringAtomically } from "../../atomicWrite.ts";

const PAIRS_FILENAME = "hydra-pairs.json";

const HydraPairArray = Schema.Array(HydraPair);

const makeHydraPairService = Effect.gen(function* () {
  const { settingsPath } = yield* ServerConfig.ServerConfig;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const baseDir = path.dirname(settingsPath);
  const pairsFilePath = path.join(baseDir, PAIRS_FILENAME);

  const readPairs = Effect.gen(function* () {
    const exists = yield* fs.exists(pairsFilePath);
    if (!exists) return [] as ReadonlyArray<HydraPair>;

    const raw = yield* fs.readFileString(pairsFilePath);
    try {
      return Schema.decodeUnknownSync(HydraPairArray)(JSON.parse(raw));
    } catch {
      yield* Effect.logWarning("hydraPairService: failed to decode pairs file, returning empty");
      return [] as ReadonlyArray<HydraPair>;
    }
  }).pipe(
    Effect.provideService(FileSystem.FileSystem, fs),
    Effect.provideService(Path.Path, path),
    Effect.orElseSucceed(() => [] as ReadonlyArray<HydraPair>),
  );

  const writePairs = (pairs: ReadonlyArray<HydraPair>) =>
    Effect.gen(function* () {
      const json = `${JSON.stringify(Schema.encodeSync(HydraPairArray)(pairs), null, 2)}\n`;
      yield* writeFileStringAtomically({ filePath: pairsFilePath, contents: json });
    }).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
      Effect.ignore,
    );

  return {
    listPairs: () => readPairs,

    getPair: (id: string) => Effect.map(readPairs, (pairs) => pairs.find((p) => p.id === id)),

    upsertPair: (pair: HydraPair) =>
      Effect.gen(function* () {
        const pairs = yield* readPairs;
        const index = pairs.findIndex((p) => p.id === pair.id);
        const next = index >= 0 ? pairs.toSpliced(index, 1, pair) : [...pairs, pair];
        yield* writePairs(next);
        return pair;
      }),

    deletePair: (id: string) =>
      Effect.gen(function* () {
        const pairs = yield* readPairs;
        const index = pairs.findIndex((p) => p.id === id);
        if (index < 0) return false;
        yield* writePairs(pairs.toSpliced(index, 1));
        return true;
      }),
  } satisfies HydraPairServiceShape;
});

export const HydraPairServiceLive = Layer.effect(HydraPairService, makeHydraPairService);
