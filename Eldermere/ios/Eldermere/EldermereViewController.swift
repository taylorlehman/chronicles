import AVFoundation
import UIKit
import WebKit

final class EldermereViewController: UIViewController {
    private let sizzleStore = UserDefaultsSizzleStore()
    private var sizzleStateMachine: SizzleIntroStateMachine
    private let hapticEngine = HapticEngine()
    private let audioEngine = EldermereAudioEngine()

    private let webContainerView = UIView()
    private var webView: WKWebView?
    private var sizzleOverlayView: SizzleOverlayView?
    private var loadingOverlayView: LoadingOverlayView?
    private var stateClearedOverlayView: StateClearedOverlayView?

    private var sessionToken = UUID()
    private var launchElapsedMs: Int64 = 0
    private var isPageLoaded = false
    private var hasReceivedGameReady = false
    private var isOverlayDismissed = false
    private var isAppActive = true
    private var isResettingAppState = false
    private var isWebViewMediaSuspended = false
    private var lastDispatchedWebViewActive: Bool?
    private var pendingSizzleFinishedNotification = false
    private var hasNotifiedSizzleFinished = false
    private var latestSafeAreaInsets = SafeAreaInsets.zero

    private var fallbackDismissWorkItem: DispatchWorkItem?
    private var handleGameReadyWorkItem: DispatchWorkItem?
    private var sizzlePrepareTimeoutWorkItem: DispatchWorkItem?
    private var sizzleTrackLoadTask: Task<Void, Never>?

    private var sizzlePlayer: AVPlayer?
    private var sizzleStatusObservation: NSKeyValueObservation?
    private var sizzleVideoSizeObservation: NSKeyValueObservation?
    private var sizzleEndObserver: NSObjectProtocol?
    private var sizzleFailObserver: NSObjectProtocol?

    init() {
        self.sizzleStateMachine = SizzleIntroStateMachine(store: sizzleStore)
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    deinit {
        cancelAllTimers()
        audioEngine.stopAll()
        releaseSizzlePlayer(detachOverlay: true)
        tearDownWebView()
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        .lightContent
    }

    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge {
        [.bottom]
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = EldermereColors.bgDark
        isAppActive = UIApplication.shared.applicationState != .background

        setupHierarchy()
        startNewSession()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if UIApplication.shared.applicationState == .active {
            handleAppDidBecomeActive()
        }
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        latestSafeAreaInsets = SafeAreaInsets.clamped(
            top: Double(view.safeAreaInsets.top),
            bottom: Double(view.safeAreaInsets.bottom),
            left: Double(view.safeAreaInsets.left),
            right: Double(view.safeAreaInsets.right)
        )
        if isPageLoaded {
            injectSafeAreaInsets(latestSafeAreaInsets)
        }
    }

    override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
        if presses.contains(where: { $0.key?.keyCode == .keyboardEscape }) {
            if sizzleStateMachine.isSizzleOverlayActive {
                hapticEngine.trigger(.tap)
                handleSizzleAction(sizzleStateMachine.onSkipRequested())
                return
            }
            if isPageLoaded && isOverlayDismissed, let webView {
                webView.evaluateJavaScript(
                    "(function(){return typeof window.__eldermereHandleBack==='function'?Boolean(window.__eldermereHandleBack()):false;})();",
                    completionHandler: nil
                )
                return
            }
        }
        super.pressesBegan(presses, with: event)
    }

    func handleAppWillResignActive() {
        isAppActive = false
        handleSizzleAction(sizzleStateMachine.onAppPaused())
        audioEngine.setSuspended(true)
        loadingOverlayView?.pauseAnimations()
        hapticEngine.releaseGenerators()
        suspendWebViewMediaPlayback(true)
        syncWebViewActivityState()
    }

    func handleAppDidEnterBackground() {
        isAppActive = false
        handleSizzleAction(sizzleStateMachine.onAppPaused())
        audioEngine.setSuspended(true)
        loadingOverlayView?.pauseAnimations()
        hapticEngine.releaseGenerators()
        restoreAmbientAudioSession()
        suspendWebViewMediaPlayback(true)
        syncWebViewActivityState()
    }

    func handleAppDidBecomeActive() {
        isAppActive = true
        suspendWebViewMediaPlayback(false)
        loadingOverlayView?.resumeAnimations()
        handleSizzleAction(sizzleStateMachine.onAppResumed())
        audioEngine.setSuspended(sizzleStateMachine.shouldSuppressGameAudio)
        if isPageLoaded {
            injectSafeAreaInsets(latestSafeAreaInsets)
        }
        syncWebViewActivityState()
    }

    // MARK: - View Setup

    private func setupHierarchy() {
        webContainerView.backgroundColor = EldermereColors.bgDark
        webContainerView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webContainerView)

        NSLayoutConstraint.activate([
            webContainerView.topAnchor.constraint(equalTo: view.topAnchor),
            webContainerView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webContainerView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webContainerView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    private func mountPinnedOverlay(_ overlay: UIView) {
        if overlay.superview !== view {
            overlay.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(overlay)
            NSLayoutConstraint.activate([
                overlay.topAnchor.constraint(equalTo: view.topAnchor),
                overlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                overlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                overlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            ])
        }
    }

    private func wireSizzleControls(on overlay: SizzleOverlayView) {
        overlay.onSkipTap = { [weak self] in
            guard let self else { return }
            self.hapticEngine.trigger(.tap)
            self.handleSizzleAction(self.sizzleStateMachine.onSkipRequested())
        }
        overlay.onMuteTap = { [weak self] in
            guard let self else { return }
            self.hapticEngine.trigger(.tap)
            let muted = self.sizzleStateMachine.toggleMute()
            self.sizzleOverlayView?.updateMuteState(isMuted: muted)
            self.applySizzleVolume()
        }
    }

    // MARK: - Session Lifecycle

    private func startNewSession() {
        cancelAllTimers()
        audioEngine.stopAll()
        releaseSizzlePlayer(detachOverlay: true)
        tearDownWebView()
        stateClearedOverlayView?.reset()
        stateClearedOverlayView?.removeFromSuperview()
        stateClearedOverlayView = nil
        loadingOverlayView?.removeFromSuperview()
        loadingOverlayView = nil

        sessionToken = UUID()
        let currentToken = sessionToken
        launchElapsedMs = Self.monotonicElapsedMs()
        isPageLoaded = false
        hasReceivedGameReady = false
        isOverlayDismissed = false
        isResettingAppState = false
        isWebViewMediaSuspended = false
        lastDispatchedWebViewActive = nil
        pendingSizzleFinishedNotification = false
        hasNotifiedSizzleFinished = false

        sizzleStateMachine = SizzleIntroStateMachine(store: sizzleStore)
        audioEngine.setSuspended(!isAppActive || sizzleStateMachine.shouldSuppressGameAudio)
        setupSizzleOverlayForSession()

        let loadingOverlay = LoadingOverlayView()
        mountPinnedOverlay(loadingOverlay)
        loadingOverlay.startBootAnimation()
        loadingOverlayView = loadingOverlay

        let createdWebView = buildConfiguredWebView(isFirstRun: sizzleStateMachine.isFirstRunSession)
        createdWebView.frame = webContainerView.bounds
        webContainerView.addSubview(createdWebView)
        webView = createdWebView

        let fallbackWork = DispatchWorkItem { [weak self] in
            guard let self, self.sessionToken == currentToken else { return }
            self.dismissLoadingOverlay()
        }
        fallbackDismissWorkItem = fallbackWork
        let timeoutSec = Double(SplashDismissPolicy.maxSplashTimeoutMs) / 1000.0
        DispatchQueue.main.asyncAfter(deadline: .now() + timeoutSec, execute: fallbackWork)

        if let entryURL = URL(string: WebOriginPolicy.entryURLString) {
            createdWebView.load(URLRequest(url: entryURL))
        }
    }

    private func buildConfiguredWebView(isFirstRun: Bool) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.allowsAirPlayForMediaPlayback = false
        config.allowsPictureInPictureMediaPlayback = false
        config.dataDetectorTypes = []
        config.mediaTypesRequiringUserActionForPlayback = []
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        config.setURLSchemeHandler(EldermereAssetSchemeHandler(), forURLScheme: WebOriginPolicy.appScheme)

        let bridgeScript = WKUserScript(
            source: EldermereBridgeScript.makeUserScriptSource(isFirstRun: isFirstRun),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        config.userContentController.addUserScript(bridgeScript)
        config.userContentController.add(
            WeakScriptMessageHandler(delegate: self),
            name: EldermereBridgeScript.messageHandlerName
        )

        let newWebView = WKWebView(frame: .zero, configuration: config)
        newWebView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        newWebView.isOpaque = true
        newWebView.backgroundColor = EldermereColors.bgDark
        newWebView.allowsLinkPreview = false
        newWebView.allowsBackForwardNavigationGestures = false

        newWebView.scrollView.isScrollEnabled = false
        newWebView.scrollView.bounces = false
        newWebView.scrollView.showsVerticalScrollIndicator = false
        newWebView.scrollView.showsHorizontalScrollIndicator = false
        newWebView.scrollView.contentInsetAdjustmentBehavior = .never
        newWebView.scrollView.pinchGestureRecognizer?.isEnabled = false
        newWebView.scrollView.delegate = self

        newWebView.navigationDelegate = self
        newWebView.uiDelegate = self

        #if DEBUG
        if #available(iOS 16.4, *) {
            newWebView.isInspectable = true
        }
        #endif

        return newWebView
    }

    private func tearDownWebView() {
        guard let existing = webView else { return }
        existing.stopLoading()
        existing.pauseAllMediaPlayback(completionHandler: nil)
        existing.configuration.userContentController.removeAllUserScripts()
        existing.configuration.userContentController.removeScriptMessageHandler(
            forName: EldermereBridgeScript.messageHandlerName
        )
        existing.navigationDelegate = nil
        existing.uiDelegate = nil
        existing.scrollView.delegate = nil
        existing.removeFromSuperview()
        webView = nil
        isWebViewMediaSuspended = false
        lastDispatchedWebViewActive = nil
    }

    private func cancelAllTimers() {
        fallbackDismissWorkItem?.cancel()
        fallbackDismissWorkItem = nil
        handleGameReadyWorkItem?.cancel()
        handleGameReadyWorkItem = nil
        sizzlePrepareTimeoutWorkItem?.cancel()
        sizzlePrepareTimeoutWorkItem = nil
        loadingOverlayView?.stopTimersAndAnimations()
    }

    // MARK: - Sizzle Video Playback

    private func setupSizzleOverlayForSession() {
        guard sizzleStateMachine.shouldPrepareSizzle else {
            sizzleOverlayView?.dismissAnimated(shouldFade: false, completion: {})
            sizzleOverlayView = nil
            return
        }

        let overlay = sizzleOverlayView ?? SizzleOverlayView()
        wireSizzleControls(on: overlay)
        mountPinnedOverlay(overlay)
        overlay.prepareForFirstRun()
        sizzleOverlayView = overlay
        prepareSizzlePlayer()
    }

    private func prepareSizzlePlayer() {
        let isLandscape = isCurrentViewportLandscape()
        let resourceName = SizzleMediaSelector.selectResourceName(isLandscape: isLandscape)
        guard let videoURL = Bundle.main.url(forResource: resourceName, withExtension: "mp4") else {
            handleSizzleAction(sizzleStateMachine.onPlaybackErrorOrTimeout())
            return
        }

        let item = AVPlayerItem(url: videoURL)
        item.preferredForwardBufferDuration = 1.5
        let player = AVPlayer(playerItem: item)
        player.actionAtItemEnd = .pause
        sizzlePlayer = player
        applySizzleVolume()
        sizzleOverlayView?.attachPlayer(player, videoSize: item.presentationSize)

        let currentToken = sessionToken
        sizzleStatusObservation = item.observe(\.status, options: [.new, .initial]) { [weak self] observedItem, _ in
            DispatchQueue.main.async {
                guard let self, self.sessionToken == currentToken, self.sizzlePlayer === player else { return }
                switch observedItem.status {
                case .readyToPlay:
                    if observedItem.presentationSize != .zero {
                        self.sizzleOverlayView?.updateVideoSize(observedItem.presentationSize)
                    }
                    self.applySizzleVolume()
                    self.handleSizzleAction(self.sizzleStateMachine.onMediaPrepared(isAppActive: self.isAppActive))
                case .failed:
                    self.handleSizzleAction(self.sizzleStateMachine.onPlaybackErrorOrTimeout())
                default:
                    break
                }
            }
        }

        sizzleVideoSizeObservation = item.observe(\.presentationSize, options: [.new]) { [weak self] observedItem, _ in
            DispatchQueue.main.async {
                guard let self, self.sessionToken == currentToken, self.sizzlePlayer === player else { return }
                if observedItem.presentationSize != .zero {
                    self.sizzleOverlayView?.updateVideoSize(observedItem.presentationSize)
                }
            }
        }

        sizzleEndObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: item,
            queue: .main
        ) { [weak self] _ in
            guard let self, self.sessionToken == currentToken else { return }
            self.handleSizzleAction(self.sizzleStateMachine.onPlaybackCompleted())
        }

        sizzleFailObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemFailedToPlayToEndTime,
            object: item,
            queue: .main
        ) { [weak self] _ in
            guard let self, self.sessionToken == currentToken else { return }
            self.handleSizzleAction(self.sizzleStateMachine.onPlaybackErrorOrTimeout())
        }

        sizzleTrackLoadTask?.cancel()
        sizzleTrackLoadTask = Task { [weak self, weak item] in
            guard let item, !Task.isCancelled else { return }
            guard let tracks = try? await item.asset.loadTracks(withMediaType: .video),
                  !Task.isCancelled,
                  let track = tracks.first,
                  let (naturalSize, preferredTransform) = try? await track.load(.naturalSize, .preferredTransform),
                  !Task.isCancelled else {
                return
            }
            let transformed = CGRect(origin: .zero, size: naturalSize).applying(preferredTransform)
            let resolvedSize = CGSize(width: abs(transformed.width), height: abs(transformed.height))
            await MainActor.run {
                guard let self,
                      !Task.isCancelled,
                      self.sessionToken == currentToken,
                      self.sizzlePlayer === player,
                      resolvedSize != .zero else {
                    return
                }
                self.sizzleOverlayView?.updateVideoSize(resolvedSize)
            }
        }
    }

    private func handleSizzleAction(_ action: SizzleAction) {
        switch action {
        case .none:
            break
        case .waitForPrepare:
            sizzlePrepareTimeoutWorkItem?.cancel()
            let currentToken = sessionToken
            let timeout = DispatchWorkItem { [weak self] in
                guard let self, self.sessionToken == currentToken else { return }
                self.handleSizzleAction(self.sizzleStateMachine.onPlaybackErrorOrTimeout())
            }
            sizzlePrepareTimeoutWorkItem = timeout
            DispatchQueue.main.asyncAfter(
                deadline: .now() + SizzleIntroStateMachine.prepareTimeoutSec,
                execute: timeout
            )
            if sizzlePlayer == nil {
                prepareSizzlePlayer()
            }
        case .startPlayback, .resumePlayback:
            sizzlePrepareTimeoutWorkItem?.cancel()
            sizzlePrepareTimeoutWorkItem = nil
            guard let player = sizzlePlayer else {
                handleSizzleAction(sizzleStateMachine.onPlaybackErrorOrTimeout())
                return
            }
            audioEngine.setSuspended(true)
            configureAudioSessionForSizzle()
            applySizzleVolume()
            player.play()
        case .pausePlayback:
            sizzlePrepareTimeoutWorkItem?.cancel()
            sizzlePrepareTimeoutWorkItem = nil
            sizzlePlayer?.pause()
        case .finishAndRevealGame:
            finishSizzleAndRevealGame()
        }
    }

    private func finishSizzleAndRevealGame() {
        sizzlePrepareTimeoutWorkItem?.cancel()
        sizzlePrepareTimeoutWorkItem = nil
        sizzlePlayer?.volume = 0
        sizzlePlayer?.pause()
        audioEngine.activateSession()
        audioEngine.setSuspended(!isAppActive)

        notifyWebViewSizzleFinished()
        syncWebViewActivityState()

        guard let overlay = sizzleOverlayView else {
            releaseSizzlePlayer(detachOverlay: true)
            return
        }
        let shouldFade = isOverlayDismissed && !overlay.isHidden
        overlay.dismissAnimated(shouldFade: shouldFade) { [weak self] in
            self?.releaseSizzlePlayer(detachOverlay: true)
        }
    }

    private func notifyWebViewSizzleFinished() {
        guard !hasNotifiedSizzleFinished else { return }
        guard isPageLoaded, let webView else {
            pendingSizzleFinishedNotification = true
            return
        }
        hasNotifiedSizzleFinished = true
        pendingSizzleFinishedNotification = false
        webView.evaluateJavaScript(EldermereBridgeScript.sizzleFinishedScript, completionHandler: nil)
    }

    private func releaseSizzlePlayer(detachOverlay: Bool = false) {
        sizzlePrepareTimeoutWorkItem?.cancel()
        sizzlePrepareTimeoutWorkItem = nil
        sizzleTrackLoadTask?.cancel()
        sizzleTrackLoadTask = nil
        sizzleStatusObservation?.invalidate()
        sizzleStatusObservation = nil
        sizzleVideoSizeObservation?.invalidate()
        sizzleVideoSizeObservation = nil
        if let endObs = sizzleEndObserver {
            NotificationCenter.default.removeObserver(endObs)
            sizzleEndObserver = nil
        }
        if let failObs = sizzleFailObserver {
            NotificationCenter.default.removeObserver(failObs)
            sizzleFailObserver = nil
        }
        sizzlePlayer?.currentItem?.asset.cancelLoading()
        sizzlePlayer?.rate = 0
        sizzlePlayer?.pause()
        sizzlePlayer?.replaceCurrentItem(with: nil)
        sizzlePlayer = nil
        sizzleOverlayView?.tearDownPlayerLayer()
        if detachOverlay {
            sizzleOverlayView?.removeFromSuperview()
            sizzleOverlayView = nil
        }
    }

    private func applySizzleVolume() {
        sizzlePlayer?.volume = sizzleStateMachine.isMuted ? 0 : 1
    }

    private func configureAudioSessionForSizzle() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .moviePlayback)
            try session.setActive(true)
        } catch {
            // Non-fatal on Simulator or restricted audio routes
        }
    }

    private func restoreAmbientAudioSession() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
            try session.setActive(false, options: [.notifyOthersOnDeactivation])
        } catch {
            // Non-fatal
        }
    }

    private func isCurrentViewportLandscape() -> Bool {
        if view.bounds.width > 0 && view.bounds.height > 0 {
            return view.bounds.width > view.bounds.height
        }
        let screenBounds = view.window?.windowScene?.screen.bounds ?? UIScreen.main.bounds
        return screenBounds.width > screenBounds.height
    }

    // MARK: - Loading Overlay & Bridge Actions

    private func handleGameReady() {
        guard !isOverlayDismissed else { return }
        hasReceivedGameReady = true
        let remainingMs = SplashDismissPolicy.remainingDelayMs(
            launchElapsedMs: launchElapsedMs,
            nowElapsedMs: Self.monotonicElapsedMs()
        )
        if WebViewActivityPolicy.shouldPauseDuringRemainingSplash(
            remainingDelayMs: remainingMs,
            shouldPrepareSizzle: sizzleStateMachine.shouldPrepareSizzle,
            isSizzleOverlayActive: sizzleStateMachine.isSizzleOverlayActive
        ) {
            syncWebViewActivityState()
        }

        let remainingSec = Double(remainingMs) / 1000.0
        loadingOverlayView?.completeProgress(duration: max(0.22, remainingSec))

        handleGameReadyWorkItem?.cancel()
        let currentToken = sessionToken
        let dismissWork = DispatchWorkItem { [weak self] in
            guard let self, self.sessionToken == currentToken else { return }
            self.dismissLoadingOverlay()
        }
        handleGameReadyWorkItem = dismissWork
        DispatchQueue.main.asyncAfter(deadline: .now() + remainingSec, execute: dismissWork)
    }

    private func dismissLoadingOverlay() {
        guard !isOverlayDismissed else { return }
        isOverlayDismissed = true
        fallbackDismissWorkItem?.cancel()
        fallbackDismissWorkItem = nil
        handleGameReadyWorkItem?.cancel()
        handleGameReadyWorkItem = nil

        let onStartFadeOut = { [weak self] in
            guard let self else { return }
            self.handleSizzleAction(
                self.sizzleStateMachine.onLoadingOverlayDismissed(isAppActive: self.isAppActive)
            )
            self.audioEngine.setSuspended(!self.isAppActive || self.sizzleStateMachine.shouldSuppressGameAudio)
            self.syncWebViewActivityState()
        }

        if let loadingOverlay = loadingOverlayView {
            loadingOverlay.dismiss(onStartFadeOut: onStartFadeOut) { [weak self] in
                self?.loadingOverlayView = nil
            }
        } else {
            onStartFadeOut()
        }
    }

    private func handleSecretStateReset() {
        guard !isResettingAppState else { return }
        isResettingAppState = true
        cancelAllTimers()
        audioEngine.stopAll()
        releaseSizzlePlayer(detachOverlay: true)
        restoreAmbientAudioSession()
        if isPageLoaded {
            lastDispatchedWebViewActive = false
            webView?.evaluateJavaScript(
                EldermereBridgeScript.makeAppActiveScript(isActive: false),
                completionHandler: nil
            )
        }

        sizzleStore.clearAll()
        URLCache.shared.removeAllCachedResponses()

        let currentToken = sessionToken
        let completionGroup = DispatchGroup()

        completionGroup.enter()
        let dataTypes = WKWebsiteDataStore.allWebsiteDataTypes()
        WKWebsiteDataStore.default().removeData(ofTypes: dataTypes, modifiedSince: .distantPast) {
            completionGroup.leave()
        }

        let clearedOverlay = stateClearedOverlayView ?? StateClearedOverlayView()
        stateClearedOverlayView = clearedOverlay
        mountPinnedOverlay(clearedOverlay)

        completionGroup.enter()
        clearedOverlay.presentAndComplete {
            completionGroup.leave()
        }

        completionGroup.notify(queue: .main) { [weak self] in
            guard let self, self.sessionToken == currentToken else { return }
            self.startNewSession()
        }
    }

    private func suspendWebViewMediaPlayback(_ suspended: Bool) {
        guard let webView, isWebViewMediaSuspended != suspended else { return }
        isWebViewMediaSuspended = suspended
        webView.setAllMediaPlaybackSuspended(suspended, completionHandler: nil)
    }

    private func syncWebViewActivityState(force: Bool = false) {
        guard isPageLoaded, !isResettingAppState, let webView else { return }
        let desiredActive = WebViewActivityPolicy.shouldWebViewBeActive(
            WebViewActivityInput(
                isAppActive: isAppActive,
                isPageLoaded: isPageLoaded,
                hasReceivedGameReady: hasReceivedGameReady,
                isOverlayDismissed: isOverlayDismissed,
                isSizzleOverlayActive: sizzleStateMachine.isSizzleOverlayActive
            )
        )
        if !force && lastDispatchedWebViewActive == desiredActive {
            return
        }
        lastDispatchedWebViewActive = desiredActive
        webView.evaluateJavaScript(
            EldermereBridgeScript.makeAppActiveScript(isActive: desiredActive),
            completionHandler: nil
        )
    }

    private func injectSafeAreaInsets(_ insets: SafeAreaInsets) {
        webView?.evaluateJavaScript(insets.toCssInjectionScript(), completionHandler: nil)
    }

    private func openExternalURL(_ url: URL) {
        guard ExternalURLPolicy.isAllowedExternalURL(url) else { return }
        DispatchQueue.main.async {
            UIApplication.shared.open(url, options: [:]) { success in
                guard !success, let fallbackURL = ExternalURLPolicy.fallbackURL(for: url) else {
                    return
                }
                DispatchQueue.main.async {
                    UIApplication.shared.open(fallbackURL, options: [:], completionHandler: nil)
                }
            }
        }
    }

    private static func monotonicElapsedMs() -> Int64 {
        Int64(ProcessInfo.processInfo.systemUptime * 1000.0)
    }
}

// MARK: - WKScriptMessageHandler

extension EldermereViewController: WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == EldermereBridgeScript.messageHandlerName,
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else {
            return
        }

        switch type {
        case "onGameReady":
            handleGameReady()
        case "haptic":
            guard isAppActive else { return }
            let style = HapticStyle.fromWireValue(body["style"] as? String)
            hapticEngine.trigger(style)
        case "resetAppStateAndExit":
            handleSecretStateReset()
        case "openExternalUrl":
            if let url = ExternalURLPolicy.parseExternalURL(from: body["url"] as? String) {
                openExternalURL(url)
            }
        case "audioPlayMusic":
            if let track = body["track"] as? String {
                let loop = (body["loop"] as? Bool) ?? true
                audioEngine.playMusic(track: track, loop: loop)
            }
        case "audioStopMusic":
            audioEngine.stopMusic()
        case "audioPlayVoice":
            if let lineId = body["lineId"] as? String {
                audioEngine.playVoice(lineId: lineId)
            }
        case "audioStopVoice":
            audioEngine.stopVoice()
        case "audioSetMuted":
            let muted = (body["muted"] as? Bool) ?? false
            audioEngine.setMuted(muted)
        case "audioPreloadMusic":
            if let track = body["track"] as? String {
                audioEngine.preloadMusic(track: track)
            }
        case "audioPreloadVoice":
            if let lineId = body["lineId"] as? String {
                audioEngine.preloadVoice(lineId: lineId)
            }
        case "audioPlaySfx":
            if let ops = body["ops"] as? [[String: Any]] {
                audioEngine.playSfx(ops: ops)
            }
        default:
            break
        }
    }
}

// MARK: - WKNavigationDelegate & WKUIDelegate

extension EldermereViewController: WKNavigationDelegate, WKUIDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let url = navigationAction.request.url
        if WebOriginPolicy.isAppAssetURL(url) {
            decisionHandler(.allow)
            return
        }
        if let url, ExternalURLPolicy.isAllowedExternalURL(url) {
            openExternalURL(url)
        }
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isPageLoaded = true
        lastDispatchedWebViewActive = nil
        injectSafeAreaInsets(latestSafeAreaInsets)
        if pendingSizzleFinishedNotification {
            notifyWebViewSizzleFinished()
        }
        syncWebViewActivityState(force: true)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        isPageLoaded = false
        hasReceivedGameReady = false
        lastDispatchedWebViewActive = nil
        let shouldAutoStartOnReload = sizzleStateMachine.shouldAutoStartTutorialOnReload(
            hasNotifiedSizzleFinished: hasNotifiedSizzleFinished
        )
        webView.configuration.userContentController.removeAllUserScripts()
        let bridgeScript = WKUserScript(
            source: EldermereBridgeScript.makeUserScriptSource(isFirstRun: shouldAutoStartOnReload),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        webView.configuration.userContentController.addUserScript(bridgeScript)
        if let entryURL = URL(string: WebOriginPolicy.entryURLString) {
            webView.load(URLRequest(url: entryURL))
        }
    }

    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url,
           ExternalURLPolicy.isAllowedExternalURL(url) {
            openExternalURL(url)
        }
        return nil
    }
}

// MARK: - UIScrollViewDelegate

extension EldermereViewController: UIScrollViewDelegate {
    func viewForZooming(in scrollView: UIScrollView) -> UIView? {
        nil
    }
}

// MARK: - Weak Script Message Proxy

private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    private weak var delegate: WKScriptMessageHandler?

    init(delegate: WKScriptMessageHandler) {
        self.delegate = delegate
        super.init()
    }

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}
