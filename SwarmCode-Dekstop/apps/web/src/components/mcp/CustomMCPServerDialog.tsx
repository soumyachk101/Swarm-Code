"use client";

import { useState, useMemo, type ReactNode } from "react";
import { PlusIcon, Trash2Icon, GripVerticalIcon, Terminal, Globe } from "lucide-react";
import { toastManager } from "~/components/ui/toast";
import { Button } from "~/components/ui/button";
import { Dialog, DialogPanel, DialogPopup, DialogHeader, DialogFooter, DialogTitle, DialogDescription } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { RadioGroup, Radio } from "~/components/ui/radio-group";
import { Switch } from "~/components/ui/switch";
import { Label } from "~/components/ui/label";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Separator } from "~/components/ui/separator";
import { Textarea } from "~/components/ui/textarea";
import { cn } from "~/lib/utils";

// ---------------------------------------------------------------------------
// Types (mirrors MCPCustom.swift / MCPCustomServer)
// ---------------------------------------------------------------------------

type TransportKind = "stdio" | "http";

interface VariableRow {
  readonly id: string;
  key: string;
  value: string;
  isSecret: boolean;
}

interface CustomMCPServerDraft {
  readonly name: string;
  readonly transport: TransportKind;
  readonly command: string;
  readonly args: string[];
  readonly url: string;
  readonly variables: readonly VariableRow[];
}

interface CustomMCPServerDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSave?: (server: CustomMCPServerDraft) => void;
}

// ---------------------------------------------------------------------------
// Validation (mirrors MCPCustomError + MCPCustomError.validate)
// ---------------------------------------------------------------------------

const VARIABLE_KEY_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_.\-]*$/;

function makeServerId(name: string): string {
  let slug = "";
  let lastWasDash = true;
  for (const ch of name.toLowerCase()) {
    if (/[a-z0-9]/.test(ch)) {
      slug += ch;
      lastWasDash = false;
    } else if (!lastWasDash) {
      slug += "-";
      lastWasDash = true;
    }
  }
  if (slug.endsWith("-")) slug = slug.slice(0, -1);
  return "custom-" + (slug.length === 0 ? "server" : slug);
}

function validateUrl(url: string): boolean {
  const trimmed = url.trim();
  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  const scheme = parsed.protocol.replace(":", "").toLowerCase();
  if (scheme !== "https" && scheme !== "http") return false;
  if (scheme === "http") {
    const host = parsed.hostname.toLowerCase();
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(host);
  }
  return true;
}

function validateDraft(draft: CustomMCPServerDraft): string | null {
  const name = draft.name.trim();
  if (name.length === 0) return "The server needs a name.";

  // Check for duplicate variable keys
  const seenKeys = new Map<string, number>();
  for (const v of draft.variables) {
    const key = v.key.trim();
    if (key.length === 0) continue;
    if (!VARIABLE_KEY_PATTERN.test(key)) {
      return `"${key}" is not a valid variable name: letters, digits, _, -, and ., starting with a letter or _.`;
    }
    const count = seenKeys.get(key) ?? 0;
    seenKeys.set(key, count + 1);
    if (count > 0) return `"${key}" is listed twice.`;
  }

  if (draft.transport === "stdio") {
    if (draft.command.trim().length === 0) return "A stdio server needs a command.";
  } else {
    if (!validateUrl(draft.url)) {
      return "The URL must start with https:// (or http:// for a local server).";
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let rowIdCounter = 0;
function nextRowId(): string {
  rowIdCounter += 1;
  return `var-${rowIdCounter}`;
}

function createEmptyVariable(): VariableRow {
  return { id: nextRowId(), key: "", value: "", isSecret: false };
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function SectionLabel({ children, className, htmlFor }: { children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <Label htmlFor={htmlFor} className={cn("text-xs font-medium text-foreground", className)}>
      {children}
    </Label>
  );
}

function ValidationAlert({ message }: { message: string }) {
  return (
    <Alert variant="error" className="rounded-lg">
      <AlertDescription className="text-2xs">{message}</AlertDescription>
    </Alert>
  );
}

interface VariableRowProps {
  row: VariableRow;
  index: number;
  transport: TransportKind;
  onKeyChange: (id: string, key: string) => void;
  onValueChange: (id: string, value: string) => void;
  onSecretToggle: (id: string, isSecret: boolean) => void;
  onRemove: (id: string) => void;
}

function VariableRow({
  row,
  onKeyChange,
  onValueChange,
  onSecretToggle,
  onRemove,
}: VariableRowProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-[min-content_1fr_1fr_auto_auto] items-center gap-2",
        "sm:grid-cols-[min-content_1fr_1fr_auto_auto]",
      )}
    >
      <GripVerticalIcon className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden />
      <Input
        placeholder="Key"
        value={row.key}
        onChange={(e) => onKeyChange(row.id, e.target.value)}
        className="h-8"
        size="compact"
        aria-label="Variable key"
      />
      <Input
        placeholder={row.isSecret ? "Secret value" : "Value"}
        type={row.isSecret ? "password" : "text"}
        value={row.value}
        onChange={(e) => onValueChange(row.id, e.target.value)}
        className="h-8"
        size="compact"
        aria-label="Variable value"
      />
      <div className="flex items-center gap-1.5">
        <Label className="text-2xs text-muted-foreground shrink-0" htmlFor={`secret-${row.id}`}>
          Secret
        </Label>
        <Switch
          id={`secret-${row.id}`}
          size="sm"
          checked={row.isSecret}
          onCheckedChange={(checked) => onSecretToggle(row.id, checked ?? false)}
          aria-label="Mark as secret"
        />
      </div>
      <Button
        type="button"
        size="icon-micro"
        variant="ghost-muted"
        onClick={() => onRemove(row.id)}
        aria-label={`Remove ${row.key || "variable"}`}
        className="text-destructive/80 hover:text-destructive"
      >
        <Trash2Icon className="size-3" />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------------

export default function CustomMCPServerDialog({
  open,
  onOpenChange,
  onSave,
}: CustomMCPServerDialogProps) {
  const [transport, setTransport] = useState<TransportKind>("stdio");
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [argsText, setArgsText] = useState("");
  const [url, setUrl] = useState("");
  const [variables, setVariables] = useState<readonly VariableRow[]>([]);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);

  const validationError = useMemo(
    () =>
      validateDraft({
        name,
        transport,
        command,
        args: argsText.split(/\s+/).filter((s) => s.length > 0),
        url,
        variables,
      }),
    [name, transport, command, argsText, url, variables],
  );

  const showError = attemptedSubmit && validationError !== null;

  const resetForm = () => {
    setTransport("stdio");
    setName("");
    setCommand("");
    setArgsText("");
    setUrl("");
    setVariables([]);
    setAttemptedSubmit(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) resetForm();
    onOpenChange(next);
  };

  const addVariable = () => {
    setVariables((prev) => [...prev, createEmptyVariable()]);
  };

  const removeVariable = (id: string) => {
    setVariables((prev) => prev.filter((v) => v.id !== id));
  };

  const updateVariableKey = (id: string, key: string) => {
    setVariables((prev) =>
      prev.map((v) => (v.id === id ? { ...v, key } : v)),
    );
  };

  const updateVariableValue = (id: string, value: string) => {
    setVariables((prev) =>
      prev.map((v) => (v.id === id ? { ...v, value } : v)),
    );
  };

  const toggleVariableSecret = (id: string, isSecret: boolean) => {
    setVariables((prev) =>
      prev.map((v) => (v.id === id ? { ...v, isSecret } : v)),
    );
  };

  const handleSave = () => {
    setAttemptedSubmit(true);
    const error = validateDraft({
      name,
      transport,
      command,
      args: argsText.split(/\s+/).filter((s) => s.length > 0),
      url,
      variables,
    });
    if (error !== null) {
      toastManager.add({
        type: "error",
        title: "Cannot save server",
        description: error,
      });
      return;
    }

    const draft: CustomMCPServerDraft = {
      name: name.trim(),
      transport,
      command: command.trim(),
      args: argsText.split(/\s+/).filter((s) => s.length > 0),
      url: url.trim(),
      variables,
    };

    onSave?.(draft);
    resetForm();
    onOpenChange(false);
  };

  const isStdio = transport === "stdio";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add custom MCP server</DialogTitle>
          <DialogDescription>
            Connect a custom Model Context Protocol server by stdio or HTTP transport.
          </DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="grid gap-5">
            {/* Server name */}
            <div className="grid gap-1.5">
              <SectionLabel htmlFor="mcp-server-name">Server name</SectionLabel>
              <Input
                id="mcp-server-name"
                placeholder="My Custom Server"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-8"
                aria-invalid={showError && name.trim().length === 0}
                autoFocus
              />
            </div>

            {/* Transport type */}
            <div className="grid gap-2">
              <SectionLabel>Transport</SectionLabel>
              <RadioGroup
                value={transport}
                onValueChange={(val) => setTransport(val as TransportKind)}
                className="grid grid-cols-2 gap-2"
                aria-labelledby="transport-label"
              >
                <Radio
                  value="stdio"
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-lg border border-input bg-background px-3 py-2.5 text-left text-sm text-muted-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-checked:border-primary data-checked:bg-primary/5 data-checked:text-foreground",
                  )}
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                    <Terminal className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground">Stdio</div>
                    <div className="text-2xs text-muted-foreground">
                      Runs a local command
                    </div>
                  </div>
                </Radio>
                <Radio
                  value="http"
                  className={cn(
                    "flex cursor-pointer items-center gap-2.5 rounded-lg border border-input bg-background px-3 py-2.5 text-left text-sm text-muted-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-checked:border-primary data-checked:bg-primary/5 data-checked:text-foreground",
                  )}
                >
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
                    <Globe className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-foreground">HTTP</div>
                    <div className="text-2xs text-muted-foreground">
                      Remote server URL
                    </div>
                  </div>
                </Radio>
              </RadioGroup>
            </div>

            <Separator />

            {/* Stdio fields */}
            {isStdio ? (
              <div className="grid gap-4">
                <div className="grid gap-1.5">
                  <SectionLabel htmlFor="mcp-command">Command</SectionLabel>
                  <Input
                    id="mcp-command"
                    placeholder="npx"
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                    className="h-8 font-mono text-sm"
                    aria-invalid={showError && command.trim().length === 0}
                  />
                </div>
                <div className="grid gap-1.5">
                  <SectionLabel htmlFor="mcp-args">Arguments</SectionLabel>
                  <Textarea
                    id="mcp-args"
                    placeholder="-y @modelcontextprotocol/server-filesystem /path"
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    className="min-h-16 font-mono text-sm"
                    size="sm"
                  />
                  <span className="text-2xs text-muted-foreground">
                    One argument per line or space-separated.
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid gap-1.5">
                <SectionLabel htmlFor="mcp-url">Server URL</SectionLabel>
                <Input
                  id="mcp-url"
                  placeholder="https://mcp.example.com/sse"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="h-8 font-mono text-sm"
                  aria-invalid={showError && !validateUrl(url)}
                />
              </div>
            )}

            <Separator />

            {/* Variables section */}
            <div className="grid gap-3">
              <div className="flex items-center justify-between">
                <SectionLabel>
                  {isStdio ? "Environment variables" : "Headers"}
                </SectionLabel>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={addVariable}
                  className="gap-1"
                >
                  <PlusIcon className="size-3" />
                  Add {isStdio ? "variable" : "header"}
                </Button>
              </div>

              {variables.length > 0 ? (
                <div className="grid gap-2">
                  {/* Header row */}
                  <div
                    className={cn(
                      "grid items-center gap-2 px-1 text-2xs font-medium text-muted-foreground",
                      "grid-cols-[min-content_1fr_1fr_auto_auto]",
                      "sm:grid-cols-[min-content_1fr_1fr_auto_auto]",
                    )}
                  >
                    <span className="size-3.5 shrink-0" />
                    <span>Key</span>
                    <span>Value</span>
                    <span className="w-[4.5rem] shrink-0 text-center">Secret</span>
                    <span className="size-4 shrink-0" />
                  </div>
                  {variables.map((row) => (
                    <VariableRow
                      key={row.id}
                      row={row}
                      index={variables.indexOf(row)}
                      transport={transport}
                      onKeyChange={updateVariableKey}
                      onValueChange={updateVariableValue}
                      onSecretToggle={toggleVariableSecret}
                      onRemove={removeVariable}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-2xs text-muted-foreground py-1">
                  No {isStdio ? "environment variables" : "headers"} configured.
                  Click the button above to add one.
                </p>
              )}
            </div>

            {/* Validation error */}
            {showError && validationError !== null && (
              <ValidationAlert message={validationError} />
            )}
          </div>
        </DialogPanel>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button onClick={handleSave}>Save server</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
