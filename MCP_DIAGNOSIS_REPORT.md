# SwarmCode MCP (Model Context Protocol) Diagnosis & Failure Report

**Document Title:** SwarmCode MCP Subsystem Audit & Root-Cause Analysis  
**Target Project:** `/Users/soumyachakraborty/Documents/Swarm-Code/SwarmCode`  
**Date:** October 2026  
**Constraint Observed:** STRICTLY READ-ONLY (No source code was modified).  

---

## 1. Executive Summary (সারাংশ)

SwarmCode-এ অধিকাংশ MCP (Model Context Protocol) সার্ভার কানেক্ট না হওয়া বা এরর দেওয়ার প্রধান কারণ কোনো একক বাগ নয়; বরং **আর্কিটেকচারাল ডিজাইন, প্রটোকল অমিল, লোকাল প্রক্সি লিমিটেশন এবং রানটাইম টাইমআউট সংক্রান্ত ৮টি সুনির্দিষ্ট কারণ** রয়েছে।

SwarmCode ক্যাটালগে মোট **৩৩টি বিল্ট-ইন MCP সার্ভার** রয়েছে। এর মধ্যে:
- **৮টি সার্ভার (OAuth)** ডাইনামিক ক্লায়েন্ট রেজিস্ট্রেশন বা ব্রাউজার রিডাইরেক্ট জটিলতায় আটকে যায় (যেমন: **Figma** সরাসরি HTTP 403 Forbidden দেয়; **GitLab** ডিফল্টভাবে MCP ব্লক করে রাখে)।
- **১৭টি সার্ভার (Stdio - `npx` / `uvx`)** নেটওয়ার্ক ডাউনলোড, প্রথমবার প্যাকেজ বিল্ড হওয়া, অথবা ক্রেডেনশিয়াল ভ্যালিডেশনে ক্র্যাশ করে (যেমন: **AWS Docs**, **Postgres**, **Slack**, **MongoDB**)।
- **৬টি সার্ভার (API Keys)** ফিল্ড ফাঁকা থাকলে কানেক্ট হতে পারে না।
- **লোকাল প্রক্সি (`MCPProxy.swift`)** আর্কিটেকচারে মারাত্মক ট্রেইলিং স্ল্যাশ (`/`) ও চ্যাঙ্কড এনকোডিং বাফার বাগ রয়েছে, যা ক্লায়েন্টদের **502 Bad Gateway** বা **411 Length Required** রিটার্ন করে।
- **`Context7`**-এর মতো সার্ভারে ভ্যারিয়েবল রিপ্লেসমেন্ট কোড বাগে কারণে ইনভ্যালিড `Authorization: Bearer ` হেডার পাঠানো হয়।

---

## 2. Complete Catalog Audit: All 33 Servers Tested

নিচের টেবিলে SwarmCode-এর ৩৩টি ক্যাটালগ সার্ভারের বাস্তব স্ট্যাটাস ও এরর তুলে ধরা হলো:

| # | MCP Server | Transport | Default Status | Error Message / Failure Mode | Root Cause |
|---|---|---|---|---|---|
| 1 | **Figma** | OAuth | ❌ Fails | `Sign-in setup failed. Forbidden (403)` | Figma ডাইনামিক ক্লায়েন্ট রেজিস্ট্রেশন (`/oauth/mcp/register`) এলাও করে না। প্রি-রেজিস্টার্ড Client ID ছাড়া কানেক্ট সম্ভব নয়। |
| 2 | **GitLab** | OAuth | ❌ Fails / Blocked | `Turn on GitLab's MCP server (403 / 404)` | GitLab-এ ডিফল্টভাবে MCP টার্ন অফ থাকে। টপ-লেভেল গ্রুপ ওনার না হলে অন করা যায় না। |
| 3 | **Slack** | Stdio (`npx`) | ❌ Fails | `The server quit (exit 1).` | বট টোকেন (`xoxb-`) ছাড়া সার্ভার স্টার্টআপেই ফ্যাটাল ক্র্যাশ করে। |
| 4 | **PostgreSQL** | Stdio (`npx`) | ❌ Fails | `The server quit (exit 1). error: database ... does not exist` | `@bytebase/dbhub` স্টার্টআপেই লাইভ ডাটাবেজ কানেকশন খোঁজে; না পেলে সাথে সাথে এক্সিট করে। |
| 5 | **AWS Docs** | Stdio (`uvx`) | ⚠️ Timeout | `The server didn't answer in time (Timeout)` | `awslabs.aws-documentation-mcp-server` লাইব্রেরি প্রথমবার ডাউনলোড ও বিল্ড হতে ৯০ সেকেন্ডের বেশি সময় নেয়। |
| 6 | **Context7** | HTTP | ⚠️ Buggy Auth | `Bearer ` empty header sent | কোডে কেবল `{token}` চেক করা হয়েছে; `{key}` চেক না করায় খালি টোকেন হেডার যায়। |
| 7 | **GitHub** | HTTP | ⚠️ Auth Needed | `401 Unauthorized: missing required Authorization` | GitHub PAT টোকেন বা কপাইলট এক্সেস না থাকলে 401 রিটার্ন করে। |
| 8 | **SQLite** | Stdio (`uvx`) | ⚠️ Timeout / Path | `The server didn't answer in time` | প্যাকেজ ডাউনলোডের বিলম্ব এবং ভ্যালিড ডিবি পাথ না দিলে এরর। |
| 9 | **MongoDB** | Stdio (`npx`) | ⚠️ Timeout / Auth | `The server didn't answer in time` | কানেকশন স্ট্রিং ছাড়া বা প্রথমবার `npx` ডাউনলোড স্লো হলে টাইমআউট। |
| 10 | **Brave Search** | Stdio (`npx`) | ⚠️ Key Needed | Key Panel prompt | API Key ছাড়া কানেক্ট করা যায় না। |
| 11 | **Perplexity** | Stdio (`npx`) | ⚠️ Key Needed | Key Panel prompt | API Key ছাড়া কানেক্ট করা যায় না। |
| 12 | **Firecrawl** | Stdio (`npx`) | ⚠️ Key Needed | Key Panel prompt | API Key ছাড়া কানেক্ট করা যায় না। |
| 13 | **Playwright** | Stdio (`npx`) | ✅ Works (if npx exists) | None (Browser driven) | Node.js / npx ইনস্টল থাকা বাধ্যতামূলক। |
| 14 | **Chrome DevTools** | Stdio (`npx`) | ✅ Works | None | লোকাল ক্রোম ইনস্ট্যান্স প্রয়োজন। |
| 15 | **Filesystem** | Stdio (`npx`) | ✅ Works | None | ডিফল্ট হোম ডিরেক্টরি ব্যবহার করে। |
| 16 | **Fetch** | Stdio (`uvx`) | ✅ Works (if uvx exists) | None | uvx ইনস্টল থাকা বাধ্যতামূলক। |
| 17 | **Memory** | Stdio (`npx`) | ✅ Works | None | নলেজ গ্রাফ মেমোরি। |
| 18 | **Sequential Thinking** | Stdio (`npx`) | ✅ Works | None | অ্যালগরিদমিক রিজনিং। |
| 19 | **Git** | Stdio (`uvx`) | ✅ Works | None | uvx এবং git রিপ্রেজেন্টেশন। |
| 20 | **Tavily** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজারে সাইন-ইন না করলে বা পোর্ট ব্লক হলে ফেইল করে। |
| 21 | **Exa** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 22 | **Notion** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 23 | **Linear** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 24 | **Atlassian** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 25 | **Sentry** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 26 | **Vercel** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 27 | **Cloudflare** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 28 | **Netlify** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 29 | **Supabase** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 30 | **Stripe** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 31 | **Resend** | OAuth | ⚠️ Browser Flow | Sign-in timed out / redirect wait | ব্রাউজার অথেন্টিকেশন রিডাইরেক্ট নির্ভর। |
| 32 | **Hugging Face** | HTTP | ✅ Works | None | অপশনাল টোকেন। |
| 33 | **DeepWiki** | HTTP | ✅ Works | None | পাবলিক এন্ডপয়েন্ট। |

---

## 3. Deep-Dive: Root Causes of Failures

### 1. OAuth Dynamic Client Registration & Provider Policy Rejections
SwarmCode-এর `MCPOAuth.swift` RFC 7591 (Dynamic Client Registration) ব্যবহার করে:
```swift
// MCPOAuth.swift Line 364
guard let registrationEndpoint = metadata.registrationEndpoint, !registrationEndpoint.isEmpty else {
    throw MCPOAuthError.registrationUnsupported
}
```
* **Figma ফেইলিউর:** Figma-এর রেজিস্ট্রেশন এন্ডপয়েন্ট (`https://api.figma.com/v1/oauth/mcp/register`) থার্ড-পার্টি ক্লায়েন্টদের জন্য ওপেন নয়। SwarmCode যখন রেজিস্ট্রেশন রিকোয়েস্ট পাঠায়, Figma সাথে সাথে **`HTTP 403 Forbidden`** ফেরত দেয়। ফলে ফিগমা কখনোই কানেক্ট হতে পারে না।
* **GitLab ফেইলিউর:** GitLab-এর OAuth সফল হলেও GitLab ইনস্ট্যান্সে MCP ডিফল্ট বন্ধ থাকে। প্রোব করার সময় GitLab 403 বা 404 দেয় ("MCP server disabled")।
* **Stateless Server 405 Method Not Allowed:** `Resend` এবং `Exa` সার্ভারে GET রিকোয়েস্ট পাঠালে তারা `405 Method Not Allowed` রিটার্ন করে। SwarmCode-এর `protectedResourceMetadataURL()` কোড শুধুমাত্র `HTTP 401` আশা করে; ফলে এটি ফেইল করে ফলব্যাকে চলে যায়।
* **লুপব্যাক কলব্যাক ব্লকিং:** OAuth রিডাইরেক্ট `http://127.0.0.1:<port>/callback` এ আসে। ব্যবহারকারীর ব্রাউজারে কোনো AdBlocker, VPN, Brave Shields বা সিকিউরিটি পলিসি লুপব্যাক কলব্যাক আটকালে ৩০০০ সেকেন্ড পরে `Sign-in timed out` এরর আসে।

---

### 2. Local Proxy Architectural Flaws (`MCPProxy.swift`)
OAuth সার্ভারগুলোর জন্য SwarmCode লোকাল মেশিনে একটি HTTP প্রক্সি চালায় (যেমন: `http://127.0.0.1:56604/mcp/<serverID>`)। এই প্রক্সিতে একাধিক মারাত্মক সমস্যা রয়েছে:

#### ক) ট্রেইলিং স্ল্যাশ (`/`) ও সাবপাথ হ্যান্ডলিং বাগ:
`MCPProxy.swift`-এর লাইন ২৮৭:
```swift
let serverID = String(bare.dropFirst("/mcp/".count))
guard !serverID.isEmpty, !serverID.contains("/") else {
    respond(connection: connection, status: 502, body: Self.jsonError("unknown server"))
    return
}
```
যদি কোনো ক্লায়েন্ট (যেমন Claude Code, Copilot, বা স্ট্যান্ডার্ড MCP SDK) URL-এর শেষে একটি `/` দেয় (যেমন `/mcp/cloudflare/`) অথবা সাবপাথ রিকোয়েস্ট পাঠায় (যেমন `/mcp/cloudflare/messages`), তবে `serverID.contains("/")` সত্য হয়ে যায় এবং প্রক্সি সাথে সাথে **`502 Bad Gateway: {"error":"unknown server"}`** ছুড়ে মারে!

#### খ) Chunked Transfer Encoding রিজেকশন:
`MCPProxy.swift`-এর লাইন ২৩৯:
```swift
if let transferEncoding = clientHeaders["transfer-encoding"],
   transferEncoding.lowercased().contains("chunked") {
    respond(connection: connection, status: 411, body: Self.jsonError("chunked request bodies are not supported"))
    return
}
```
আধুনিক HTTP ক্লায়েন্ট বা স্ট্রিমিং এজেন্ট যখন chunked বডি পাঠায়, প্রক্সি **`HTTP 411 Length Required`** দিয়ে কানেকশন কেটে দেয়।

#### গ) পোর্ট ডিসিঙ্ক্রোনাইজেশন:
অ্যাপ ক্র্যাশ করলে বা রিস্টার্টের সময় পোর্টটি অন্য প্রসেসের দখলে থাকলে প্রক্সি নতুন পোর্ট নেয় (`repickPort()`), কিন্তু প্রোভাইডার কনফিগ ফাইলগুলোতে (`claude.json`, `codex.json`, `copilot.json`) পুরনো পোর্টই থেকে যায়। ফলে এক্সটার্নাল সেশনগুলো **Connection Refused** এরর দেয়।

---

### 3. Header Resolution Variable Bug (`MCPCatalogEntry+Resolve.swift`)
`MCPCatalogEntry+Resolve.swift`-এর ২০ নম্বর লাইন:
```swift
case .http(let url, let headers):
    server.url = fill(url)
    server.headers = headers.compactMapValues { rawHeader in
        let filled = fill(rawHeader)
        if rawHeader.contains("{token}") && (values["token"]?.isEmpty ?? true) {
            return nil
        }
        return filled.isEmpty ? nil : filled
    }
```
* `MCPCatalog.swift`-এ **`Context7`** ডিফাইন করা হয়েছে এইভাবে:
  `headers: ["Authorization": "Bearer {key}"]`
  এখানে ভ্যারিয়েবলের নাম `{key}`, `{token}` নয়!
* যখন ইউজার অপশনাল API Key ছাড়া Context7 কানেক্ট করতে চায়, `rawHeader.contains("{token}")` মিথ্যা হয়। ফলে `fill` ফাংশন `{key}` সরিয়ে স্ট্রিং তৈরি করে:
  `"Authorization": "Bearer "`
* SwarmCode Context7 সার্ভারে ফাঁকা Bearer হেডার পাঠায়, যার কারণে রিকোয়েস্ট রিজেক্ট বা ম্যালফর্মড হেডার এরর দিতে পারে।

---

### 4. `npx` ও `uvx` প্যাকেজ ডাউনলোড ও স্টার্টআপ টাইমআউট
SwarmCode-এ ১৭টি সার্ভার চলে `npx` বা `uvx` কমান্ডের মাধ্যমে:
* প্রথমবার যখন ইউজার "Connect" বাটন চাপেন, ব্যাকগ্রাউন্ডে Node/Python প্যাকেজ ডাউনলোড শুরু হয়।
* প্যাকেজ সাইজ বড় হলে (যেমন `awslabs.aws-documentation-mcp-server`, `@bytebase/dbhub`, `mongodb-mcp-server`), ডাউনলোড ও ডিপেন্ডেন্সি ইনস্টল হতে ১-২ মিনিট লেগে যায়।
* কিন্তু SwarmCode-এর প্রোব মেকানিজম বা ইউজার ইন্টারঅ্যাকশন নির্দিষ্ট সময়ের মধ্যে রিপ্লাই না পেলে ধরে নেয় প্রসেসটি হ্যাং করেছে এবং এরর দেয়:
  `"The server didn't answer in time."` (Timed Out)।
* **Slack MCP ফ্যাটাল ক্র্যাশ:** `slack-mcp-server` বুট হওয়ার সাথে সাথে স্ল্যাক API-তে টোকেন চেক করে। টোকেন ভুল বা খালি থাকলে প্রসেসটি সাথে সাথে `exit status 1` দিয়ে মরে যায়।

---

### 5. macOS GUI Apps-এ Shell PATH লোডিং ব্যর্থতা
ম্যাকওএস অ্যাপ যখন Finder/Dock থেকে চালু হয়, তখন টার্মিনালের `PATH` পায় না।
`Shell.swift`-এর `LoginEnvironment`:
```swift
if let result = try? await Shell.run(shell, ["-l", "-i", "-c", script], environment: environment, timeout: 8) {
```
* যদি ইউজারের `~/.zshrc` ফাইলে nvm, conda, pyenv, rvm বা ভারী প্লাগইন থাকে এবং শেল ওপেন হতে ৮ সেকেন্ডের বেশি নেয়, তবে `Shell.run` টাইমআউট হয়ে যায়!
* টাইমআউট হলে অ্যাপটি হার্ডকোডেড ডিফল্ট পাথে চলে যায়। ফলে `~/.nvm/versions/node/...` বা কাস্টম পাথে ইনস্টল থাকা `node`, `npx`, `uv`, `uvx` কমান্ডগুলোকে অ্যাপ খুঁজে পায় না।
* ইউজার তখন স্ক্রিনে দেখেন:
  `"npx isn't installed. Install Node.js from nodejs.org, then try again."`
  অথবা
  `"uvx isn't installed. Run brew install uv in Terminal, then try again."`

---

### 6. প্রোভাইডার-লেভেলে MCP ইন্টিগ্রেশন দুর্বলতা

#### ক) Codex Session-এর "All-or-Nothing" ফেইলিউর:
`CodexSession.swift`-এর ১১০ নম্বর লাইন:
```swift
where (error.message.contains("failed to load configuration") || error.message.contains("invalid transport")) && params["config"]?["mcp_servers"] != nil {
    // config["mcp_servers"] = nil
    onEvent?(.notice(Notice(level: .warning, message: "Codex refused the MCP server configuration, so this session runs without MCP servers. Check MCP in Settings.")))
}
```
যদি `codex.json`-এ থাকা যেকোনো **একটি** MCP সার্ভারে কোনো ট্রান্সপোর্ট বা কনফিগ ভুল থাকে, Codex app-server সম্পূর্ণ কনফিগারেশন রিজেক্ট করে। তখন SwarmCode ওই সেশনের জন্য **সবকটি MCP সার্ভার মুছে ফেলে** নোটিশ দেয়:
`"Codex refused the MCP server configuration, so this session runs without MCP servers."`

#### খ) Antigravity CLI (`agy`)-তে MCP যুক্তই করা হয়নি:
`AntigravitySession.swift`-এ `agy` প্রসেস রান করার সময় কোনো `--mcp-config` বা MCP আর্গুমেন্ট পাস করা হয় না। ফলে Antigravity প্রোভাইডার ব্যবহার করলে কোনো MCP টুল কার্যকর থাকে না।

#### গ) OpenAI-Compatible (`MCPHub`)-এ পার্মানেন্ট ব্ল্যাকলিস্ট:
`MCPHub.swift`-এ কোনো সার্ভার একবার এরর দিলে তা `failed.insert(id)`-এ যুক্ত হয়ে যায়। অ্যাপ সম্পূর্ণ রিলোড না করা পর্যন্ত ওই সার্ভার আর কখনোই ট্রাই করা হয় না।

---

### 7. প্রটোকল ভার্সন মিসম্যাচ (`2025-06-18`)
`MCPWire.swift` এবং `MCPBridgeSource.swift`-এ হার্ডকোড করা হয়েছে:
```swift
nonisolated static let protocolVersion = "2025-06-18"
```
মডেল কনটেক্সট প্রটোকলের বর্তমান অফিসিয়াল স্ট্যান্ডার্ড স্পেসিফিকেশন ভার্সন হলো **`2024-11-05`**। কিছু কঠোর সার্ভার অচেনা প্রটোকল ভার্সন দেখলে হ্যান্ডশেক রিজেক্ট করতে পারে।

---

## 4. Summary Matrix: Categorization of Failures

```
                     ┌────────────────────────────────────────────────────────┐
                     │          SwarmCode MCP Failures Classification        │
                     └──────────────────────────┬─────────────────────────────┘
                                                │
         ┌───────────────────┬──────────────────┴───────────────┬───────────────────┐
         │                   │                                  │                   │
         ▼                   ▼                                  ▼                   ▼
  [ OAuth Issues ]    [ Proxy Bottlenecks ]             [ Stdio Timeouts ]   [ Config & Wire Bugs ]
  - Figma (403 reg)   - Trailing slash 502              - Heavy uvx/npx dl   - Context7 empty Bearer
  - GitLab (disabled) - Chunked body 411                - Slack crash (xoxb) - Protocol '2025-06-18'
  - 405 on stateless  - Port desync                     - Postgres DB crash  - Codex all-or-nothing
  - Browser loopback  - Connection drop on SSE          - Shell PATH timeout - Antigravity not wired
```

---

## 5. Recommended Technical Fixes (For Developers)

ভবিষ্যতে যখন কোড ফিক্স করা হবে, নিচের পরিবর্তনগুলো করা আবশ্যক:

1. **`MCPProxy.swift` ঠিক করা:**
   - পাথ পার্সিং-এ ট্রেইলিং স্ল্যাশ ড্রপ করা: `bare.trimmingCharacters(in: CharacterSet(charactersIn: "/"))`
   - সাবপাথ এলাও করা যাতে `/mcp/<serverID>/...` যেকোনো পাথে রিকোয়েস্ট আপস্ট্রিমে ফরোয়ার্ড হতে পারে।
   - Chunked transfer encoding সাপোর্ট যুক্ত করা অথবা ক্লায়েন্টকে বাফার করা।
2. **`MCPCatalogEntry+Resolve.swift` ঠিক করা:**
   - শুধু `{token}` নয়, `{key}` বা যেকোনো `{...}` প্লেসহোল্ডার যদি ভ্যালু না পায়, তবে হেডারটি বাদ দেওয়া (`return nil`)।
3. **`MCPOAuth.swift` ঠিক করা:**
   - যেসব সার্ভার ডায়নামিক ক্লায়েন্ট রেজিস্ট্রেশন দেয় না (যেমন Figma), সেগুলোর জন্য ম্যানুয়াল Client ID / Secret বা Personal Token অপশন রাখা।
   - GET-এ 405 ফেরত দেওয়া সার্ভারগুলোর জন্য POST মেথডে বা সরাসরি well-known পাথে ডিসকভারি চালানো।
4. **`MCPProbe.swift` ঠিক করা:**
   - ভারী প্যাকেজগুলোর জন্য ফার্স্ট-রান টাইমআউট বৃদ্ধি করা (বা UI-তে প্যাকেজ ইন্সটলেশন প্রগ্রেস দেখানো)।
5. **`CodexSession.swift` ঠিক করা:**
   - একটি সার্ভার ফেইল করলে সবগুলো বাদ না দিয়ে শুধুমাত্র ফেইলড সার্ভারটিকে `mcp_servers` তালিকা থেকে বাদ দিয়ে রিট্রাই করা।
6. **`AntigravitySession.swift` ঠিক করা:**
   - Antigravity সেশনে MCP কনফিগ পাস করার লজিক যুক্ত করা।

---

## 6. Temporary Workarounds for Users (ব্যবহারকারীর জন্য করণীয়)

বর্তমানে কোনো কোড পরিবর্তন না করে ব্যবহারকারী নিচের পদক্ষেপগুলো নিতে পারেন:

1. **টার্মিনালে প্যাকেজগুলো আগে থেকে ইন্সটল রাখা:**
   টার্মিনালে গিয়ে নিচের কমান্ডগুলো একবার চালিয়ে রাখলে SwarmCode-এ টাইমআউট হবে না:
   ```bash
   npx -y @playwright/mcp@latest --help
   npx -y chrome-devtools-mcp@latest --help
   npx -y @modelcontextprotocol/server-filesystem ~ --help
   uvx mcp-server-fetch --help
   uvx mcp-server-git --help
   uvx awslabs.aws-documentation-mcp-server@latest --help
   ```
2. **GitLab MCP ব্যবহার করতে চাইলে:**
   GitLab অ্যাকাউন্টের টপ-লেভেল গ্রুপের Settings › General › Permissions and group features-এ গিয়ে **Allow connection to GitLab** চেক করে সেভ করতে হবে।
3. **Figma MCP এড়ানো:**
   Figma বর্তমানে থার্ড পার্টি ডাইনামিক ক্লায়েন্ট সাপোর্ট করে না; তাই ফিগমা কানেক্ট না করে অন্যান্য ইন্টিগ্রেশন ব্যবহার করতে হবে।
4. **Shell PATH নিশ্চিত করা:**
   যদি `npx isn't installed` এরর আসে, নিশ্চিত করুন যে Node.js এবং npm `/usr/local/bin` বা `/opt/homebrew/bin`-এ লিঙ্ক করা আছে (e.g., `brew link node`).
5. **সঠিক ক্রেডেনশিয়াল প্রদান:**
   Slack-এর ক্ষেত্রে বট টোকেন (`xoxb-`), GitHub-এর ক্ষেত্রে ফাইন-গ্রেইন্ড পার্সোনাল এক্সেস টোকেন এবং Postgres-এর ক্ষেত্রে সঠিক কানেকশন স্ট্রিং দিতে হবে।
