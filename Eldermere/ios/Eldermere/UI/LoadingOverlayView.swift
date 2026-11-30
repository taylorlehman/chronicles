import UIKit

final class LoadingOverlayView: UIView {
    private static let tipCycleIntervalSec: TimeInterval = 1.6
    private static let loadingTips: [String] = [
        "Charting forests, plains & peaks…",
        "Awakening the four realms…",
        "Forging battle banners…",
        "Summoning faction champions…",
    ]

    private let backgroundImageView = UIImageView()
    private let topScrimLayer = CAGradientLayer()
    private let bottomScrimLayer = CAGradientLayer()

    private let headerStack = UIStackView()
    private let kickerLabel = UILabel()
    private let dividerView = GoldDividerView()
    private let titleLabel = UILabel()
    private let taglineLabel = UILabel()

    private let footerStack = UIStackView()
    private let tipLabel = UILabel()
    private let progressBar = GoldProgressBarView()

    private var headerTopConstraint: NSLayoutConstraint?
    private var dividerWidthConstraint: NSLayoutConstraint?
    private var footerBottomConstraint: NSLayoutConstraint?
    private var progressLandscapeWidthConstraint: NSLayoutConstraint?
    private var progressLandscapeIdealWidthConstraint: NSLayoutConstraint?
    private var progressPortraitWidthConstraint: NSLayoutConstraint?

    private var tipTimer: Timer?
    private var tipIndex = 0
    private var isDismissed = false
    private var lastIsLandscape: Bool?

    var hasActiveTimersOrAnimations: Bool {
        tipTimer != nil || progressBar.hasActiveDisplayLink
    }

    override init(frame: CGRect) {
        super.init(frame: frame)
        setupView()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    deinit {
        stopTimersAndAnimations()
    }

    private func setupView() {
        backgroundColor = EldermereColors.bgDark
        isAccessibilityElement = false

        backgroundImageView.contentMode = .scaleAspectFill
        backgroundImageView.clipsToBounds = true
        backgroundImageView.image = UIImage(named: "SplashLoadingPortrait")
        backgroundImageView.translatesAutoresizingMaskIntoConstraints = false
        addSubview(backgroundImageView)

        topScrimLayer.colors = [
            UIColor(red: 8 / 255, green: 14 / 255, blue: 27 / 255, alpha: 0.85).cgColor,
            UIColor(red: 11 / 255, green: 18 / 255, blue: 33 / 255, alpha: 0.48).cgColor,
            UIColor(red: 11 / 255, green: 18 / 255, blue: 33 / 255, alpha: 0.0).cgColor,
        ]
        topScrimLayer.locations = [0.0, 0.5, 1.0]
        layer.addSublayer(topScrimLayer)

        bottomScrimLayer.colors = [
            UIColor(red: 11 / 255, green: 18 / 255, blue: 33 / 255, alpha: 0.0).cgColor,
            UIColor(red: 9 / 255, green: 16 / 255, blue: 30 / 255, alpha: 0.65).cgColor,
            UIColor(red: 7 / 255, green: 12 / 255, blue: 23 / 255, alpha: 0.92).cgColor,
        ]
        bottomScrimLayer.locations = [0.0, 0.5, 1.0]
        layer.addSublayer(bottomScrimLayer)

        headerStack.axis = .vertical
        headerStack.alignment = .center
        headerStack.spacing = 0
        headerStack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(headerStack)

        kickerLabel.attributedText = NSAttributedString(
            string: "CHRONICLES OF",
            attributes: [
                .font: UIFont(name: "Georgia-Bold", size: 13) ?? UIFont.boldSystemFont(ofSize: 13),
                .foregroundColor: EldermereColors.goldMuted,
                .kern: 4.4,
            ]
        )
        kickerLabel.applyDarkShadow(offsetY: 2, radius: 3, alpha: 0.8)
        headerStack.addArrangedSubview(kickerLabel)
        headerStack.setCustomSpacing(8, after: kickerLabel)

        dividerView.translatesAutoresizingMaskIntoConstraints = false
        headerStack.addArrangedSubview(dividerView)
        headerStack.setCustomSpacing(6, after: dividerView)

        titleLabel.attributedText = NSAttributedString(
            string: "ELDERMERE",
            attributes: [
                .font: UIFont(name: "Georgia-Bold", size: 38) ?? UIFont.boldSystemFont(ofSize: 38),
                .foregroundColor: EldermereColors.goldBright,
                .kern: 5.3,
            ]
        )
        titleLabel.adjustsFontSizeToFitWidth = true
        titleLabel.minimumScaleFactor = 0.72
        titleLabel.applyDarkShadow(offsetY: 4, radius: 5, alpha: 0.9)
        headerStack.addArrangedSubview(titleLabel)
        headerStack.setCustomSpacing(6, after: titleLabel)

        let italicDescriptor = (UIFont(name: "Georgia-Italic", size: 14) ?? UIFont.italicSystemFont(ofSize: 14))
        taglineLabel.attributedText = NSAttributedString(
            string: "Four Realms. One Crown.",
            attributes: [
                .font: italicDescriptor,
                .foregroundColor: EldermereColors.inkSoft,
                .kern: 1.1,
            ]
        )
        taglineLabel.applyDarkShadow(offsetY: 2, radius: 3, alpha: 0.8)
        headerStack.addArrangedSubview(taglineLabel)

        footerStack.axis = .vertical
        footerStack.alignment = .center
        footerStack.spacing = 12
        footerStack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(footerStack)

        tipLabel.font = UIFont.systemFont(ofSize: 14, weight: .medium)
        tipLabel.textColor = EldermereColors.tipText
        tipLabel.textAlignment = .center
        tipLabel.numberOfLines = 2
        tipLabel.text = Self.loadingTips[0]
        tipLabel.applyDarkShadow(offsetY: 2, radius: 4, alpha: 0.95)
        footerStack.addArrangedSubview(tipLabel)

        progressBar.translatesAutoresizingMaskIntoConstraints = false
        footerStack.addArrangedSubview(progressBar)

        let headerTop = headerStack.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor, constant: 44)
        let dividerWidth = dividerView.widthAnchor.constraint(equalToConstant: 96)
        let footerBottom = footerStack.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor, constant: -34)
        let progressPortraitWidth = progressBar.widthAnchor.constraint(equalTo: footerStack.widthAnchor)
        let progressLandscapeWidth = progressBar.widthAnchor.constraint(lessThanOrEqualToConstant: 460)
        progressLandscapeWidth.priority = .required
        let progressLandscapeIdealWidth = progressBar.widthAnchor.constraint(equalToConstant: 460)
        progressLandscapeIdealWidth.priority = .defaultHigh

        headerTopConstraint = headerTop
        dividerWidthConstraint = dividerWidth
        footerBottomConstraint = footerBottom
        progressPortraitWidthConstraint = progressPortraitWidth
        progressLandscapeWidthConstraint = progressLandscapeWidth
        progressLandscapeIdealWidthConstraint = progressLandscapeIdealWidth

        NSLayoutConstraint.activate([
            backgroundImageView.topAnchor.constraint(equalTo: topAnchor),
            backgroundImageView.leadingAnchor.constraint(equalTo: leadingAnchor),
            backgroundImageView.trailingAnchor.constraint(equalTo: trailingAnchor),
            backgroundImageView.bottomAnchor.constraint(equalTo: bottomAnchor),

            headerTop,
            headerStack.leadingAnchor.constraint(greaterThanOrEqualTo: safeAreaLayoutGuide.leadingAnchor, constant: 24),
            headerStack.trailingAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.trailingAnchor, constant: -24),
            headerStack.centerXAnchor.constraint(equalTo: centerXAnchor),

            dividerWidth,
            dividerView.heightAnchor.constraint(equalToConstant: 1.5),

            footerBottom,
            footerStack.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor, constant: 36),
            footerStack.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -36),

            progressBar.heightAnchor.constraint(equalToConstant: 7),
            progressPortraitWidth,
        ])
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let isLandscape = bounds.width > bounds.height
        let topScrimHeight: CGFloat = isLandscape ? 196 : 260
        let bottomScrimHeight: CGFloat = isLandscape ? 164 : 220

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        topScrimLayer.frame = CGRect(x: 0, y: 0, width: bounds.width, height: topScrimHeight)
        bottomScrimLayer.frame = CGRect(
            x: 0,
            y: bounds.height - bottomScrimHeight,
            width: bounds.width,
            height: bottomScrimHeight
        )
        CATransaction.commit()

        if lastIsLandscape != isLandscape || backgroundImageView.image == nil {
            lastIsLandscape = isLandscape
            let imageName = isLandscape ? "SplashLoadingLandscape" : "SplashLoadingPortrait"
            if let img = UIImage(named: imageName) {
                backgroundImageView.image = img
            }
            headerTopConstraint?.constant = isLandscape ? 24 : 44
            dividerWidthConstraint?.constant = isLandscape ? 112 : 96
            footerBottomConstraint?.constant = isLandscape ? -24 : -34
            footerStack.spacing = isLandscape ? 10 : 12

            if isLandscape {
                progressPortraitWidthConstraint?.isActive = false
                progressLandscapeWidthConstraint?.isActive = true
                progressLandscapeIdealWidthConstraint?.isActive = true
            } else {
                progressLandscapeIdealWidthConstraint?.isActive = false
                progressLandscapeWidthConstraint?.isActive = false
                progressPortraitWidthConstraint?.isActive = true
            }
        }
    }

    func startBootAnimation() {
        isDismissed = false
        isHidden = false
        alpha = 1.0
        transform = .identity
        isUserInteractionEnabled = true
        if backgroundImageView.image == nil {
            lastIsLandscape = nil
            setNeedsLayout()
        }

        tipIndex = 0
        tipLabel.layer.removeAllAnimations()
        tipLabel.alpha = 1.0
        tipLabel.text = Self.loadingTips[0]
        scheduleTipTimer()

        progressBar.setProgressImmediate(0.12)
        progressBar.animateProgress(
            to: 0.88,
            duration: Double(SplashDismissPolicy.minSplashDisplayMs) / 1000.0
        )
    }

    func completeProgress(duration: TimeInterval) {
        guard !isDismissed else { return }
        progressBar.animateProgress(to: 1.0, duration: max(0.22, duration))
    }

    func pauseAnimations() {
        guard !isDismissed, !isHidden else { return }
        tipTimer?.invalidate()
        tipTimer = nil
        tipLabel.layer.removeAllAnimations()
        tipLabel.alpha = 1.0
        progressBar.pauseAnimations()
    }

    func resumeAnimations() {
        guard !isDismissed, !isHidden else { return }
        if tipTimer == nil {
            scheduleTipTimer()
        }
        progressBar.resumeAnimationsIfNeeded()
    }

    func dismiss(onStartFadeOut: (() -> Void)? = nil, completion: (() -> Void)? = nil) {
        guard !isDismissed else { return }
        isDismissed = true
        tipTimer?.invalidate()
        tipTimer = nil
        tipLabel.layer.removeAllAnimations()
        progressBar.setProgressImmediate(1.0)
        isUserInteractionEnabled = false

        onStartFadeOut?()

        guard !isHidden, window != nil else {
            finishDismissCleanup()
            completion?()
            return
        }

        UIView.animate(
            withDuration: SplashDismissPolicy.fadeOutDurationSec,
            delay: 0,
            options: [.curveEaseOut, .beginFromCurrentState]
        ) {
            self.alpha = 0
            self.transform = CGAffineTransform(scaleX: 1.03, y: 1.03)
        } completion: { _ in
            guard self.isDismissed else { return }
            self.finishDismissCleanup()
            completion?()
        }
    }

    func stopTimersAndAnimations() {
        tipTimer?.invalidate()
        tipTimer = nil
        tipLabel.layer.removeAllAnimations()
        progressBar.stopAnimations()
        layer.removeAllAnimations()
    }

    private func scheduleTipTimer() {
        tipTimer?.invalidate()
        tipTimer = Timer.scheduledTimer(withTimeInterval: Self.tipCycleIntervalSec, repeats: true) { [weak self] _ in
            self?.advanceTip()
        }
    }

    private func finishDismissCleanup() {
        stopTimersAndAnimations()
        isHidden = true
        transform = .identity
        backgroundImageView.image = nil
        lastIsLandscape = nil
        removeFromSuperview()
    }

    private func advanceTip() {
        guard !isDismissed, !Self.loadingTips.isEmpty else { return }
        tipIndex = (tipIndex + 1) % Self.loadingTips.count
        let nextTip = Self.loadingTips[tipIndex]
        UIView.animate(withDuration: 0.10, animations: {
            self.tipLabel.alpha = 0.55
        }) { _ in
            guard !self.isDismissed else { return }
            self.tipLabel.text = nextTip
            UIView.animate(withDuration: 0.14) {
                self.tipLabel.alpha = 1.0
            }
        }
    }
}

private final class GoldDividerView: UIView {
    private let gradientLayer = CAGradientLayer()

    override init(frame: CGRect) {
        super.init(frame: frame)
        gradientLayer.colors = [
            EldermereColors.gold.withAlphaComponent(0.0).cgColor,
            UIColor(red: 245 / 255, green: 215 / 255, blue: 127 / 255, alpha: 1.0).cgColor,
            EldermereColors.gold.withAlphaComponent(0.0).cgColor,
        ]
        gradientLayer.startPoint = CGPoint(x: 0, y: 0.5)
        gradientLayer.endPoint = CGPoint(x: 1, y: 0.5)
        layer.addSublayer(gradientLayer)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        gradientLayer.frame = bounds
        CATransaction.commit()
    }
}

private final class GoldProgressBarView: UIView {
    private let fillClipView = UIView()
    private let fillGradient = CAGradientLayer()

    private var displayLink: CADisplayLink?
    private var currentProgress: CGFloat = 0.12
    private var startProgress: CGFloat = 0.12
    private var targetProgress: CGFloat = 0.12
    private var animationStartTime: CFTimeInterval = 0
    private var animationDuration: CFTimeInterval = 0
    private var pausedRemainingDuration: CFTimeInterval = 0

    var hasActiveDisplayLink: Bool {
        displayLink != nil
    }

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = EldermereColors.progressTrack
        layer.borderWidth = 1.0
        layer.borderColor = EldermereColors.progressStroke.cgColor
        clipsToBounds = true

        fillClipView.clipsToBounds = true
        addSubview(fillClipView)

        fillGradient.colors = [
            EldermereColors.goldDeep.cgColor,
            EldermereColors.gold.cgColor,
            EldermereColors.goldBright.cgColor,
        ]
        fillGradient.startPoint = CGPoint(x: 0, y: 0.5)
        fillGradient.endPoint = CGPoint(x: 1, y: 0.5)
        fillClipView.layer.addSublayer(fillGradient)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    deinit {
        displayLink?.invalidate()
    }

    override func willMove(toWindow newWindow: UIWindow?) {
        super.willMove(toWindow: newWindow)
        if newWindow == nil {
            stopAnimations()
        }
    }

    func setProgressImmediate(_ value: CGFloat) {
        stopAnimations()
        pausedRemainingDuration = 0
        currentProgress = min(1, max(0, value))
        targetProgress = currentProgress
        setNeedsLayout()
    }

    func animateProgress(to value: CGFloat, duration: TimeInterval) {
        let clamped = min(1, max(0, value))
        if duration <= 0.01 {
            setProgressImmediate(clamped)
            return
        }
        stopAnimations()
        pausedRemainingDuration = 0
        startProgress = currentProgress
        targetProgress = clamped
        animationStartTime = CACurrentMediaTime()
        animationDuration = duration

        let proxy = WeakDisplayLinkTarget { [weak self] in
            self?.handleDisplayLink()
        }
        let link = CADisplayLink(target: proxy, selector: #selector(WeakDisplayLinkTarget.tick))
        link.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
        link.add(to: .main, forMode: .common)
        displayLink = link
    }

    func pauseAnimations() {
        guard displayLink != nil else { return }
        let elapsed = CACurrentMediaTime() - animationStartTime
        pausedRemainingDuration = max(0, animationDuration - elapsed)
        stopAnimations()
    }

    func resumeAnimationsIfNeeded() {
        guard displayLink == nil, pausedRemainingDuration > 0.01, targetProgress > currentProgress else {
            return
        }
        animateProgress(to: targetProgress, duration: pausedRemainingDuration)
    }

    func stopAnimations() {
        displayLink?.invalidate()
        displayLink = nil
    }

    private func handleDisplayLink() {
        let elapsed = CACurrentMediaTime() - animationStartTime
        let rawT = min(1.0, max(0.0, elapsed / max(0.001, animationDuration)))
        // Decelerate easing matching Android DecelerateInterpolator(1.6f)
        let eased = 1.0 - pow(1.0 - rawT, 3.2)
        currentProgress = startProgress + (targetProgress - startProgress) * CGFloat(eased)
        setNeedsLayout()
        if rawT >= 1.0 {
            pausedRemainingDuration = 0
            stopAnimations()
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let cornerRadius = bounds.height * 0.5
        layer.cornerRadius = cornerRadius
        fillClipView.layer.cornerRadius = cornerRadius
        fillClipView.frame = CGRect(
            x: 0,
            y: 0,
            width: bounds.width * currentProgress,
            height: bounds.height
        )

        CATransaction.begin()
        CATransaction.setDisableActions(true)
        fillGradient.frame = CGRect(x: 0, y: 0, width: bounds.width, height: bounds.height)
        CATransaction.commit()
    }
}

private final class WeakDisplayLinkTarget: NSObject {
    private let callback: () -> Void

    init(callback: @escaping () -> Void) {
        self.callback = callback
    }

    @objc func tick() {
        callback()
    }
}

private extension UILabel {
    func applyDarkShadow(offsetY: CGFloat, radius: CGFloat, alpha: Float) {
        layer.shadowColor = UIColor(red: 3 / 255, green: 6 / 255, blue: 14 / 255, alpha: 1).cgColor
        layer.shadowOffset = CGSize(width: 0, height: offsetY)
        layer.shadowRadius = radius
        layer.shadowOpacity = alpha
        layer.masksToBounds = false
    }
}
