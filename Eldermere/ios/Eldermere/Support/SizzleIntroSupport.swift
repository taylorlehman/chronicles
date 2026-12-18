import Foundation

/// Persistence abstraction for first-run sizzle video state so the state machine
/// remains pure Swift and fully unit-testable without touching global UserDefaults.
public protocol SizzleIntroStore {
    func hasSeenSizzleVideo() -> Bool
    func markSizzleVideoSeen()
    func clearAll()
}

public final class UserDefaultsSizzleStore: SizzleIntroStore {
    public static let keyHasSeenSizzleVideo = "has_seen_sizzle_video"

    private let defaults: UserDefaults

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    public func hasSeenSizzleVideo() -> Bool {
        defaults.bool(forKey: Self.keyHasSeenSizzleVideo)
    }

    public func markSizzleVideoSeen() {
        defaults.set(true, forKey: Self.keyHasSeenSizzleVideo)
    }

    public func clearAll() {
        defaults.removeObject(forKey: Self.keyHasSeenSizzleVideo)
        defaults.synchronize()
    }
}

public enum SizzlePlaybackPhase: Equatable {
    case notNeeded
    case waitingForLoading
    case waitingForPrepare
    case playing
    case paused
    case finished
}

public enum SizzleAction: Equatable {
    case none
    case startPlayback
    case waitForPrepare
    case pausePlayback
    case resumePlayback
    case finishAndRevealGame
}

/// Coordinates the lifecycle of the first-run sizzle intro video between
/// the native Launch Loading Screen and the WKWebView Start Game menu.
public final class SizzleIntroStateMachine {
    public static let prepareTimeoutSec: TimeInterval = 4.0
    public static let fadeOutDurationSec: TimeInterval = 0.34

    /// True when this launch began as a first-run session (sizzle had not been seen yet at init).
    /// Remains true for the full launch session even after playback marks sizzle seen in
    /// persistent storage so the WKWebView can auto-start directly into the tutorial.
    public let isFirstRunSession: Bool

    public private(set) var phase: SizzlePlaybackPhase
    public private(set) var isMediaPrepared: Bool = false
    public private(set) var isMuted: Bool = false

    private let store: SizzleIntroStore

    public init(store: SizzleIntroStore) {
        self.store = store
        self.isFirstRunSession = !store.hasSeenSizzleVideo()
        self.phase = isFirstRunSession ? .waitingForLoading : .notNeeded
    }

    public var shouldPrepareSizzle: Bool {
        phase == .waitingForLoading
    }

    public var isSizzleOverlayActive: Bool {
        phase == .waitingForPrepare || phase == .playing || phase == .paused
    }

    /// True from initial first-run boot (`.waitingForLoading`) all the way until sizzle finishes
    /// (`.finished`) or is not needed (`.notNeeded`), ensuring game music/voice never bleed during
    /// the loading-to-sizzle handoff.
    public var shouldSuppressGameAudio: Bool {
        shouldPrepareSizzle || isSizzleOverlayActive
    }

    /// True when a WKWebView WebContent reload should still inject `shouldAutoStartTutorial() == true`.
    /// Once sizzle has already finished and notified the WebView, reloads must return `false` so
    /// the tutorial never re-launches and game audio is never permanently blocked behind a finished sizzle.
    public func shouldAutoStartTutorialOnReload(hasNotifiedSizzleFinished: Bool) -> Bool {
        isFirstRunSession && !hasNotifiedSizzleFinished
    }

    public func onMediaPrepared(isAppActive: Bool) -> SizzleAction {
        if phase == .notNeeded || phase == .finished {
            return .none
        }
        isMediaPrepared = true
        switch phase {
        case .waitingForPrepare:
            if isAppActive {
                phase = .playing
                store.markSizzleVideoSeen()
                return .startPlayback
            } else {
                phase = .paused
                return .none
            }
        case .playing:
            return .startPlayback
        default:
            return .none
        }
    }

    public func onLoadingOverlayDismissed(isAppActive: Bool) -> SizzleAction {
        guard phase == .waitingForLoading else {
            return .none
        }
        if !isMediaPrepared {
            if isAppActive {
                phase = .waitingForPrepare
                return .waitForPrepare
            } else {
                phase = .paused
                return .none
            }
        }
        if isAppActive {
            phase = .playing
            store.markSizzleVideoSeen()
            return .startPlayback
        } else {
            phase = .paused
            return .none
        }
    }

    public func onAppPaused() -> SizzleAction {
        switch phase {
        case .playing:
            phase = .paused
            return .pausePlayback
        case .waitingForPrepare:
            phase = .paused
            return .none
        default:
            return .none
        }
    }

    public func onAppResumed() -> SizzleAction {
        guard phase == .paused else {
            return .none
        }
        if isMediaPrepared {
            phase = .playing
            store.markSizzleVideoSeen()
            return .resumePlayback
        } else {
            phase = .waitingForPrepare
            return .waitForPrepare
        }
    }

    public func onSkipRequested() -> SizzleAction {
        finishActiveSizzle()
    }

    public func onPlaybackCompleted() -> SizzleAction {
        finishActiveSizzle()
    }

    public func onPlaybackErrorOrTimeout() -> SizzleAction {
        if phase == .notNeeded || phase == .finished {
            return .none
        }
        phase = .finished
        store.markSizzleVideoSeen()
        return .finishAndRevealGame
    }

    @discardableResult
    public func toggleMute() -> Bool {
        isMuted.toggle()
        return isMuted
    }

    private func finishActiveSizzle() -> SizzleAction {
        guard isSizzleOverlayActive else {
            return .none
        }
        phase = .finished
        store.markSizzleVideoSeen()
        return .finishAndRevealGame
    }
}

public enum SizzleVideoVariant: Equatable {
    case portrait
    case landscape
}

public enum SizzleMediaSelector {
    public static func selectVariant(isLandscape: Bool) -> SizzleVideoVariant {
        isLandscape ? .landscape : .portrait
    }

    public static func selectResourceName(isLandscape: Bool) -> String {
        isLandscape ? "eldermere_sizzle_land" : "eldermere_sizzle"
    }
}

public enum VideoScalingMode: Equatable {
    case aspectFill
    case aspectFit
}

/// Chooses full-bleed center-crop (.aspectFill) when viewport and video orientations match
/// (or on square split-screen viewports), and letterboxed .aspectFit when orientations mismatch
/// (e.g. rotated mid-playback) so captions are never clipped.
public enum SizzleVideoGravityPolicy {
    public static func selectScalingMode(
        viewWidth: Double,
        viewHeight: Double,
        videoWidth: Double,
        videoHeight: Double
    ) -> VideoScalingMode {
        guard viewWidth > 0, viewHeight > 0, videoWidth > 0, videoHeight > 0 else {
            return .aspectFill
        }
        let isSquareViewport = abs(viewWidth - viewHeight) < 0.5
        if isSquareViewport {
            return .aspectFill
        }
        let isLandscapeViewport = viewWidth > viewHeight
        let isLandscapeVideo = videoWidth > videoHeight
        return isLandscapeViewport == isLandscapeVideo ? .aspectFill : .aspectFit
    }
}
