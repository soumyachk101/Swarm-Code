import Foundation
import LocalAuthentication
import Security

/// Manages GitHub authentication token resolution and secure Keychain storage.
public enum GitHubAuth {
    private static let service = "SwarmCode"
    private static let legacyService = "SwarmAI"
    private static let account = "GitHub Update Token"
    private static let fallbackKey = "github_token_custom"

    public static func customToken() -> String? {
        guard !CaptureRun.isEnabled else { return nil }
        if let keychain = readKeychain(), !keychain.isEmpty { return keychain }
        if let fallback = UserDefaults.standard.string(forKey: fallbackKey), !fallback.isEmpty { return fallback }
        return nil
    }

    @discardableResult
    public static func setCustomToken(_ token: String) -> Bool {
        let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            deleteKeychain()
            UserDefaults.standard.removeObject(forKey: fallbackKey)
            return true
        }
        let saved = APIKeychain.set(trimmed, account: account, service: service)
        if saved {
            UserDefaults.standard.removeObject(forKey: fallbackKey)
            return true
        } else {
            UserDefaults.standard.set(trimmed, forKey: fallbackKey)
            return false
        }
    }

    /// Resolves token: Custom token > Environment variables > gh CLI > git credential fill
    public static func resolveToken() -> String? {
        if let custom = customToken(), !custom.isEmpty {
            return custom
        }
        if let env = ProcessInfo.processInfo.environment["GITHUB_TOKEN"] ?? ProcessInfo.processInfo.environment["GH_TOKEN"], !env.isEmpty {
            return env
        }
        if let gh = resolveFromGHCLI(), !gh.isEmpty {
            return gh
        }
        if let git = resolveFromGitCredential(), !git.isEmpty {
            return git
        }
        return nil
    }

    /// Short label indicating where the active token came from (for Settings display).
    public static func tokenSourceDescription() -> String? {
        if let custom = customToken(), !custom.isEmpty {
            return "Custom token (Keychain)"
        }
        if let env = ProcessInfo.processInfo.environment["GITHUB_TOKEN"] ?? ProcessInfo.processInfo.environment["GH_TOKEN"], !env.isEmpty {
            return "Environment variable"
        }
        if let gh = resolveFromGHCLI(), !gh.isEmpty {
            return "GitHub CLI (gh)"
        }
        if let git = resolveFromGitCredential(), !git.isEmpty {
            return "Git credentials"
        }
        return nil
    }

    private static func resolveFromGHCLI() -> String? {
        let paths = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh", "/usr/bin/gh"]
        guard let exe = paths.first(where: { FileManager.default.fileExists(atPath: $0) }) else { return nil }
        let proc = Process()
        proc.executableURL = URL(filePath: exe)
        proc.arguments = ["auth", "token"]
        let pipe = Pipe()
        proc.standardOutput = pipe
        proc.standardError = Pipe()
        do {
            try proc.run()
            proc.waitUntilExit()
            if proc.terminationStatus == 0 {
                let data = pipe.fileHandleForReading.readDataToEndOfFile()
                if let str = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines), !str.isEmpty {
                    return str
                }
            }
        } catch {}
        return nil
    }

    private static func resolveFromGitCredential() -> String? {
        let proc = Process()
        proc.executableURL = URL(filePath: "/usr/bin/git")
        proc.arguments = ["credential", "fill"]
        let inPipe = Pipe()
        let outPipe = Pipe()
        proc.standardInput = inPipe
        proc.standardOutput = outPipe
        proc.standardError = Pipe()
        guard let inData = "protocol=https\nhost=github.com\n\n".data(using: .utf8) else { return nil }
        do {
            try proc.run()
            try inPipe.fileHandleForWriting.write(contentsOf: inData)
            try inPipe.fileHandleForWriting.close()
            proc.waitUntilExit()
            if proc.terminationStatus == 0 {
                let outData = outPipe.fileHandleForReading.readDataToEndOfFile()
                if let output = String(data: outData, encoding: .utf8) {
                    for line in output.components(separatedBy: "\n") {
                        if line.hasPrefix("password=") {
                            let pass = String(line.dropFirst("password=".count)).trimmingCharacters(in: .whitespacesAndNewlines)
                            if !pass.isEmpty { return pass }
                        }
                    }
                }
            }
        } catch {}
        return nil
    }

    private static func readKeychain() -> String? {
        if let key = APIKeychain.read(account, service: service), !key.isEmpty {
            return key
        }
        if let legacyKey = APIKeychain.read(account, service: legacyService), !legacyKey.isEmpty {
            return legacyKey
        }
        return nil
    }

    private static func deleteKeychain() {
        APIKeychain.delete(account, service: service)
        APIKeychain.delete(account, service: legacyService)
    }
}
