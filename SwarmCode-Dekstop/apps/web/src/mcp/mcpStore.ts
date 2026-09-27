import { create } from "zustand";

import type {
  MCPTransportKind,
  MCPTransport,
  MCPField,
  MCPCatalogEntry,
  MCPResolvedServer,
  MCPToolSummary,
  MCPProbeResult,
  MCPConnection,
  MCPSetupGuide,
  MCPConnectionState,
  MCPCustomServer,
  MCPCustomServerVariable,
  MCPCustomServerKind,
  MCPCustomError,
} from "./types";
import { MCPCustomServerCatalogEntry, MCPCustomServerMakeID } from "./types";

// ─── Helpers ───────────────────────────────────────────────────────────────

function notConnected(): MCPConnectionState {
  return { tag: "notConnected" };
}

function connecting(): MCPConnectionState {
  return { tag: "connecting" };
}

function connected(toolCount: number): MCPConnectionState {
  return { tag: "connected", toolCount };
}

function isConnected(state: MCPConnectionState): boolean {
  return state.tag === "connected";
}

function needsSetup(guide: MCPSetupGuide): MCPConnectionState {
  return { tag: "needsSetup", guide };
}

// ─── Event emitter ────────────────────────────────────────────────────────

type Listener = () => void;

function createEmitter() {
  const listeners = new Set<Listener>();
  return {
    subscribe(fn: Listener): () => void {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    emit() {
      for (const fn of listeners) fn();
    },
  };
}

const emitter = createEmitter();

// ─── Mock probe ───────────────────────────────────────────────────────────

const MOCK_TOOLS: MCPToolSummary[] = [
  { name: "list_resources", summary: "List available resources" },
  { name: "read_resource", summary: "Read a resource by URI" },
  { name: "call_tool", summary: "Invoke a tool with arguments" },
  { name: "search", summary: "Search across resources" },
];

function mockProbe(entry: MCPCatalogEntry): MCPProbeResult {
  const toolCount = 3 + Math.floor(Math.random() * 3);
  return {
    serverName: entry.name,
    serverVersion: "1.0.0",
    tools: MOCK_TOOLS.slice(0, toolCount),
  };
}

// ─── Validation ───────────────────────────────────────────────────────────

function validVariableKey(key: string): boolean {
  if (key.length === 0) return false;
  const first = key.charAt(0);
  if (
    !(first >= "a" && first <= "z") &&
    !(first >= "A" && first <= "Z") &&
    first !== "_"
  ) {
    return false;
  }
  for (let i = 1; i < key.length; i++) {
    const c = key.charAt(i);
    if (c === undefined) continue;
    const ok =
      (c >= "a" && c <= "z") ||
      (c >= "A" && c <= "Z") ||
      (c >= "0" && c <= "9") ||
      c === "_" ||
      c === "-" ||
      c === ".";
    if (!ok) return false;
  }
  return true;
}

function validateCustom(
  server: MCPCustomServer,
  existingIDs: Set<string>,
): MCPCustomError | null {
  const name = server.name.trim();
  if (name.length === 0) return { tag: "emptyName" };

  const id = MCPCustomServerMakeID(name);
  if (existingIDs.has(id)) return { tag: "takenName", name };

  if (server.kind === "stdio") {
    if (server.command.trim().length === 0) return { tag: "emptyCommand" };
  }

  if (server.kind === "http") {
    const url = server.url.trim();
    if (!url.startsWith("https://") && !url.startsWith("http://")) {
      return { tag: "badURL" };
    }
  }

  const variables: MCPCustomServerVariable[] =
    server.kind === "stdio" ? server.env : server.headers;

  const seen = new Set<string>();
  for (const v of variables) {
    if (!validVariableKey(v.key)) return { tag: "badVariableKey", key: v.key };
    const lower = server.kind === "http" ? v.key.toLowerCase() : v.key;
    if (seen.has(lower)) return { tag: "duplicateVariableKey", key: v.key };
    seen.add(lower);
  }

  return null;
}

// ─── Resolve entry ────────────────────────────────────────────────────────

export function resolveEntry(entry: MCPCatalogEntry, values: Record<string, string>): MCPResolvedServer {
  function fill(text: string): string {
    let out = text;
    for (const field of entry.fields) {
      let value = values[field.key]?.trim() ?? field.defaultValue ?? "";
      const token = `{${field.key}}`;
      if (out.includes("://" + token)) {
        value = value.trim();
        for (const scheme of ["https://", "http://"]) {
          if (value.toLowerCase().startsWith(scheme)) {
            value = value.slice(scheme.length);
          }
        }
        while (value.endsWith("/")) {
          value = value.slice(0, -1);
        }
      }
      out = out.replaceAll(token, value);
    }
    return out;
  }

  const server: MCPResolvedServer = {
    id: entry.id,
    name: entry.name,
    args: [],
    env: {},
    headers: {},
  };

  switch (entry.transport.kind) {
    case "stdio": {
      const cmd = entry.transport.command;
      if (cmd !== undefined && cmd.length > 0) {
        server.command = cmd;
      }
      server.args = (entry.transport.args ?? []).map(fill);
      const envEntries: [string, string][] = [];
      for (const [k, v] of Object.entries(entry.env)) {
        const filled = fill(v);
        if (filled.length > 0) envEntries.push([k, filled]);
      }
      server.env = Object.fromEntries(envEntries);
      break;
    }
    case "http": {
      const url = entry.transport.url;
      if (url !== undefined && url.length > 0) {
        server.url = url;
      }
      const headerEntries: [string, string][] = [];
      for (const [k, v] of Object.entries(entry.transport.headers ?? {})) {
        const filled = fill(v);
        if (filled.length > 0) headerEntries.push([k, filled]);
      }
      server.headers = Object.fromEntries(headerEntries);
      break;
    }
    case "oauth":
      server.url = "http://localhost:3110/mcp/" + entry.id;
      server.oauthUpstream = fill(entry.transport.url ?? "");
      break;
  }

  return server;
}

// ─── Store interfaces ─────────────────────────────────────────────────────

export interface MCPStoreState {
  connections: Record<string, MCPConnection>;
  states: Record<string, MCPConnectionState>;
  drafts: Record<string, Record<string, string>>;
  customs: MCPCustomServer[];
}

export interface MCPStoreActions {
  state(id: string): MCPConnectionState;
  connection(id: string): MCPConnection | undefined;
  enabledServers(entries: MCPCatalogEntry[]): MCPResolvedServer[];
  allEntries(
    customs: MCPCustomServer[],
    catalogEntries: MCPCatalogEntry[],
  ): MCPCatalogEntry[];
  entryForId(
    customs: MCPCustomServer[],
    catalogEntries: MCPCatalogEntry[],
    id: string,
  ): MCPCatalogEntry | undefined;
  value(field: MCPField, entry: MCPCatalogEntry): string;
  setDraft(value: string, field: MCPField, entry: MCPCatalogEntry): void;
  canConnect(entry: MCPCatalogEntry): boolean;
  connect(entry: MCPCatalogEntry): void;
  disconnect(entry: MCPCatalogEntry): void;
  refresh(entry: MCPCatalogEntry): void;
  setEnabled(enabled: boolean, entry: MCPCatalogEntry): void;
  saveCustom(server: MCPCustomServer, replacingOldID?: string): MCPCustomError | null;
  deleteCustom(server: MCPCustomServer): void;
  saveCustomValues(
    values: { key: string; value: string; isSecret: boolean }[],
    id: string,
    oldEntry?: MCPCatalogEntry,
  ): boolean;
  storedValue(id: string, field: string, isSecret: boolean): string | undefined;
  subscribe(listener: Listener): () => void;
}

export type MCPStore = MCPStoreState & MCPStoreActions;

// ─── Probe timer tracking ─────────────────────────────────────────────────

const probeTimers: Record<string, Record<number, number>> = {};

// ─── Singleton ────────────────────────────────────────────────────────────

let _store: MCPStore | null = null;

export function getMCPStore(): MCPStore {
  if (_store) return _store;

  const created = create<MCPStore>()((set, get) => {
    function probeEntry(entry: MCPCatalogEntry): void {
      const currentState = get();
      const conn = currentState.connections[entry.id];
      if (!conn) return;

      if (entry.transport.kind === "oauth") {
        set((prev) => ({
          states: {
            ...prev.states,
            [entry.id]: needsSetup({
              title: "Sign in required",
              reason: "You need to sign in to this server before it can be used.",
              steps: [
                "Click the sign-in button below.",
                "Complete the authentication in your browser.",
              ],
              pageLabel: "Sign in",
              pageURL: resolveEntry(entry, conn.values).oauthUpstream ?? "",
            }),
          },
        }));
        emitter.emit();
        return;
      }

      const result = mockProbe(entry);

      set((prev) => {
        const connections: Record<string, MCPConnection> = { ...prev.connections };
        const states: Record<string, MCPConnectionState> = { ...prev.states };
        const existing = connections[entry.id];

        if (existing) {
          connections[entry.id] = {
            ...existing,
            connectedAt: new Date(),
            serverVersion: result.serverVersion ?? "",
            tools: result.tools,
          };
        }

        states[entry.id] = connected(result.tools.length);
        return { connections, states };
      });

      emitter.emit();
    }

    return {
      connections: {},
      states: {},
      drafts: {},
      customs: [],

      state(id: string): MCPConnectionState {
        return get().states[id] ?? notConnected();
      },

      connection(id: string): MCPConnection | undefined {
        return get().connections[id];
      },

      enabledServers(entries: MCPCatalogEntry[]): MCPResolvedServer[] {
        const { connections, states } = get();
        return entries
          .filter((entry) => {
            const conn = connections[entry.id];
            if (!conn || !conn.isEnabled) return false;
            const st = states[entry.id];
            return st !== undefined && isConnected(st);
          })
          .map((entry) => {
            const conn = connections[entry.id]!;
            return resolveEntry(entry, conn.values);
          })
          .sort((a, b) => a.id.localeCompare(b.id));
      },

      allEntries(customs: MCPCustomServer[], catalogEntries: MCPCatalogEntry[]): MCPCatalogEntry[] {
        const merged = new Map<string, MCPCatalogEntry>();
        for (const s of customs) merged.set(s.id, MCPCustomServerCatalogEntry(s));
        for (const e of catalogEntries) {
          if (!merged.has(e.id)) merged.set(e.id, e);
        }
        return Array.from(merged.values());
      },

      entryForId(
        customs: MCPCustomServer[],
        catalogEntries: MCPCatalogEntry[],
        id: string,
      ): MCPCatalogEntry | undefined {
        const custom = customs.find((s) => s.id === id);
        if (custom) return MCPCustomServerCatalogEntry(custom);
        return catalogEntries.find((e) => e.id === id);
      },

      value(field: MCPField, entry: MCPCatalogEntry): string {
        const currentState = get();
        const entryDrafts = currentState.drafts[entry.id];
        const draftVal = entryDrafts?.[field.key];
        if (draftVal !== undefined) {
          return draftVal;
        }
        const stored = currentState.connections[entry.id]?.values[field.key];
        if (stored !== undefined) return stored;
        return field.defaultValue ?? "";
      },

      setDraft(value: string, field: MCPField, entry: MCPCatalogEntry): void {
        set((prev) => ({
          drafts: {
            ...prev.drafts,
            [entry.id]: {
              ...prev.drafts[entry.id],
              [field.key]: value,
            },
          },
        }));
        emitter.emit();
      },

      canConnect(entry: MCPCatalogEntry): boolean {
        return entry.fields
          .filter((f) => f.isRequired)
          .every((f) => get().value(f, entry).length > 0);
      },

      connect(entry: MCPCatalogEntry): void {
        const existingTimers = probeTimers[entry.id];
        if (existingTimers) {
          for (const tid of Object.values(existingTimers)) window.clearTimeout(tid);
          delete probeTimers[entry.id];
        }

        set((prev) => {
          const connections = { ...prev.connections };
          const drafts = { ...prev.drafts };
          const states = { ...prev.states };

          let connection = connections[entry.id];
          if (!connection) {
            connection = {
              catalogID: entry.id,
              isEnabled: true,
              values: {},
              connectedAt: null,
              serverVersion: null,
              tools: [],
            };
          } else {
            connection = { ...connection, isEnabled: true };
          }

          const entryDrafts = drafts[entry.id];
          if (entryDrafts) {
            const vals: Record<string, string> = { ...connection.values };
            for (const field of entry.fields) {
              const draftVal = entryDrafts[field.key];
              if (typeof draftVal === "string") {
                vals[field.key] = draftVal;
              }
            }
            connection = { ...connection, values: vals };
            drafts[entry.id] = {};
          }

          connections[entry.id] = connection;
          states[entry.id] = connecting();

          return { connections, drafts, states };
        });

        emitter.emit();

        const delay = 1000 + Math.random() * 1000;
        const timerId = window.setTimeout(() => {
          delete probeTimers[entry.id];
          probeEntry(entry);
        }, delay);

        probeTimers[entry.id] = { ...(probeTimers[entry.id] ?? {}), [timerId]: timerId };
      },

      disconnect(entry: MCPCatalogEntry): void {
        const existingTimers = probeTimers[entry.id];
        if (existingTimers) {
          for (const tid of Object.values(existingTimers)) window.clearTimeout(tid);
          delete probeTimers[entry.id];
        }

        set((prev) => {
          const connections = { ...prev.connections };
          const states = { ...prev.states };
          const drafts = { ...prev.drafts };
          const customs = prev.customs.filter((s) => s.id !== entry.id);

          delete connections[entry.id];
          delete states[entry.id];
          delete drafts[entry.id];

          return { connections, states, drafts, customs };
        });
        emitter.emit();
      },

      refresh(entry: MCPCatalogEntry): void {
        set((prev) => ({
          states: { ...prev.states, [entry.id]: connecting() },
        }));
        emitter.emit();

        const delay = 1000 + Math.random() * 1000;
        window.setTimeout(() => {
          probeEntry(entry);
        }, delay);
      },

      setEnabled(enabled: boolean, entry: MCPCatalogEntry): void {
        set((prev) => {
          const connections = { ...prev.connections };
          const conn = connections[entry.id];
          if (!conn) return prev;
          connections[entry.id] = { ...conn, isEnabled: enabled };
          return { connections };
        });
        emitter.emit();
      },

      saveCustom(server: MCPCustomServer, replacingOldID?: string): MCPCustomError | null {
        const name = server.name.trim();
        if (name.length === 0) return { tag: "emptyName" };

        const id = replacingOldID ?? MCPCustomServerMakeID(name);

        set((prev) => {
          const customs = [...prev.customs];
          const existingIndex = customs.findIndex((s) => s.id === id);

          const normalized: MCPCustomServer = existingIndex >= 0
            ? { ...customs[existingIndex], ...server, id }
            : { ...server, id };

          if (existingIndex >= 0) {
            customs[existingIndex] = normalized;
          } else {
            customs.push(normalized);
          }

          const connections = { ...prev.connections };
          const states = { ...prev.states };
          const conn = connections[id];
          if (conn) {
            connections[id] = {
              ...conn,
              connectedAt: null,
              serverVersion: null,
              tools: [],
            };
            states[id] = notConnected();
          }

          return { customs, connections, states };
        });

        emitter.emit();
        return null;
      },

      deleteCustom(server: MCPCustomServer): void {
        const entry = MCPCustomServerCatalogEntry(server);
        get().disconnect(entry);
        set((prev) => ({
          customs: prev.customs.filter((s) => s.id !== server.id),
        }));
        emitter.emit();
      },

      saveCustomValues(
        values: { key: string; value: string; isSecret: boolean }[],
        id: string,
        _oldEntry?: MCPCatalogEntry,
      ): boolean {
        set((prev) => {
          const connections = { ...prev.connections };
          let connection = connections[id];
          if (!connection) {
            connection = {
              catalogID: id,
              isEnabled: true,
              values: {},
              connectedAt: null,
              serverVersion: null,
              tools: [],
            };
          } else {
            connection = { ...connection };
          }

          const nextValues: Record<string, string> = {};
          for (const item of values) {
            if (item.value.trim().length > 0) {
              nextValues[item.key] = item.value;
            }
          }
          connection.values = nextValues;
          connections[id] = connection;

          return { connections };
        });

        emitter.emit();
        return true;
      },

      storedValue(id: string, field: string, _isSecret: boolean): string | undefined {
        return get().connections[id]?.values[field];
      },

      subscribe(listener: Listener): () => void {
        return emitter.subscribe(listener);
      },
    };
  });

  _store = created.getState();
  return _store;
}

export function resetMCPStore(): void {
  _store = null;
}

// Re-export helpers for consumers
export { MCPCustomServerMakeID };
export type { MCPCustomServer };
