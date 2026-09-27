export type MCPTransportKind = "stdio" | "http" | "oauth";

export interface MCPTransport {
  kind: MCPTransportKind;
  command?: string;
  args?: string[];
  url?: string;
  headers?: Record<string, string>;
}

export type MCPFieldKind = "secret" | "text" | "path";

export interface MCPField {
  key: string;
  label: string;
  placeholder: string;
  kind: MCPFieldKind;
  help?: string;
  defaultValue?: string;
  isRequired: boolean;
}

export type MCPCategory = "developer" | "browser" | "search" | "work" | "data" | "cloud" | "knowledge";

export interface MCPCatalogEntry {
  id: string;
  name: string;
  vendor: string;
  summary: string;
  category: MCPCategory;
  asset: string;
  colorValue: number;
  isMonochrome: boolean;
  transport: MCPTransport;
  fields: MCPField[];
  env: Record<string, string>;
  docsURL: string;
  sampleTools: string[];
  keysURL?: string;
}

export interface MCPResolvedServer {
  id: string;
  name: string;
  command?: string;
  args: string[];
  env: Record<string, string>;
  url?: string;
  headers: Record<string, string>;
  oauthUpstream?: string;
}

export interface MCPToolSummary {
  name: string;
  summary?: string;
}

export interface MCPProbeResult {
  serverName?: string;
  serverVersion?: string;
  tools: MCPToolSummary[];
}

export interface MCPConnection {
  catalogID: string;
  isEnabled: boolean;
  values: Record<string, string>;
  connectedAt: Date | null;
  serverVersion: string | null;
  tools: MCPToolSummary[];
}

export interface MCPSetupGuide {
  title: string;
  reason: string;
  steps: string[];
  pageLabel: string;
  pageURL: string;
  note?: string;
}

export type MCPConnectionState =
  | { tag: "notConnected" }
  | { tag: "connecting" }
  | { tag: "connected"; toolCount: number }
  | { tag: "failed"; message: string }
  | { tag: "needsSetup"; guide: MCPSetupGuide };

export interface MCPCustomServerVariable {
  key: string;
  isSecret: boolean;
}

export type MCPCustomServerKind = "stdio" | "http";

export interface MCPCustomServer {
  id: string;
  name: string;
  kind: MCPCustomServerKind;
  command: string;
  args: string[];
  env: MCPCustomServerVariable[];
  url: string;
  headers: MCPCustomServerVariable[];

  /** The variables of the server's kind: `env` for stdio, `headers` for http. */
  variables?: MCPCustomServerVariable[];
}

export type MCPCustomError =
  | { tag: "emptyName" }
  | { tag: "takenName"; name: string }
  | { tag: "emptyCommand" }
  | { tag: "badURL" }
  | { tag: "badVariableKey"; key: string }
  | { tag: "duplicateVariableKey"; key: string };

// ─── UI-facing types ──────────────────────────────────────────────────────

export type MCPServerCategory = "Developer" | "Browser" | "Search" | "Work" | "Data" | "Cloud" | "Knowledge";

export interface MCPServerItem {
  id: string;
  name: string;
  vendor: string;
  summary: string;
  category: MCPServerCategory;
  action: string;
  sampleTools: string;
  docsUrl: string;
  isCustom?: boolean;
}

// ─── MCPCustomServer helpers ─────────────────────────────────────────────

export function MCPCustomServerMakeID(name: string): string {
  let slug = "";
  let lastWasDash = true;
  for (const ch of name.toLowerCase()) {
    if ((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9")) {
      slug += ch;
      lastWasDash = false;
    } else if (!lastWasDash) {
      slug += "-";
      lastWasDash = true;
    }
  }
  if (slug.endsWith("-")) slug = slug.slice(0, -1);
  return "custom-" + (slug.length > 0 ? slug : "server");
}

export function MCPCustomServerCatalogEntry(server: MCPCustomServer): MCPCatalogEntry {
  const variables = server.kind === "stdio" ? server.env : server.headers;
  const fields = variables.map((v) => ({
    key: v.key,
    label: v.key,
    placeholder: "",
    kind: v.isSecret ? ("secret" as const) : ("text" as const),
    isRequired: true,
  }));

  const placeholders: Record<string, string> = {};
  for (const v of variables) {
    placeholders[v.key] = `{${v.key}}`;
  }

  const transport: MCPTransport =
    server.kind === "stdio"
      ? { kind: "stdio", command: server.command, args: server.args }
      : { kind: "http", url: server.url, headers: placeholders };

  return {
    id: server.id,
    name: server.name,
    vendor: "Custom",
    summary:
      server.kind === "stdio"
        ? `Runs on this Mac: ${[server.command, ...server.args].join(" ")}.`
        : `Remote server at ${server.url}.`,
    category: "developer",
    asset: "",
    colorValue: 0,
    isMonochrome: true,
    transport,
    fields,
    env: server.kind === "stdio" ? placeholders : {},
    docsURL: "",
    sampleTools: [],
  };
}
