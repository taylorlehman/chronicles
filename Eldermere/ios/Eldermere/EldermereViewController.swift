import AVFoundation
import UIKit
import WebKit

final class EldermereViewController: UIViewController {
    private let sizzleStore = UserDefaultsSizzleStore()
    private var sizzleStateMachine: SizzleIntroStateMachine
    private let hapticEngine = HapticEngine()

    private let webContainerView = UIView()
    private var webView: WKWebView?
    private let sizzleOverlayView = SizzleOverlayView()
    private let loadingOverlayView = LoadingOverlayView()
    private let stateClearedOverlayView = StateClearedOverlayView()

    private var sessionToken = UUID()
    private var launchElapsedMs: Int64 = 0
    private var isPageLoaded = false
    private var isOverlayDismissed = false
    private var isAppActive = true
    private var isResettingAppState = false
    private var pendingSizzleFinishedNotification = false
    private var hasNotifiedSizzleFinished = false
    private var latestSafeAreaInsets = SafeAreaInsets.zero

    private var fallbackDismissWorkItem: DispatchWorkItem?
    private var handleGameReadyWorkItem: DispatchWorkItem?
    private var sizzlePrepareTimeoutWorkItem: DispatchWorkItem?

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
        releaseSizzlePlayer()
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
        wireSizzleControls()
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
        if isPageLoaded {
            webView?.evaluateJavaScript(
                "if(typeof window.__eldermereSetPaused==='function'){window.__eldermereSetPaused(true);}",
                completionHandler: nil
            )
        }
    }

    func handleAppDidBecomeActive() {
        isAppActive = true
        handleSizzleAction(sizzleStateMachine.onAppResumed())
        if isPageLoaded {
            injectSafeAreaInsets(latestSafeAreaInsets)
            webView?.evaluateJavaScript(
                "if(typeof window.__eldermereSetPaused==='function'){window.__eldermereSetPaused(false);}",
                completionHandler: nil
            )
        }
    }

    // MARK: - View Setup

    private func setupHierarchy() {
        webContainerView.backgroundColor = EldermereColors.bgDark
        webContainerView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webContainerView)

        sizzleOverlayView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(sizzleOverlayView)

        loadingOverlayView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(loadingOverlayView)

        stateClearedOverlayView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stateClearedOverlayView)

        NSLayoutConstraint.activate([
            webContainerView.topAnchor.constraint(equalTo: view.topAnchor),
            webContainerView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webContainerView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webContainerView.bottomAnchor.constraint(equalTo: view.bottomAnchor),

            sizzleOverlayView.topAnchor.constraint(equalTo: view.topAnchor),
            sizzleOverlayView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            sizzleOverlayView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            sizzleOverlayView.bottomAnchor.constraint(equalTo: view.bottomAnchor),

            loadingOverlayView.topAnchor.constraint(equalTo: view.topAnchor),
            loadingOverlayView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            loadingOverlayView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            loadingOverlayView.bottomAnchor.constraint(equalTo: view.bottomAnchor),

            stateClearedOverlayView.topAnchor.constraint(equalTo: view.topAnchor),
            stateClearedOverlayView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            stateClearedOverlayView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            stateClearedOverlayView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
    }

    private func wireSizzleControls() {
        sizzleOverlayView.onSkipTap = { [weak self] in
            guard let self else { return }
            self.hapticEngine.trigger(.tap)
            self.handleSizzleAction(self.sizzleStateMachine.onSkipRequested())
        }
        sizzleOverlayView.onMuteTap = { [weak self] in
            guard let self else { return }
            self.hapticEngine.trigger(.tap)
            let muted = self.sizzleStateMachine.toggleMute()
            self.sizzleOverlayView.updateMuteState(isMuted: muted)
            self.applySizzleVolume()
        }
    }

    // MARK: - Session Lifecycle

    private func startNewSession() {
        cancelAllTimers()
        releaseSizzlePlayer()
        tearDownWebView()
        stateClearedOverlayView.reset()

        sessionToken = UUID()
        let currentToken = sessionToken
        launchElapsedMs = Self.monotonicElapsedMs()
        isPageLoaded = false
        isOverlayDismissed = false
        isResettingAppState = false
        pendingSizzleFinishedNotification = false
        hasNotifiedSizzleFinished = false

        sizzleStateMachine = SizzleIntroStateMachine(store: sizzleStore)
        setupSizzleOverlayForSession()
        loadingOverlayView.startBootAnimation()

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
        newWebView.isOpaque = false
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
        existing.configuration.userContentController.removeAllUserScripts()
        existing.configuration.userContentController.removeScriptMessageHandler(
            forName: EldermereBridgeScript.messageHandlerName
        )
        existing.navigationDelegate = nil
        existing.uiDelegate = nil
        existing.scrollView.delegate = nil
        existing.removeFromSuperview()
        webView = nil
    }

    private func cancelAllTimers() {
        fallbackDismissWorkItem?.cancel()
        fallbackDismissWorkItem = nil
        handleGameReadyWorkItem?.cancel()
        handleGameReadyWorkItem = nil
        sizzlePrepareTimeoutWorkItem?.cancel()
        sizzlePrepareTimeoutWorkItem = nil
        loadingOverlayView.stopTimersAndAnimations()
    }

    // MARK: - Sizzle Video Playback

    private func setupSizzleOverlayForSession() {
        guard sizzleStateMachine.shouldPrepareSizzle else {
            sizzleOverlayView.dismissAnimated(shouldFade: false, completion: {})
            return
        }

        sizzleOverlayView.prepareForFirstRun()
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
        let player = AVPlayer(playerItem: item)
        player.actionAtItemEnd = .pause
        sizzlePlayer = player
        applySizzleVolume()
        sizzleOverlayView.attachPlayer(player, videoSize: item.presentationSize)

        let currentToken = sessionToken
        sizzleStatusObservation = item.observe(\.status, options: [.new, .initial]) { [weak self] observedItem, _ in
            DispatchQueue.main.async {
                guard let self, self.sessionToken == currentToken, self.sizzlePlayer === player else { return }
                switch observedItem.status {
                case .readyToPlay:
                    if observedItem.presentationSize != .zero {
                        self.sizzleOverlayView.updateVideoSize(observedItem.presentationSize)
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
                    self.sizzleOverlayView.updateVideoSize(observedItem.presentationSize)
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

        Task { [weak self, weak item] in
            guard let item else { return }
            guard let tracks = try? await item.asset.loadTracks(withMediaType: .video),
                  let track = tracks.first,
                  let (naturalSize, preferredTransform) = try? await track.load(.naturalSize, .preferredTransform) else {
                return
            }
            let transformed = CGRect(origin: .zero, size: naturalSize).applying(preferredTransform)
            let resolvedSize = CGSize(width: abs(transformed.width), height: abs(transformed.height))
            await MainActor.run {
                guard let self,
                      self.sessionToken == currentToken,
                      self.sizzlePlayer === player,
                      resolvedSize != .zero else {
                    return
                }
                self.sizzleOverlayView.updateVideoSize(resolvedSize)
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
        restoreAmbientAudioSession()

        notifyWebViewSizzleFinished()

        let shouldFade = isOverlayDismissed && !sizzleOverlayView.isHidden
        sizzleOverlayView.dismissAnimated(shouldFade: shouldFade) { [weak self] in
            self?.releaseSizzlePlayer()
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
        webView.evaluateJavaScript(
            "if(typeof window.__eldermereOnSizzleFinished==='function'){window.__eldermereOnSizzleFinished();}",
            completionHandler: nil
        )
    }

    private func releaseSizzlePlayer() {
        sizzlePrepareTimeoutWorkItem?.cancel()
        sizzlePrepareTimeoutWorkItem = nil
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
        sizzlePlayer?.pause()
        sizzlePlayer?.replaceCurrentItem(with: nil)
        sizzlePlayer = nil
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
        let remainingMs = SplashDismissPolicy.remainingDelayMs(
            launchElapsedMs: launchElapsedMs,
            nowElapsedMs: Self.monotonicElapsedMs()
        )
        let remainingSec = Double(remainingMs) / 1000.0
        loadingOverlayView.completeProgress(duration: max(0.22, remainingSec))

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

        loadingOverlayView.dismiss { [weak self] in
            guard let self else { return }
            self.handleSizzleAction(
                self.sizzleStateMachine.onLoadingOverlayDismissed(isAppActive: self.isAppActive)
            )
        }
    }

    private func handleSecretStateReset() {
        guard !isResettingAppState else { return }
        isResettingAppState = true
        cancelAllTimers()
        releaseSizzlePlayer()
        sizzleOverlayView.dismissAnimated(shouldFade: false, completion: {})
        restoreAmbientAudioSession()

        sizzleStore.clearAll()
        URLCache.shared.removeAllCachedResponses()

        let currentToken = sessionToken
        let completionGroup = DispatchGroup()

        completionGroup.enter()
        let dataTypes = WKWebsiteDataStore.allWebsiteDataTypes()
        WKWebsiteDataStore.default().removeData(ofTypes: dataTypes, modifiedSince: .distantPast) {
            completionGroup.leave()
        }

        completionGroup.enter()
        stateClearedOverlayView.presentAndComplete {
            completionGroup.leave()
        }

        completionGroup.notify(queue: .main) { [weak self] in
            guard let self, self.sessionToken == currentToken else { return }
            self.startNewSession()
        }
    }

    private func injectSafeAreaInsets(_ insets: SafeAreaInsets) {
        webView?.evaluateJavaScript(insets.toCssInjectionScript(), completionHandler: nil)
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
            let style = HapticStyle.fromWireValue(body["style"] as? String)
            hapticEngine.trigger(style)
        case "resetAppStateAndExit":
            handleSecretStateReset()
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
        let allowed = WebOriginPolicy.isAppAssetURL(navigationAction.request.url)
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isPageLoaded = true
        injectSafeAreaInsets(latestSafeAreaInsets)
        if pendingSizzleFinishedNotification {
            notifyWebViewSizzleFinished()
        }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        isPageLoaded = false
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
        nil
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
