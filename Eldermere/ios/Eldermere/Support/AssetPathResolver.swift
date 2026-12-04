import Foundation

public struct ResolvedAsset: Equatable {
    public let fileURL: URL
    public let mimeType: String

    public init(fileURL: URL, mimeType: String) {
        self.fileURL = fileURL
        self.mimeType = mimeType
    }
}

public enum AssetPathResolver {
    public static func resolve(requestURL: URL, wwwRootURL: URL) -> ResolvedAsset? {
        guard WebOriginPolicy.isAppAssetURL(requestURL) else {
            return nil
        }

        // URLComponents.percentEncodedPath avoids premature normalization, while .path decodes escapes.
        let rawPath = URLComponents(url: requestURL, resolvingAgainstBaseURL: false)?.path ?? requestURL.path
        if rawPath.contains("\0") {
            return nil
        }

        let trimmed = rawPath.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        let relativePath = trimmed.isEmpty ? "index.html" : trimmed

        let segments = relativePath.split(separator: "/", omittingEmptySubsequences: false)
        for segment in segments {
            if segment.isEmpty || segment == "." || segment == ".." {
                return nil
            }
        }

        let standardizedRoot = wwwRootURL.standardizedFileURL
        var candidate = standardizedRoot
        for segment in segments {
            candidate.appendPathComponent(String(segment))
        }
        let standardizedCandidate = candidate.standardizedFileURL

        let rootPrefix = standardizedRoot.path.hasSuffix("/")
            ? standardizedRoot.path
            : standardizedRoot.path + "/"
        guard standardizedCandidate.path.hasPrefix(rootPrefix) else {
            return nil
        }

        return ResolvedAsset(
            fileURL: standardizedCandidate,
            mimeType: mimeType(forPathExtension: standardizedCandidate.pathExtension)
        )
    }

    public static func mimeType(forPathExtension ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm":
            return "text/html; charset=utf-8"
        case "js", "mjs":
            return "application/javascript; charset=utf-8"
        case "css":
            return "text/css; charset=utf-8"
        case "webp":
            return "image/webp"
        case "svg":
            return "image/svg+xml"
        case "png":
            return "image/png"
        case "jpg", "jpeg":
            return "image/jpeg"
        case "woff2":
            return "font/woff2"
        case "woff":
            return "font/woff"
        case "json":
            return "application/json; charset=utf-8"
        case "ico":
            return "image/x-icon"
        case "mp4":
            return "video/mp4"
        case "m4a":
            return "audio/mp4"
        case "mp3":
            return "audio/mpeg"
        case "wav":
            return "audio/wav"
        case "aac":
            return "audio/aac"
        case "ogg":
            return "audio/ogg"
        default:
            return "application/octet-stream"
        }
    }
}

public enum ByteRangeParseResult: Equatable {
    case none
    case range(ClosedRange<Int>)
    case unsatisfiable
}

public enum HttpByteRange {
    /// Parses a single RFC 7233 `Range: bytes=...` header (`start-end`, `start-`, `-suffix`).
    public static func parse(_ header: String?, totalLength: Int) -> ByteRangeParseResult {
        guard let rawHeader = header?.trimmingCharacters(in: .whitespacesAndNewlines),
              !rawHeader.isEmpty else {
            return .none
        }
        guard totalLength > 0 else {
            return .unsatisfiable
        }

        let lower = rawHeader.lowercased()
        guard lower.hasPrefix("bytes=") else {
            return .unsatisfiable
        }

        let spec = String(lower.dropFirst("bytes=".count))
            .split(separator: ",", maxSplits: 1, omittingEmptySubsequences: false)
            .first?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

        let parts = spec.split(separator: "-", maxSplits: 1, omittingEmptySubsequences: false)
        guard parts.count == 2 else {
            return .unsatisfiable
        }

        let startPart = parts[0].trimmingCharacters(in: .whitespaces)
        let endPart = parts[1].trimmingCharacters(in: .whitespaces)

        if startPart.isEmpty {
            // Suffix range: bytes=-<suffixLength>
            guard let suffixLength = Int(endPart), suffixLength > 0 else {
                return .unsatisfiable
            }
            let lowerBound = max(0, totalLength - suffixLength)
            return .range(lowerBound...(totalLength - 1))
        }

        guard let start = Int(startPart), start >= 0, start < totalLength else {
            return .unsatisfiable
        }

        if endPart.isEmpty {
            return .range(start...(totalLength - 1))
        }

        guard let requestedEnd = Int(endPart), requestedEnd >= start else {
            return .unsatisfiable
        }

        return .range(start...min(requestedEnd, totalLength - 1))
    }
}
