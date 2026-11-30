import AVFoundation
@testable import Eldermere
import UIKit
import XCTest

@MainActor
final class BatteryLifecycleTests: XCTestCase {
    func testHapticEngineDoesNotPreWarmAndReleasesGeneratorsOnBackground() {
        let engine = HapticEngine()
        XCTAssertEqual(engine.activeGeneratorCount, 0)
        XCTAssertFalse(engine.hasPendingVictoryWork)

        engine.trigger(.tap)
        engine.trigger(.select)
        XCTAssertEqual(engine.activeGeneratorCount, 2)

        engine.trigger(.victory)
        XCTAssertTrue(engine.hasPendingVictoryWork)
        XCTAssertGreaterThanOrEqual(engine.activeGeneratorCount, 3)

        engine.releaseGenerators()
        XCTAssertEqual(engine.activeGeneratorCount, 0)
        XCTAssertFalse(engine.hasPendingVictoryWork)
    }

    func testLoadingOverlayPausesResumesAndDetachesCleanlyOnDismiss() {
        let container = UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        let overlay = LoadingOverlayView(frame: container.bounds)
        container.addSubview(overlay)

        overlay.startBootAnimation()
        XCTAssertTrue(overlay.hasActiveTimersOrAnimations)
        XCTAssertFalse(overlay.isHidden)
        XCTAssertNotNil(overlay.superview)

        overlay.pauseAnimations()
        XCTAssertFalse(overlay.hasActiveTimersOrAnimations)

        overlay.resumeAnimations()
        XCTAssertTrue(overlay.hasActiveTimersOrAnimations)

        var didStartFade = false
        var didComplete = false
        overlay.dismiss(
            onStartFadeOut: { didStartFade = true },
            completion: { didComplete = true }
        )

        XCTAssertTrue(didStartFade)
        XCTAssertTrue(didComplete)
        XCTAssertFalse(overlay.hasActiveTimersOrAnimations)
        XCTAssertTrue(overlay.isHidden)
        XCTAssertNil(overlay.superview)
    }

    func testSizzleOverlayTearsDownAVPlayerLayerAndDetachesOnDismiss() {
        let container = UIView(frame: CGRect(x: 0, y: 0, width: 390, height: 844))
        let overlay = SizzleOverlayView(frame: container.bounds)
        container.addSubview(overlay)
        overlay.prepareForFirstRun()

        XCTAssertFalse(overlay.hasAttachedPlayerLayer)
        XCTAssertFalse(overlay.hasAttachedPlayer)

        let player = AVPlayer()
        overlay.attachPlayer(player, videoSize: CGSize(width: 1080, height: 1920))
        XCTAssertTrue(overlay.hasAttachedPlayerLayer)
        XCTAssertTrue(overlay.hasAttachedPlayer)

        var completed = false
        overlay.dismissAnimated(shouldFade: false) {
            completed = true
        }

        XCTAssertTrue(completed)
        XCTAssertFalse(overlay.hasAttachedPlayerLayer)
        XCTAssertFalse(overlay.hasAttachedPlayer)
        XCTAssertTrue(overlay.isHidden)
        XCTAssertNil(overlay.superview)
    }
}
