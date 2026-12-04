@testable import Eldermere
import AVFoundation
import XCTest

final class EldermereAudioEngineTests: XCTestCase {
    private var tempRoot: URL!

    override func setUpWithError() throws {
        try super.setUpWithError()
        tempRoot = FileManager.default.temporaryDirectory
            .appendingPathComponent("EldermereAudioEngineTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(
            at: tempRoot.appendingPathComponent("assets/audio/music", isDirectory: true),
            withIntermediateDirectories: true
        )
        try FileManager.default.createDirectory(
            at: tempRoot.appendingPathComponent("assets/audio/alderwick", isDirectory: true),
            withIntermediateDirectories: true
        )
    }

    override func tearDownWithError() throws {
        if let tempRoot {
            try? FileManager.default.removeItem(at: tempRoot)
        }
        try super.tearDownWithError()
    }

    func testSanitizeIdentifierAllowsOnlyAlphanumericUnderscoreAndHyphen() {
        XCTAssertEqual(EldermereAudioEngine.sanitizeIdentifier("civ-select"), "civ-select")
        XCTAssertEqual(EldermereAudioEngine.sanitizeIdentifier("ingame-humans"), "ingame-humans")
        XCTAssertEqual(EldermereAudioEngine.sanitizeIdentifier("tutorial_intro_1"), "tutorial_intro_1")
        XCTAssertEqual(EldermereAudioEngine.sanitizeIdentifier("A9_b-0"), "A9_b-0")

        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier(nil))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier(""))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier("../secret"))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier("music/civ-select"))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier("civ-select.m4a"))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier("civ select"))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier("civ-select\n"))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier("..\\secret"))
        XCTAssertNil(EldermereAudioEngine.sanitizeIdentifier(".."))
    }

    func testResolvesAudioURLsOnlyWhenValidAndExisting() throws {
        let musicFile = tempRoot.appendingPathComponent("assets/audio/music/civ-select.m4a")
        let voiceFile = tempRoot.appendingPathComponent("assets/audio/alderwick/tutorial_intro_1.m4a")
        try Data("stub".utf8).write(to: musicFile)
        try Data("stub".utf8).write(to: voiceFile)

        let engine = EldermereAudioEngine(wwwRootURL: tempRoot)
        XCTAssertEqual(engine.resolveMusicURL(track: "civ-select")?.path, musicFile.standardizedFileURL.path)
        XCTAssertEqual(engine.resolveVoiceURL(lineId: "tutorial_intro_1")?.path, voiceFile.standardizedFileURL.path)

        XCTAssertNil(engine.resolveMusicURL(track: "missing-track"))
        XCTAssertNil(engine.resolveMusicURL(track: "../civ-select"))
        XCTAssertNil(engine.resolveVoiceURL(lineId: "tutorial/intro"))
        XCTAssertNil(engine.resolveVoiceURL(lineId: ""))
    }

    func testTargetMusicVolumeRespectsTrackMuteAndDucking() {
        XCTAssertEqual(EldermereAudioEngine.civSelectMusicVolume, 0.22, accuracy: 0.0001)
        XCTAssertEqual(EldermereAudioEngine.inGameMusicVolume, 0.14, accuracy: 0.0001)
        XCTAssertEqual(EldermereAudioEngine.duckedMusicVolume, 0.03, accuracy: 0.0001)
        XCTAssertEqual(EldermereAudioEngine.voiceVolume, 1.0, accuracy: 0.0001)

        XCTAssertEqual(
            EldermereAudioEngine.targetMusicVolume(track: "civ-select", isMuted: false, isVoiceDucking: false),
            0.22,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            EldermereAudioEngine.targetMusicVolume(track: "ingame-elves", isMuted: false, isVoiceDucking: false),
            0.14,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            EldermereAudioEngine.targetMusicVolume(track: "civ-select", isMuted: false, isVoiceDucking: true),
            0.03,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            EldermereAudioEngine.targetMusicVolume(track: "ingame-elves", isMuted: true, isVoiceDucking: false),
            0.0,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            EldermereAudioEngine.targetMusicVolume(track: "civ-select", isMuted: true, isVoiceDucking: true),
            0.0,
            accuracy: 0.0001
        )
    }

    func testMuteSuspendAndDuckingStateTransitions() throws {
        let bundleWWW = try XCTUnwrap(Bundle.main.url(forResource: "www", withExtension: nil))
        let engine = EldermereAudioEngine(wwwRootURL: bundleWWW)
        defer { engine.stopAll() }

        engine.setSuspended(true)
        engine.playMusic(track: "civ-select", loop: true)
        XCTAssertEqual(engine.desiredMusicTrack, "civ-select")
        XCTAssertTrue(engine.desiredMusicLoop)
        XCTAssertFalse(engine.isMusicPlaying)
        XCTAssertEqual(engine.effectiveMusicVolume(), 0.22, accuracy: 0.0001)

        // Voice does not play while suspended
        engine.playVoice(lineId: "elim_ai_fallen")
        XCTAssertFalse(engine.isVoicePlaying)
        XCTAssertFalse(engine.isVoiceDucking)

        // Unsuspending starts/resumes the desired music track
        engine.setSuspended(false)
        XCTAssertTrue(engine.isMusicPlaying)
        XCTAssertEqual(engine.loadedMusicTrack, "civ-select")

        // Playing voice ducks music volume
        engine.playVoice(lineId: "elim_ai_fallen")
        XCTAssertEqual(engine.activeVoiceLineId, "elim_ai_fallen")
        XCTAssertTrue(engine.isVoiceDucking)
        XCTAssertEqual(engine.effectiveMusicVolume(), 0.03, accuracy: 0.0001)

        // Muting drops effective music volume to 0
        engine.setMuted(true)
        XCTAssertTrue(engine.isMuted)
        XCTAssertEqual(engine.effectiveMusicVolume(), 0.0, accuracy: 0.0001)

        // Stopping voice clears ducking; unmuting restores civ-select volume
        engine.stopVoice()
        XCTAssertNil(engine.activeVoiceLineId)
        XCTAssertFalse(engine.isVoiceDucking)
        engine.setMuted(false)
        XCTAssertEqual(engine.effectiveMusicVolume(), 0.22, accuracy: 0.0001)

        // Switching to in-game track updates effective volume
        engine.playMusic(track: "ingame-humans", loop: false)
        XCTAssertEqual(engine.desiredMusicTrack, "ingame-humans")
        XCTAssertFalse(engine.desiredMusicLoop)
        XCTAssertEqual(engine.effectiveMusicVolume(), 0.14, accuracy: 0.0001)

        // Suspending pauses active music while preserving desiredMusicTrack
        engine.setSuspended(true)
        XCTAssertFalse(engine.isMusicPlaying)
        XCTAssertEqual(engine.desiredMusicTrack, "ingame-humans")

        engine.stopAll()
        XCTAssertNil(engine.desiredMusicTrack)
        XCTAssertNil(engine.loadedMusicTrack)
        XCTAssertFalse(engine.isVoiceDucking)
    }

    func testPreloadCapacitiesAndDelegateUnducking() throws {
        let bundleWWW = try XCTUnwrap(Bundle.main.url(forResource: "www", withExtension: nil))
        let engine = EldermereAudioEngine(wwwRootURL: bundleWWW)
        defer { engine.stopAll() }

        // Music preload keeps at most 1 slot
        engine.preloadMusic(track: "civ-select")
        XCTAssertEqual(engine.preloadedMusicTrack, "civ-select")
        engine.preloadMusic(track: "ingame-dwarves")
        XCTAssertEqual(engine.preloadedMusicTrack, "ingame-dwarves")

        // Voice preload keeps at most 4 slots (FIFO/LRU eviction)
        engine.preloadVoice(lineId: "defeat_dwarves")
        engine.preloadVoice(lineId: "defeat_elves")
        engine.preloadVoice(lineId: "defeat_humans")
        engine.preloadVoice(lineId: "defeat_orcs")
        engine.preloadVoice(lineId: "elim_ai_fallen")
        XCTAssertEqual(
            engine.preloadedVoiceLineIds,
            ["defeat_elves", "defeat_humans", "defeat_orcs", "elim_ai_fallen"]
        )

        // Invalid identifiers are ignored
        engine.preloadMusic(track: "../bad")
        engine.preloadVoice(lineId: "../bad")
        XCTAssertEqual(engine.preloadedMusicTrack, "ingame-dwarves")
        XCTAssertEqual(engine.preloadedVoiceLineIds.count, 4)

        // Delegate finish callback clears active voice and ducking
        engine.playMusic(track: "ingame-dwarves", loop: true)
        engine.playVoice(lineId: "elim_ai_fallen")
        XCTAssertTrue(engine.isVoiceDucking)

        let dummyURL = try XCTUnwrap(engine.resolveVoiceURL(lineId: "defeat_elves"))
        let unrelatedPlayer = try AVAudioPlayer(contentsOf: dummyURL)
        engine.audioPlayerDidFinishPlaying(unrelatedPlayer, successfully: true)
        XCTAssertTrue(engine.isVoiceDucking)

        let actualPlayer = try XCTUnwrap(engine.currentVoicePlayerForTesting)
        engine.audioPlayerDidFinishPlaying(actualPlayer, successfully: true)
        XCTAssertFalse(engine.isVoiceDucking)
        XCTAssertNil(engine.activeVoiceLineId)

        engine.playVoice(lineId: "elim_ai_fallen")
        XCTAssertTrue(engine.isVoiceDucking)
        let errorPlayer = try XCTUnwrap(engine.currentVoicePlayerForTesting)
        engine.audioPlayerDecodeErrorDidOccur(errorPlayer, error: nil)
        XCTAssertFalse(engine.isVoiceDucking)
        XCTAssertNil(engine.activeVoiceLineId)
    }

    func testBridgeUserScriptExposesNativeAudioMethods() {
        let script = EldermereBridgeScript.makeUserScriptSource(isFirstRun: false)

        for method in [
            "playMusic: function(track, loop)",
            "stopMusic: function()",
            "playVoice: function(lineId)",
            "stopVoice: function()",
            "setAudioMuted: function(muted)",
            "preloadMusic: function(track)",
            "preloadVoice: function(lineId)",
        ] {
            XCTAssertTrue(script.contains(method), "Missing bridge method: \(method)")
        }

        for messageType in [
            "audioPlayMusic",
            "audioStopMusic",
            "audioPlayVoice",
            "audioStopVoice",
            "audioSetMuted",
            "audioPreloadMusic",
            "audioPreloadVoice",
        ] {
            XCTAssertTrue(script.contains(messageType), "Missing bridge message type: \(messageType)")
        }
    }
}
