import Foundation

/// Safe-area insets expressed in CSS px (UIKit points) to mirror iOS status bar,
/// Dynamic Island / notch, and home-indicator margins into the web HUD.
public struct SafeAreaInsets: Equatable {
    public let top: Double
    public let bottom: Double
    public let left: Double
    public let right: Double

    public static let zero = SafeAreaInsets(top: 0, bottom: 0, left: 0, right: 0)

    public init(top: Double, bottom: Double, left: Double, right: Double) {
        self.top = top
        self.bottom = bottom
        self.left = left
        self.right = right
    }

    public static func clamped(top: Double, bottom: Double, left: Double, right: Double) -> SafeAreaInsets {
        SafeAreaInsets(
            top: max(0, top.isFinite ? top : 0),
            bottom: max(0, bottom.isFinite ? bottom : 0),
            left: max(0, left.isFinite ? left : 0),
            right: max(0, right.isFinite ? right : 0)
        )
    }

    public func toCssInjectionScript() -> String {
        let topStr = Self.formatPx(top)
        let bottomStr = Self.formatPx(bottom)
        let leftStr = Self.formatPx(left)
        let rightStr = Self.formatPx(right)
        return "(function(){var s=document.documentElement&&document.documentElement.style;" +
            "if(!s)return;" +
            "s.setProperty('--safe-top','\(topStr)px');" +
            "s.setProperty('--safe-bottom','\(bottomStr)px');" +
            "s.setProperty('--safe-left','\(leftStr)px');" +
            "s.setProperty('--safe-right','\(rightStr)px');" +
            "})();"
    }

    private static func formatPx(_ value: Double) -> String {
        let clamped = max(0, value.isFinite ? value : 0)
        return String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), clamped)
    }
}

public enum HapticStyle: Equatable {
    case tap
    case select
    case combat
    case capture
    case victory

    public static func fromWireValue(_ raw: String?) -> HapticStyle {
        switch raw?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "select":
            return .select
        case "combat":
            return .combat
        case "capture":
            return .capture
        case "victory":
            return .victory
        default:
            return .tap
        }
    }
}

public enum WebOriginPolicy {
    public static let appScheme = "eldermere"
    public static let appHost = "app"
    public static let entryURLString = "eldermere://app/index.html"

    private static let fontHosts: Set<String> = [
        "fonts.googleapis.com",
        "fonts.gstatic.com",
    ]

    public static func isAppAssetURL(_ url: URL?) -> Bool {
        guard let url,
              let scheme = url.scheme?.lowercased(),
              let host = url.host?.lowercased() else {
            return false
        }
        return scheme == appScheme && host == appHost
    }

    public static func isAllowedSubresourceURL(_ url: URL?) -> Bool {
        if isAppAssetURL(url) {
            return true
        }
        guard let url,
              let scheme = url.scheme?.lowercased(),
              let host = url.host?.lowercased() else {
            return false
        }
        return scheme == "https" && fontHosts.contains(host)
    }
}

public enum ExternalURLPolicy {
    public static let supportFallbackURLString = "https://www.taylorlehman.com/chronicles/support/"

    public static func isAllowedExternalURL(_ url: URL?) -> Bool {
        guard let url, !WebOriginPolicy.isAppAssetURL(url),
              let scheme = url.scheme?.lowercased() else {
            return false
        }
        switch scheme {
        case "https":
            guard let host = url.host, !host.isEmpty else {
                return false
            }
            return true
        case "mailto":
            let absolute = url.absoluteString
            guard let colonIndex = absolute.firstIndex(of: ":") else {
                return false
            }
            let afterScheme = String(absolute[absolute.index(after: colonIndex)...])
            let recipient = afterScheme.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
                .first?
                .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return recipient.count > 2 && recipient.contains("@")
        default:
            return false
        }
    }

    public static func parseExternalURL(from raw: String?) -> URL? {
        guard let trimmed = raw?.trimmingCharacters(in: .whitespacesAndNewlines),
              !trimmed.isEmpty,
              let url = URL(string: trimmed),
              isAllowedExternalURL(url) else {
            return nil
        }
        return url
    }

    public static func fallbackURL(for failedURL: URL) -> URL? {
        guard failedURL.scheme?.lowercased() == "mailto" else {
            return nil
        }
        return URL(string: supportFallbackURLString)
    }
}

public enum SplashDismissPolicy {
    public static let minSplashDisplayMs: Int64 = 1500
    public static let maxSplashTimeoutMs: Int64 = 6000
    public static let fadeOutDurationSec: TimeInterval = 0.45

    public static func remainingDelayMs(launchElapsedMs: Int64, nowElapsedMs: Int64) -> Int64 {
        let elapsed = max(0, nowElapsedMs - launchElapsedMs)
        return max(0, minSplashDisplayMs - elapsed)
    }
}

public struct WebViewActivityInput: Equatable {
    public let isAppActive: Bool
    public let isPageLoaded: Bool
    public let hasReceivedGameReady: Bool
    public let isOverlayDismissed: Bool
    public let isSizzleOverlayActive: Bool

    public init(
        isAppActive: Bool,
        isPageLoaded: Bool,
        hasReceivedGameReady: Bool,
        isOverlayDismissed: Bool,
        isSizzleOverlayActive: Bool
    ) {
        self.isAppActive = isAppActive
        self.isPageLoaded = isPageLoaded
        self.hasReceivedGameReady = hasReceivedGameReady
        self.isOverlayDismissed = isOverlayDismissed
        self.isSizzleOverlayActive = isSizzleOverlayActive
    }
}

public enum WebViewActivityPolicy {
    /// Determines whether the WebView render loop and CSS animations should be active.
    /// Keeps initial boot alive until `onGameReady()` fires (while the app is active), then
    /// suspends WebGL whenever the app is inactive or fully obscured by native Loading/Sizzle overlays.
    public static func shouldWebViewBeActive(_ input: WebViewActivityInput) -> Bool {
        guard input.isPageLoaded, input.isAppActive else {
            return false
        }
        if input.isSizzleOverlayActive {
            return false
        }
        if input.hasReceivedGameReady && !input.isOverlayDismissed {
            return false
        }
        return true
    }

    /// Avoids a redundant pause->resume toggle when `onGameReady` arrives after the minimum
    /// splash window has already elapsed and no sizzle video will play.
    public static func shouldPauseDuringRemainingSplash(
        remainingDelayMs: Int64,
        shouldPrepareSizzle: Bool,
        isSizzleOverlayActive: Bool
    ) -> Bool {
        remainingDelayMs > 0 || shouldPrepareSizzle || isSizzleOverlayActive
    }
}

public enum EldermereBridgeScript {
    public static let messageHandlerName = "eldermere"

    public static let sizzleFinishedScript =
        "if(typeof window.__eldermereOnSizzleFinished==='function'){window.__eldermereOnSizzleFinished();}"

    public static func makeAppActiveScript(isActive: Bool) -> String {
        let activeLiteral = isActive ? "true" : "false"
        let pausedLiteral = isActive ? "false" : "true"
        return "(function(){" +
            "if(typeof window.__eldermereSetAppActive==='function'){" +
            "window.__eldermereSetAppActive(\(activeLiteral));" +
            "}else if(typeof window.__eldermereSetPaused==='function'){" +
            "window.__eldermereSetPaused(\(pausedLiteral));" +
            "}" +
            "})();"
    }

    public static func makeUserScriptSource(isFirstRun: Bool) -> String {
        let autoStartLiteral = isFirstRun ? "true" : "false"
        return """
        (function() {
          if (document && document.documentElement) {
            document.documentElement.classList.add('ios-webview');
          }
          function postToNative(payload) {
            try {
              var handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.\(messageHandlerName);
              if (handler && typeof handler.postMessage === 'function') {
                handler.postMessage(payload);
              }
            } catch (_) {}
          }
          window.EldermereIOS = {
            onGameReady: function() {
              postToNative({ type: 'onGameReady' });
            },
            haptic: function(style) {
              postToNative({
                type: 'haptic',
                style: style == null ? 'tap' : String(style)
              });
            },
            resetAppStateAndExit: function() {
              postToNative({ type: 'resetAppStateAndExit' });
            },
            shouldAutoStartTutorial: function() {
              return \(autoStartLiteral);
            },
            openExternalUrl: function(url) {
              postToNative({
                type: 'openExternalUrl',
                url: url == null ? '' : String(url)
              });
            },
            playMusic: function(track, loop) {
              postToNative({
                type: 'audioPlayMusic',
                track: track == null ? '' : String(track),
                loop: loop === undefined ? true : Boolean(loop)
              });
            },
            stopMusic: function() {
              postToNative({ type: 'audioStopMusic' });
            },
            playVoice: function(lineId) {
              postToNative({
                type: 'audioPlayVoice',
                lineId: lineId == null ? '' : String(lineId)
              });
            },
            stopVoice: function() {
              postToNative({ type: 'audioStopVoice' });
            },
            setAudioMuted: function(muted) {
              postToNative({
                type: 'audioSetMuted',
                muted: Boolean(muted)
              });
            },
            preloadMusic: function(track) {
              postToNative({
                type: 'audioPreloadMusic',
                track: track == null ? '' : String(track)
              });
            },
            preloadVoice: function(lineId) {
              postToNative({
                type: 'audioPreloadVoice',
                lineId: lineId == null ? '' : String(lineId)
              });
            },
            playSfx: function(ops) {
              postToNative({
                type: 'audioPlaySfx',
                ops: Array.isArray(ops) ? ops : []
              });
            }
          };
        })();
        """
    }
}
