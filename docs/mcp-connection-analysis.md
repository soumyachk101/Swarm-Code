# MCP Connection Issue Analysis

> **Date:** 2025-07-20
> **Scope:** Read-only investigation — no code changes made.

---

## What "MCP not connecting" means in this codebase

The codebase has **no concept of a "maximum" MCP setting** — there is no cap on the number of servers, no `maxMCP` flag, no "maximum mode" toggle. If MCP is failing to connect, the root cause is one of the concrete failure paths below.

---

## MCP Connection Architecture (high level)

```
Settings (MCPServerSpec[])
  → MCPHub.connections[key]  ← one Connection per server
      → MCPStdioConnection   (local server via subprocess)
      or
      → MCPWire.post()       (remote server via HTTP/SSE)
```

Each server gets its own `Connection` struct (a `struct`, not a class — value type, actor-isolated inside the `MCPHub` actor).

---

## Connection Flow (step by step)

### For stdio (local) servers

1. `MCPHub.connect(id, spec)` is called
2. A new `Connection` is created and stored
3. `startStdio()` runs:
   - `LoginEnvironment.which(command)` finds the executable on PATH
   - `MCPStdioConnection.launch()` spawns the subprocess
   - Sends `initialize` JSON-RPC request (60s timeout)
   - Waits for reply with `result` object
   - Sends `notifications/initialized` notification
4. `initialized = true` — server is ready

### For HTTP (remote) servers

1. `MCPHub.connect(id, spec)` is called
2. A new `Connection` is created and stored
3. `httpRPC()` runs on first call:
   - Validates URL
   - Sends `initialize` POST (60s timeout)
   - Checks for `result` object in response body
   - Sends `notifications/initialized` notification
4. `initialized = true` — server is ready
5. Subsequent calls reuse `sessionID` from the initialize response

---

## All Error / Failure Points

### 1. `"<command> isn't installed."` (stdio only)

**File:** `MCPHub.swift:281`
**Cause:** `LoginEnvironment.which(command)` returned nil.
**Fix:** The executable must be in the user's login shell PATH. Check which shell the user runs (zsh, bash, fish) and whether the command is in that shell's PATH. The app reads `LoginEnvironment.current` — this is a snapshot at launch.

### 2. `"The server quit."`

**File:** `MCPHub.swift:246, 259, 268, 272`
**Causes:**
- The subprocess exited before sending a reply (exit code shown in error)
- The server crashed during startup
- `didRestart` is true (the server already crashed and was restarted once — second crash = hard failure)
**Fix:** Run the MCP server manually from the terminal to see if it crashes on its own. Check stderr output.

### 3. `"The server didn't answer in time."`

**File:** `MCPHub.swift:261`
**Cause:** The server started but did not respond to the `initialize` request within 60 seconds.
**Fix:** The server may be doing heavy work at startup, or stuck waiting for input. Check server logs.

### 4. `"The server sent something unexpected: missing result."`

**File:** `MCPHub.swift:297, 323`
**Cause:** The server responded to `initialize` but the response didn't have a `result` field, or it had an `error` field (per `MCPWire.errorMessage()` check at line 235-238).
**Fix:** This means the server itself returned an error JSON-RPC response during initialization. Run the server manually to see the error.

### 5. `"The server sent something unexpected: empty reply."`

**File:** `MCPHub.swift:319, 337`
**Cause:** HTTP server returned an empty response body.
**Fix:** Check if the HTTP server is running and reachable. Verify the URL.

### 6. `"The server address is invalid."`

**File:** `MCPHub.swift:312`
**Cause:** The URL string is not a valid URL (e.g., missing scheme, malformed).
**Fix:** Ensure the URL starts with `http://` or `https://`.

### 7. `"The server answered <status>."`

**File:** `MCPHub.swift:350`
**Cause:** HTTP server returned a non-2xx status code.
**Fix:** Check the server's HTTP status. 404, 500, 401 all land here.

### 8. `"The server sent something unexpected: invalid reply."`

**File:** `MCPHub.swift:348`
**Cause:** HTTP request failed at the network level (no status code received).
**Fix:** Network connectivity issue. Check firewall, proxy, or DNS.

### 9. Generic `MCPHubError.server(...)`

**File:** `MCPHub.swift:304`
**Cause:** A non-MCPHub, non-CancellationError was thrown during stdio start and wrapped.
**Fix:** The inner `error.localizedDescription` tells the real story. Look at the full error chain.

---

## Connection Lifecycle Edge Cases

### The `initialized` flag prevents re-initialization

**File:** `MCPHub.swift:268`
```swift
if let connection = stdio, connection.process.isRunning, initialized { return }
```
If a server process is alive and `initialized` is true, `ensureStdio` returns immediately. If the process is alive but the handshake never completed, this still returns without error — the subsequent `rpc` call will fail.

### The `didRestart` flag prevents infinite restart loops

**File:** `MCPHub.swift:269-274`
```swift
if stdio != nil {
    if didRestart {
        dead = true
        throw MCPHubError.server("The server quit.")
    }
    didRestart = true
}
```
If the server crashes once, it gets one restart. If it crashes again, it's marked dead permanently.

### HTTP servers track session IDs

**File:** `MCPHub.swift:325`
```swift
sessionID = posted.sessionID ?? sessionID
```
The `sessionID` from the `initialize` response is sent as a header in subsequent requests. If the server requires session continuity and the app loses the sessionID, subsequent calls will fail.

---

## How to Diagnose

### Step 1: Identify the exact error message
The error the user sees maps directly to one of the error strings above. Find the exact text.

### Step 2: Check the server manually
```bash
# For stdio servers — run the command directly
npx -y @modelcontextprotocol/server-<name>

# For HTTP servers — test the endpoint
curl -X POST http://localhost:<port>/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'
```

### Step 3: Check PATH
The app uses `LoginEnvironment.current` which captures the user's login shell environment. If the MCP server binary is in a shell-specific PATH (e.g., `.zshrc` adds it), the app may not see it. Run the MCP server from the same environment the app sees.

### Step 4: Check for port conflicts (HTTP)
If another process is already on the same port, the server may fail to start or return an error.

---

## Files Examined

| File | Role |
|------|------|
| `SwarmCode/Services/MCP/MCPHub.swift` | Central hub — manages all server connections |
| `SwarmCode/Services/MCP/MCPWire.swift` | JSON-RPC wire protocol helpers |
| `SwarmCode/Services/MCP/MCPProxy.swift` | HTTP proxy with SSE streaming |
| `SwarmCode/Services/MCP/MCPProbe.swift` | Connection health checker |
| `SwarmCode/Services/MCP/MCPStdioConnection.swift` | Stdio subprocess wrapper |
| `SwarmCode/Services/MCP/MCPOAuth.swift` | OAuth flow for HTTP servers |
| `SwarmCode/Services/MCP/MCPBridgeSource.swift` | JS bridge for in-app MCP |
| `SwarmCode/Services/MCP/MCPProviderConfig.swift` | Server config management |

---

## Summary

There is no "maximum MCP" setting in this codebase. The connection failure is almost certainly one of:

1. **Server binary not found** — PATH issue (`which` can't locate the command)
2. **Server crashes on startup** — subprocess exits with error
3. **Server times out** — takes >60s to respond to initialize
4. **Server returns error during init** — the server itself is misconfigured
5. **HTTP server unreachable** — wrong URL, network issue, or server not running

The error message displayed to the user will pinpoint exactly which of these is happening.
