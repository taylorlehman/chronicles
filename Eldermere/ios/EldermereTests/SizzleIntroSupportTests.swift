@testable import Eldermere
import XCTest

final class SizzleIntroSupportTests: XCTestCase {
    private final class InMemorySizzleStore: SizzleIntroStore {
        private(set) var seen: Bool
        private(set) var markSeenCalls = 0

        init(initialSeen: Bool = false) {
            self.seen = initialSeen
        }

        func hasSeenSizzleVideo() -> Bool {
            seen
        }

        func markSizzleVideoSeen() {
            seen = true
            markSeenCalls += 1
        }

        func clearAll() {
            seen = false
        }
    }

    func testClearAllResetsSeenFlagSoNextLaunchPlaysSizzleAgain() {
        let store = InMemorySizzleStore(initialSeen: true)
        XCTAssertEqual(SizzleIntroStateMachine(store: store).phase, .notNeeded)

        store.clearAll()

        let nextLaunch = SizzleIntroStateMachine(store: store)
        XCTAssertFalse(store.hasSeenSizzleVideo())
        XCTAssertEqual(nextLaunch.phase, .waitingForLoading)
        XCTAssertTrue(nextLaunch.shouldPrepareSizzle)
    }

    func testFirstRunPrePreparedDuringLoadingPlaysAfterLoadingAndMarksSeen() {
        let store = InMemorySizzleStore(initialSeen: false)
        let machine = SizzleIntroStateMachine(store: store)

        XCTAssertEqual(machine.phase, .waitingForLoading)
        XCTAssertTrue(machine.shouldPrepareSizzle)
        XCTAssertFalse(machine.isSizzleOverlayActive)
        XCTAssertFalse(machine.isMuted)

        // Player prepares while loading screen is still showing
        XCTAssertEqual(machine.onMediaPrepared(isAppActive: true), .none)
        XCTAssertTrue(machine.isMediaPrepared)
        XCTAssertFalse(store.seen)

        // Loading dismisses -> starts playback immediately & marks seen
        XCTAssertEqual(machine.onLoadingOverlayDismissed(isAppActive: true), .startPlayback)
        XCTAssertEqual(machine.phase, .playing)
        XCTAssertTrue(machine.isSizzleOverlayActive)
        XCTAssertTrue(store.seen)

        // Natural completion -> reveals game
        XCTAssertEqual(machine.onPlaybackCompleted(), .finishAndRevealGame)
        XCTAssertEqual(machine.phase, .finished)
        XCTAssertFalse(machine.isSizzleOverlayActive)

        // Subsequent completion or skip calls are no-ops
        XCTAssertEqual(machine.onPlaybackCompleted(), .none)
        XCTAssertEqual(machine.onSkipRequested(), .none)
    }

    func testShouldSuppressGameAudioCoversWaitingForLoadingThroughSizzleFinish() {
        let seenStore = InMemorySizzleStore(initialSeen: true)
        let subsequent = SizzleIntroStateMachine(store: seenStore)
        XCTAssertEqual(subsequent.phase, .notNeeded)
        XCTAssertFalse(subsequent.shouldSuppressGameAudio)

        let firstRunStore = InMemorySizzleStore(initialSeen: false)
        let firstRun = SizzleIntroStateMachine(store: firstRunStore)
        XCTAssertEqual(firstRun.phase, .waitingForLoading)
        XCTAssertTrue(firstRun.shouldSuppressGameAudio)

        _ = firstRun.onLoadingOverlayDismissed(isAppActive: true)
        XCTAssertEqual(firstRun.phase, .waitingForPrepare)
        XCTAssertTrue(firstRun.shouldSuppressGameAudio)

        _ = firstRun.onMediaPrepared(isAppActive: true)
        XCTAssertEqual(firstRun.phase, .playing)
        XCTAssertTrue(firstRun.shouldSuppressGameAudio)

        _ = firstRun.onAppPaused()
        XCTAssertEqual(firstRun.phase, .paused)
        XCTAssertTrue(firstRun.shouldSuppressGameAudio)

        _ = firstRun.onPlaybackCompleted()
        XCTAssertEqual(firstRun.phase, .finished)
        XCTAssertFalse(firstRun.shouldSuppressGameAudio)
    }

    func testFirstRunLoadingDismissesBeforePreparedWaitsThenStarts() {
        let store = InMemorySizzleStore(initialSeen: false)
        let machine = SizzleIntroStateMachine(store: store)

        XCTAssertEqual(machine.onLoadingOverlayDismissed(isAppActive: true), .waitForPrepare)
        XCTAssertEqual(machine.phase, .waitingForPrepare)
        XCTAssertTrue(machine.isSizzleOverlayActive)

        XCTAssertEqual(machine.onMediaPrepared(isAppActive: true), .startPlayback)
        XCTAssertEqual(machine.phase, .playing)
        XCTAssertTrue(store.seen)
    }

    func testSubsequentLaunchSkipsSizzleCompletely() {
        let store = InMemorySizzleStore(initialSeen: true)
        let machine = SizzleIntroStateMachine(store: store)

        XCTAssertEqual(machine.phase, .notNeeded)
        XCTAssertFalse(machine.shouldPrepareSizzle)
        XCTAssertFalse(machine.isSizzleOverlayActive)

        XCTAssertEqual(machine.onLoadingOverlayDismissed(isAppActive: true), .none)
        XCTAssertEqual(machine.phase, .notNeeded)
        XCTAssertEqual(store.markSeenCalls, 0)
    }

    func testSkipDuringPlaybackMarksSeenAndRevealsGame() {
        let store = InMemorySizzleStore(initialSeen: false)
        let machine = SizzleIntroStateMachine(store: store)

        _ = machine.onMediaPrepared(isAppActive: true)
        _ = machine.onLoadingOverlayDismissed(isAppActive: true)
        XCTAssertEqual(machine.phase, .playing)

        XCTAssertEqual(machine.onSkipRequested(), .finishAndRevealGame)
        XCTAssertEqual(machine.phase, .finished)
        XCTAssertTrue(store.seen)
        XCTAssertFalse(machine.isSizzleOverlayActive)
    }

    func testPauseAndResumePreservesActiveSizzle() {
        let store = InMemorySizzleStore(initialSeen: false)
        let machine = SizzleIntroStateMachine(store: store)

        _ = machine.onMediaPrepared(isAppActive: true)
        _ = machine.onLoadingOverlayDismissed(isAppActive: true)
        XCTAssertEqual(machine.phase, .playing)

        XCTAssertEqual(machine.onAppPaused(), .pausePlayback)
        XCTAssertEqual(machine.phase, .paused)
        XCTAssertTrue(machine.isSizzleOverlayActive)

        XCTAssertEqual(machine.onAppResumed(), .resumePlayback)
        XCTAssertEqual(machine.phase, .playing)
    }

    func testLoadingDismissedWhileBackgroundedDefersStartUntilActive() {
        let store = InMemorySizzleStore(initialSeen: false)
        let machine = SizzleIntroStateMachine(store: store)

        _ = machine.onMediaPrepared(isAppActive: false)
        XCTAssertEqual(machine.onLoadingOverlayDismissed(isAppActive: false), .none)
        XCTAssertEqual(machine.phase, .paused)
        XCTAssertFalse(store.seen)

        XCTAssertEqual(machine.onAppResumed(), .resumePlayback)
        XCTAssertEqual(machine.phase, .playing)
        XCTAssertTrue(store.seen)
    }

    func testPlaybackErrorOrTimeoutFallsBackAndMarksSeen() {
        let store = InMemorySizzleStore(initialSeen: false)
        let machine = SizzleIntroStateMachine(store: store)

        XCTAssertEqual(machine.onPlaybackErrorOrTimeout(), .finishAndRevealGame)
        XCTAssertEqual(machine.phase, .finished)
        XCTAssertTrue(store.seen)
        XCTAssertEqual(machine.onLoadingOverlayDismissed(isAppActive: true), .none)
    }

    func testMuteToggleDefaultsUnmutedAndToggles() {
        let machine = SizzleIntroStateMachine(store: InMemorySizzleStore())
        XCTAssertFalse(machine.isMuted)
        XCTAssertTrue(machine.toggleMute())
        XCTAssertTrue(machine.isMuted)
        XCTAssertFalse(machine.toggleMute())
        XCTAssertFalse(machine.isMuted)
    }

    func testIsFirstRunSessionStaysTrueForEntireFirstLaunchOnly() {
        let store = InMemorySizzleStore(initialSeen: false)
        let firstRun = SizzleIntroStateMachine(store: store)
        XCTAssertTrue(firstRun.isFirstRunSession)

        _ = firstRun.onMediaPrepared(isAppActive: true)
        _ = firstRun.onLoadingOverlayDismissed(isAppActive: true)
        XCTAssertTrue(store.seen)
        XCTAssertTrue(firstRun.isFirstRunSession)

        _ = firstRun.onPlaybackCompleted()
        XCTAssertEqual(firstRun.phase, .finished)
        XCTAssertTrue(firstRun.isFirstRunSession)

        let secondLaunch = SizzleIntroStateMachine(store: store)
        XCTAssertFalse(secondLaunch.isFirstRunSession)
    }

    func testShouldAutoStartTutorialOnReloadStopsAfterSizzleNotification() {
        let firstRunStore = InMemorySizzleStore(initialSeen: false)
        let firstRun = SizzleIntroStateMachine(store: firstRunStore)

        // While sizzle has not yet finished & notified the WebView, reloads still auto-start the tutorial
        XCTAssertTrue(firstRun.shouldAutoStartTutorialOnReload(hasNotifiedSizzleFinished: false))

        _ = firstRun.onMediaPrepared(isAppActive: true)
        _ = firstRun.onLoadingOverlayDismissed(isAppActive: true)
        XCTAssertTrue(firstRun.shouldAutoStartTutorialOnReload(hasNotifiedSizzleFinished: false))

        _ = firstRun.onPlaybackCompleted()
        // Before WebView receives sizzle-finished notification (e.g. pending on didFinish)
        XCTAssertTrue(firstRun.shouldAutoStartTutorialOnReload(hasNotifiedSizzleFinished: false))
        // Once WebView has been notified, a later WebContent reload MUST NOT re-launch tutorial or block audio
        XCTAssertFalse(firstRun.shouldAutoStartTutorialOnReload(hasNotifiedSizzleFinished: true))

        // On any subsequent app launch, reloads never auto-start tutorial
        let subsequent = SizzleIntroStateMachine(store: firstRunStore)
        XCTAssertFalse(subsequent.shouldAutoStartTutorialOnReload(hasNotifiedSizzleFinished: false))
        XCTAssertFalse(subsequent.shouldAutoStartTutorialOnReload(hasNotifiedSizzleFinished: true))
    }

    func testFirstRunPlaysSizzleOnceAndAllSubsequentLaunchesSkipSizzleAndAutoTutorial() {
        let store = InMemorySizzleStore(initialSeen: false)

        // Launch 1: plays sizzle and auto-starts first-run tutorial
        let launch1 = SizzleIntroStateMachine(store: store)
        XCTAssertTrue(launch1.isFirstRunSession)
        XCTAssertTrue(launch1.shouldPrepareSizzle)
        XCTAssertTrue(launch1.shouldSuppressGameAudio)
        XCTAssertTrue(EldermereBridgeScript.makeUserScriptSource(isFirstRun: launch1.isFirstRunSession).contains("return true;"))

        _ = launch1.onMediaPrepared(isAppActive: true)
        XCTAssertEqual(launch1.onLoadingOverlayDismissed(isAppActive: true), .startPlayback)
        XCTAssertTrue(store.hasSeenSizzleVideo())
        XCTAssertEqual(launch1.onSkipRequested(), .finishAndRevealGame)
        XCTAssertEqual(launch1.phase, .finished)
        XCTAssertFalse(launch1.shouldSuppressGameAudio)

        // Launch 2 & Launch 3: sizzle NEVER plays and shouldAutoStartTutorial() is ALWAYS false
        for _ in 0..<2 {
            let repeatLaunch = SizzleIntroStateMachine(store: store)
            XCTAssertFalse(repeatLaunch.isFirstRunSession)
            XCTAssertEqual(repeatLaunch.phase, .notNeeded)
            XCTAssertFalse(repeatLaunch.shouldPrepareSizzle)
            XCTAssertFalse(repeatLaunch.isSizzleOverlayActive)
            XCTAssertFalse(repeatLaunch.shouldSuppressGameAudio)
            XCTAssertEqual(repeatLaunch.onLoadingOverlayDismissed(isAppActive: true), .none)
            let script = EldermereBridgeScript.makeUserScriptSource(isFirstRun: repeatLaunch.isFirstRunSession)
            XCTAssertTrue(script.contains("return false;"))
            XCTAssertFalse(script.contains("return true;"))
        }
    }

    func testSizzleMediaSelectorChoosesVariantAndResourceName() {
        XCTAssertEqual(SizzleMediaSelector.selectVariant(isLandscape: false), .portrait)
        XCTAssertEqual(SizzleMediaSelector.selectVariant(isLandscape: true), .landscape)
        XCTAssertEqual(SizzleMediaSelector.selectResourceName(isLandscape: false), "eldermere_sizzle")
        XCTAssertEqual(SizzleMediaSelector.selectResourceName(isLandscape: true), "eldermere_sizzle_land")
    }

    func testVideoGravityPolicyMatchesOrLetterboxesOrientations() {
        // Matching orientations -> full-bleed aspectFill
        XCTAssertEqual(
            SizzleVideoGravityPolicy.selectScalingMode(viewWidth: 393, viewHeight: 852, videoWidth: 1080, videoHeight: 1920),
            .aspectFill
        )
        XCTAssertEqual(
            SizzleVideoGravityPolicy.selectScalingMode(viewWidth: 1024, viewHeight: 768, videoWidth: 1280, videoHeight: 720),
            .aspectFill
        )
        // Square split-screen viewport -> aspectFill
        XCTAssertEqual(
            SizzleVideoGravityPolicy.selectScalingMode(viewWidth: 500, viewHeight: 500, videoWidth: 1080, videoHeight: 1920),
            .aspectFill
        )
        // Mismatched orientations -> aspectFit so captions are never clipped
        XCTAssertEqual(
            SizzleVideoGravityPolicy.selectScalingMode(viewWidth: 852, viewHeight: 393, videoWidth: 1080, videoHeight: 1920),
            .aspectFit
        )
        XCTAssertEqual(
            SizzleVideoGravityPolicy.selectScalingMode(viewWidth: 393, viewHeight: 852, videoWidth: 1280, videoHeight: 720),
            .aspectFit
        )
        // Zero dimensions fall back safely
        XCTAssertEqual(
            SizzleVideoGravityPolicy.selectScalingMode(viewWidth: 0, viewHeight: 852, videoWidth: 1080, videoHeight: 1920),
            .aspectFill
        )
    }
}
