import AVFoundation
import Foundation

/// Native iOS audio playback engine for background music and Alderwick narration.
/// Plays bundled `.m4a` assets via `AVAudioPlayer` with `.playback` + `.mixWithOthers`
/// so audio remains audible even when the hardware Ring/Silent switch is muted and mixes
/// cleanly with Web Audio procedural SFX from `WKWebView`.
public final class EldermereAudioEngine: NSObject, AVAudioPlayerDelegate {
    public static let civSelectMusicVolume: Float = 0.22
    public static let inGameMusicVolume: Float = 0.14
    public static let duckedMusicVolume: Float = 0.03
    public static let voiceVolume: Float = 1.0

    private static let musicFadeDuration: TimeInterval = 0.35
    private static let duckFadeDuration: TimeInterval = 0.12
    private static let unduckStopFadeDuration: TimeInterval = 0.25
    private static let unduckFinishFadeDuration: TimeInterval = 0.40
    private static let maxVoicePreloadCount = 4
    private static let maxConcurrentSfx = 12

    private static let validIdentifierCharacters = Set(
        "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"
    )

    private let wwwRootURL: URL?
    private let fileManager: FileManager

    public private(set) var isMuted: Bool = false
    public private(set) var isSuspended: Bool = false
    public private(set) var isVoiceDucking: Bool = false
    public private(set) var desiredMusicTrack: String?
    public private(set) var desiredMusicLoop: Bool = true
    public private(set) var loadedMusicTrack: String?
    public private(set) var activeVoiceLineId: String?

    private var musicPlayer: AVAudioPlayer?
    private var voicePlayer: AVAudioPlayer?
    private var preloadedMusic: (track: String, player: AVAudioPlayer)?
    private var preloadedVoices: [(lineId: String, player: AVAudioPlayer)] = []
    private var activeSfxPlayers: [AVAudioPlayer] = []
    private var fadingOutPlayers: [(player: AVAudioPlayer, cleanup: DispatchWorkItem)] = []
    private var interruptionObserver: NSObjectProtocol?

    public init(
        wwwRootURL: URL? = Bundle.main.url(forResource: "www", withExtension: nil),
        fileManager: FileManager = .default
    ) {
        self.wwwRootURL = wwwRootURL
        self.fileManager = fileManager
        super.init()

        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] notification in
            self?.handleAudioInterruption(notification)
        }
    }

    deinit {
        if let observer = interruptionObserver {
            NotificationCenter.default.removeObserver(observer)
        }
        cancelAllFadingPlayers()
        stopAllSfxPlayers()
        voicePlayer?.delegate = nil
        voicePlayer?.stop()
        musicPlayer?.stop()
    }

    // MARK: - Identifier & Asset Resolution

    public static func sanitizeIdentifier(_ raw: String?) -> String? {
        guard let raw, !raw.isEmpty else {
            return nil
        }
        guard raw.allSatisfy({ validIdentifierCharacters.contains($0) }) else {
            return nil
        }
        return raw
    }

    public func resolveMusicURL(track: String) -> URL? {
        resolveAudioAssetURL(subdirectory: "assets/audio/music", identifier: track)
    }

    public func resolveVoiceURL(lineId: String) -> URL? {
        resolveAudioAssetURL(subdirectory: "assets/audio/alderwick", identifier: lineId)
    }

    private func resolveAudioAssetURL(subdirectory: String, identifier: String) -> URL? {
        guard let sanitized = Self.sanitizeIdentifier(identifier),
              let rootURL = wwwRootURL else {
            return nil
        }
        let standardizedRoot = rootURL.standardizedFileURL
        var candidate = standardizedRoot
        for component in subdirectory.split(separator: "/") {
            candidate.appendPathComponent(String(component), isDirectory: true)
        }
        candidate.appendPathComponent("\(sanitized).m4a", isDirectory: false)
        let standardizedCandidate = candidate.standardizedFileURL

        let rootPrefix = standardizedRoot.path.hasSuffix("/")
            ? standardizedRoot.path
            : standardizedRoot.path + "/"
        guard standardizedCandidate.path.hasPrefix(rootPrefix),
              fileManager.fileExists(atPath: standardizedCandidate.path) else {
            return nil
        }
        return standardizedCandidate
    }

    // MARK: - Volume & Ducking Policy

    public static func targetMusicVolume(
        track: String?,
        isMuted: Bool,
        isVoiceDucking: Bool
    ) -> Float {
        guard !isMuted else {
            return 0
        }
        if isVoiceDucking {
            return duckedMusicVolume
        }
        if track == "civ-select" {
            return civSelectMusicVolume
        }
        return inGameMusicVolume
    }

    public func effectiveMusicVolume() -> Float {
        Self.targetMusicVolume(
            track: desiredMusicTrack,
            isMuted: isMuted,
            isVoiceDucking: isVoiceDucking
        )
    }

    public var preloadedMusicTrack: String? {
        preloadedMusic?.track
    }

    public var preloadedVoiceLineIds: [String] {
        preloadedVoices.map(\.lineId)
    }

    public var isMusicPlaying: Bool {
        musicPlayer?.isPlaying ?? false
    }

    public var isVoicePlaying: Bool {
        voicePlayer?.isPlaying ?? false
    }

    public var activeSfxCount: Int {
        activeSfxPlayers.count
    }

    var currentVoicePlayerForTesting: AVAudioPlayer? {
        voicePlayer
    }

    // MARK: - Audio Session

    public func activateSession() {
        performOnMain {
            self.activateSessionOnMain()
        }
    }

    public func deactivateSession() {
        performOnMain {
            do {
                try AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
            } catch {
                // Non-fatal on Simulator or restricted audio routes
            }
        }
    }

    private func activateSessionOnMain() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            try session.setActive(true)
        } catch {
            // Non-fatal on Simulator or restricted audio routes
        }
    }

    private func handleAudioInterruption(_ notification: Notification) {
        performOnMain {
            guard let userInfo = notification.userInfo,
                  let rawType = userInfo[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: rawType) else {
                return
            }

            switch type {
            case .began:
                self.musicPlayer?.pause()
                self.voicePlayer?.pause()
                self.stopAllSfxPlayers()
            case .ended:
                guard !self.isSuspended else { return }
                self.activateSessionOnMain()
                self.resumeDesiredPlaybackOnMain()
            @unknown default:
                break
            }
        }
    }

    // MARK: - Public Playback API

    public func playMusic(track: String, loop: Bool = true) {
        performOnMain {
            self.playMusicOnMain(track: track, loop: loop)
        }
    }

    public func stopMusic() {
        performOnMain {
            self.stopMusicOnMain()
        }
    }

    public func playVoice(lineId: String) {
        performOnMain {
            self.playVoiceOnMain(lineId: lineId)
        }
    }

    public func stopVoice() {
        performOnMain {
            self.stopVoiceOnMain()
        }
    }

    public func playSfx(ops: [[String: Any]]) {
        performOnMain {
            self.playSfxOnMain(ops: ops)
        }
    }

    public func preloadMusic(track: String) {
        performOnMain {
            guard let sanitized = Self.sanitizeIdentifier(track) else { return }
            if self.loadedMusicTrack == sanitized || self.preloadedMusic?.track == sanitized {
                return
            }
            guard let url = self.resolveMusicURL(track: sanitized),
                  let player = try? AVAudioPlayer(contentsOf: url) else {
                return
            }
            player.prepareToPlay()
            self.preloadedMusic = (track: sanitized, player: player)
        }
    }

    public func preloadVoice(lineId: String) {
        performOnMain {
            guard let sanitized = Self.sanitizeIdentifier(lineId) else { return }
            if let existingIndex = self.preloadedVoices.firstIndex(where: { $0.lineId == sanitized }) {
                let entry = self.preloadedVoices.remove(at: existingIndex)
                self.preloadedVoices.append(entry)
                return
            }
            guard let url = self.resolveVoiceURL(lineId: sanitized),
                  let player = try? AVAudioPlayer(contentsOf: url) else {
                return
            }
            player.prepareToPlay()
            if self.preloadedVoices.count >= Self.maxVoicePreloadCount {
                self.preloadedVoices.removeFirst()
            }
            self.preloadedVoices.append((lineId: sanitized, player: player))
        }
    }

    public func setMuted(_ muted: Bool) {
        performOnMain {
            self.isMuted = muted
            let targetVolume = self.effectiveMusicVolume()
            self.musicPlayer?.volume = targetVolume

            if muted {
                self.voicePlayer?.volume = 0
                self.stopAllSfxPlayers()
            } else {
                self.voicePlayer?.volume = Self.voiceVolume
                if !self.isSuspended, let track = self.desiredMusicTrack {
                    if let player = self.musicPlayer {
                        if !player.isPlaying {
                            self.activateSessionOnMain()
                            player.play()
                        }
                    } else {
                        self.playMusicOnMain(track: track, loop: self.desiredMusicLoop)
                    }
                }
            }
        }
    }

    public func setSuspended(_ suspended: Bool) {
        performOnMain {
            self.isSuspended = suspended
            if suspended {
                self.cancelAllFadingPlayers()
                self.stopAllSfxPlayers()
                self.musicPlayer?.pause()
                self.voicePlayer?.pause()
            } else {
                self.activateSessionOnMain()
                self.resumeDesiredPlaybackOnMain()
            }
        }
    }

    public func stopAll() {
        performOnMain {
            self.stopMusicOnMain()
            self.stopVoicePlayerOnly()
            self.stopAllSfxPlayers()
            self.isVoiceDucking = false
            self.preloadedMusic = nil
            self.preloadedVoices.removeAll()
        }
    }

    // MARK: - Internal Main-Thread Implementations

    private func playMusicOnMain(track: String, loop: Bool) {
        guard let sanitized = Self.sanitizeIdentifier(track) else {
            return
        }

        desiredMusicTrack = sanitized
        desiredMusicLoop = loop

        if loadedMusicTrack == sanitized, let existing = musicPlayer {
            existing.numberOfLoops = loop ? -1 : 0
            let targetVolume = effectiveMusicVolume()
            if !isSuspended {
                activateSessionOnMain()
                if !existing.isPlaying {
                    existing.play()
                }
                existing.setVolume(targetVolume, fadeDuration: Self.musicFadeDuration)
            } else {
                existing.volume = targetVolume
            }
            return
        }

        if let existing = musicPlayer {
            if existing.isPlaying && !isSuspended {
                fadeOutAndStop(existing)
            } else {
                existing.stop()
            }
            musicPlayer = nil
            loadedMusicTrack = nil
        }

        let player: AVAudioPlayer?
        if let cached = preloadedMusic, cached.track == sanitized {
            preloadedMusic = nil
            player = cached.player
        } else if let url = resolveMusicURL(track: sanitized) {
            player = try? AVAudioPlayer(contentsOf: url)
        } else {
            player = nil
        }

        guard let newPlayer = player else {
            return
        }

        newPlayer.numberOfLoops = loop ? -1 : 0
        newPlayer.prepareToPlay()
        musicPlayer = newPlayer
        loadedMusicTrack = sanitized

        let targetVolume = effectiveMusicVolume()
        if !isSuspended {
            activateSessionOnMain()
            newPlayer.volume = 0
            newPlayer.play()
            newPlayer.setVolume(targetVolume, fadeDuration: Self.musicFadeDuration)
        } else {
            newPlayer.volume = targetVolume
        }
    }

    private func stopMusicOnMain() {
        desiredMusicTrack = nil
        loadedMusicTrack = nil
        cancelAllFadingPlayers()
        musicPlayer?.stop()
        musicPlayer = nil
    }

    private func playVoiceOnMain(lineId: String) {
        guard let sanitized = Self.sanitizeIdentifier(lineId) else {
            return
        }

        stopVoicePlayerOnly()

        guard !isMuted, !isSuspended else {
            if isVoiceDucking {
                isVoiceDucking = false
                musicPlayer?.setVolume(effectiveMusicVolume(), fadeDuration: Self.unduckStopFadeDuration)
            }
            return
        }

        let player: AVAudioPlayer?
        if let cachedIndex = preloadedVoices.firstIndex(where: { $0.lineId == sanitized }) {
            player = preloadedVoices.remove(at: cachedIndex).player
        } else if let url = resolveVoiceURL(lineId: sanitized) {
            player = try? AVAudioPlayer(contentsOf: url)
        } else {
            player = nil
        }

        guard let newVoicePlayer = player else {
            if isVoiceDucking {
                isVoiceDucking = false
                musicPlayer?.setVolume(effectiveMusicVolume(), fadeDuration: Self.unduckStopFadeDuration)
            }
            return
        }

        activateSessionOnMain()
        newVoicePlayer.delegate = self
        newVoicePlayer.numberOfLoops = 0
        newVoicePlayer.volume = Self.voiceVolume
        newVoicePlayer.prepareToPlay()

        voicePlayer = newVoicePlayer
        activeVoiceLineId = sanitized
        isVoiceDucking = true

        musicPlayer?.setVolume(effectiveMusicVolume(), fadeDuration: Self.duckFadeDuration)
        newVoicePlayer.play()
    }

    private func stopVoiceOnMain() {
        stopVoicePlayerOnly()
        if isVoiceDucking {
            isVoiceDucking = false
            musicPlayer?.setVolume(effectiveMusicVolume(), fadeDuration: Self.unduckStopFadeDuration)
        }
    }

    private func stopVoicePlayerOnly() {
        voicePlayer?.delegate = nil
        voicePlayer?.stop()
        voicePlayer = nil
        activeVoiceLineId = nil
    }

    private func playSfxOnMain(ops: [[String: Any]]) {
        guard !isMuted, !isSuspended, !ops.isEmpty else {
            return
        }
        guard let wavData = EldermereSfxSynth.renderWavData(from: ops) else {
            return
        }
        guard let player = try? AVAudioPlayer(data: wavData, fileTypeHint: AVFileType.wav.rawValue) else {
            return
        }
        if activeSfxPlayers.count >= Self.maxConcurrentSfx {
            let oldest = activeSfxPlayers.removeFirst()
            oldest.delegate = nil
            oldest.stop()
        }
        activateSessionOnMain()
        player.delegate = self
        player.numberOfLoops = 0
        player.volume = 1.0
        player.prepareToPlay()
        activeSfxPlayers.append(player)
        player.play()
    }

    private func stopAllSfxPlayers() {
        for player in activeSfxPlayers {
            player.delegate = nil
            player.stop()
        }
        activeSfxPlayers.removeAll()
    }

    private func resumeDesiredPlaybackOnMain() {
        if let track = desiredMusicTrack {
            if loadedMusicTrack == track, let player = musicPlayer {
                player.numberOfLoops = desiredMusicLoop ? -1 : 0
                let targetVolume = effectiveMusicVolume()
                if !player.isPlaying {
                    player.volume = 0
                    player.play()
                    player.setVolume(targetVolume, fadeDuration: Self.musicFadeDuration)
                } else {
                    player.setVolume(targetVolume, fadeDuration: Self.musicFadeDuration)
                }
            } else {
                playMusicOnMain(track: track, loop: desiredMusicLoop)
            }
        }

        if let voice = voicePlayer {
            if isMuted {
                stopVoiceOnMain()
            } else {
                voice.volume = Self.voiceVolume
                if !voice.isPlaying {
                    voice.play()
                }
            }
        }
    }

    private func fadeOutAndStop(_ player: AVAudioPlayer) {
        player.setVolume(0, fadeDuration: Self.musicFadeDuration)
        let cleanup = DispatchWorkItem { [weak self, weak player] in
            guard let self, let player else { return }
            player.stop()
            self.fadingOutPlayers.removeAll { $0.player === player }
        }
        fadingOutPlayers.append((player: player, cleanup: cleanup))
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.musicFadeDuration + 0.03, execute: cleanup)
    }

    private func cancelAllFadingPlayers() {
        for entry in fadingOutPlayers {
            entry.cleanup.cancel()
            entry.player.stop()
        }
        fadingOutPlayers.removeAll()
    }

    private func performOnMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async(execute: block)
        }
    }

    // MARK: - AVAudioPlayerDelegate

    public func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        handleFinishedPlayer(player)
    }

    public func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
        handleFinishedPlayer(player)
    }

    private func handleFinishedPlayer(_ player: AVAudioPlayer) {
        performOnMain {
            if let sfxIndex = self.activeSfxPlayers.firstIndex(where: { $0 === player }) {
                let finished = self.activeSfxPlayers.remove(at: sfxIndex)
                finished.delegate = nil
                return
            }
            guard self.voicePlayer === player else { return }
            self.voicePlayer?.delegate = nil
            self.voicePlayer = nil
            self.activeVoiceLineId = nil
            self.isVoiceDucking = false
            self.musicPlayer?.setVolume(self.effectiveMusicVolume(), fadeDuration: Self.unduckFinishFadeDuration)
        }
    }
}
