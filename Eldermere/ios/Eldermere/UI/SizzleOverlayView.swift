import AVFoundation
import UIKit

final class SizzleOverlayView: UIView {
    var onSkipTap: (() -> Void)?
    var onMuteTap: (() -> Void)?

    private let playerHostView = UIView()
    private var playerLayer: AVPlayerLayer?
    private let topScrimLayer = CAGradientLayer()
    private let controlsStack = UIStackView()
    private let muteButton = UIButton(type: .system)
    private let skipButton = UIButton(type: .system)

    private var videoSize: CGSize = .zero

    var hasAttachedPlayerLayer: Bool {
        playerLayer != nil
    }

    var hasAttachedPlayer: Bool {
        playerLayer?.player != nil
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
        tearDownPlayerLayer()
    }

    private func setupView() {
        backgroundColor = EldermereColors.bgDark
        isHidden = true
        alpha = 1.0
        clipsToBounds = true

        playerHostView.backgroundColor = EldermereColors.bgDark
        playerHostView.translatesAutoresizingMaskIntoConstraints = false
        addSubview(playerHostView)

        topScrimLayer.colors = [
            UIColor(red: 8 / 255, green: 14 / 255, blue: 27 / 255, alpha: 0.48).cgColor,
            UIColor(red: 11 / 255, green: 18 / 255, blue: 33 / 255, alpha: 0.24).cgColor,
            UIColor(red: 11 / 255, green: 18 / 255, blue: 33 / 255, alpha: 0.0).cgColor,
        ]
        topScrimLayer.locations = [0.0, 0.5, 1.0]
        layer.addSublayer(topScrimLayer)

        controlsStack.axis = .horizontal
        controlsStack.alignment = .center
        controlsStack.spacing = 10
        controlsStack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(controlsStack)

        configurePillStyle(muteButton, cornerRadius: 20)
        muteButton.tintColor = EldermereColors.goldBright
        muteButton.addTarget(self, action: #selector(handleMutePressed), for: .touchUpInside)
        updateMuteState(isMuted: false)
        controlsStack.addArrangedSubview(muteButton)

        configurePillStyle(skipButton, cornerRadius: 20)
        var skipConfig = UIButton.Configuration.plain()
        skipConfig.contentInsets = NSDirectionalEdgeInsets(top: 0, leading: 18, bottom: 0, trailing: 18)
        skipConfig.attributedTitle = AttributedString(
            "SKIP",
            attributes: AttributeContainer([
                .font: UIFont.systemFont(ofSize: 13, weight: .semibold),
                .foregroundColor: EldermereColors.goldBright,
                .kern: 1.04,
            ])
        )
        skipButton.configuration = skipConfig
        skipButton.accessibilityLabel = "Skip intro video"
        skipButton.addTarget(self, action: #selector(handleSkipPressed), for: .touchUpInside)
        controlsStack.addArrangedSubview(skipButton)

        NSLayoutConstraint.activate([
            playerHostView.topAnchor.constraint(equalTo: topAnchor),
            playerHostView.leadingAnchor.constraint(equalTo: leadingAnchor),
            playerHostView.trailingAnchor.constraint(equalTo: trailingAnchor),
            playerHostView.bottomAnchor.constraint(equalTo: bottomAnchor),

            controlsStack.topAnchor.constraint(equalTo: safeAreaLayoutGuide.topAnchor, constant: 14),
            controlsStack.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -16),

            muteButton.widthAnchor.constraint(equalToConstant: 40),
            muteButton.heightAnchor.constraint(equalToConstant: 40),

            skipButton.heightAnchor.constraint(equalToConstant: 40),
            skipButton.widthAnchor.constraint(greaterThanOrEqualToConstant: 76),
        ])
    }

    private func configurePillStyle(_ button: UIButton, cornerRadius: CGFloat) {
        button.backgroundColor = EldermereColors.sizzlePillBg
        button.layer.cornerRadius = cornerRadius
        button.layer.borderWidth = 1.0
        button.layer.borderColor = EldermereColors.sizzlePillStroke.cgColor
        button.clipsToBounds = true
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let isLandscape = bounds.width > bounds.height
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        topScrimLayer.frame = CGRect(x: 0, y: 0, width: bounds.width, height: isLandscape ? 96 : 112)
        playerLayer?.frame = playerHostView.bounds
        CATransaction.commit()
        applyVideoGravity()
    }

    func prepareForFirstRun() {
        layer.removeAllAnimations()
        isHidden = false
        alpha = 1.0
        isUserInteractionEnabled = true
        skipButton.isEnabled = true
        muteButton.isEnabled = true
        updateMuteState(isMuted: false)
    }

    func attachPlayer(_ player: AVPlayer?, videoSize: CGSize) {
        self.videoSize = videoSize
        guard let player else {
            tearDownPlayerLayer()
            return
        }
        let targetLayer: AVPlayerLayer
        if let existing = playerLayer {
            targetLayer = existing
        } else {
            let created = AVPlayerLayer()
            created.frame = playerHostView.bounds
            playerHostView.layer.addSublayer(created)
            playerLayer = created
            targetLayer = created
        }
        targetLayer.player = player
        applyVideoGravity()
    }

    func tearDownPlayerLayer() {
        if let existing = playerLayer {
            existing.player = nil
            existing.removeFromSuperlayer()
            playerLayer = nil
        }
        videoSize = .zero
    }

    func updateVideoSize(_ size: CGSize) {
        self.videoSize = size
        applyVideoGravity()
    }

    func updateMuteState(isMuted: Bool) {
        let symbolName = isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill"
        let config = UIImage.SymbolConfiguration(pointSize: 15, weight: .semibold)
        muteButton.setImage(UIImage(systemName: symbolName, withConfiguration: config), for: .normal)
        muteButton.accessibilityLabel = isMuted ? "Unmute intro video" : "Mute intro video"
    }

    func dismissAnimated(shouldFade: Bool, completion: @escaping () -> Void) {
        layer.removeAllAnimations()
        isUserInteractionEnabled = false
        skipButton.isEnabled = false
        muteButton.isEnabled = false

        guard shouldFade && !isHidden && window != nil else {
            isHidden = true
            alpha = 1.0
            tearDownPlayerLayer()
            removeFromSuperview()
            completion()
            return
        }

        UIView.animate(
            withDuration: SizzleIntroStateMachine.fadeOutDurationSec,
            delay: 0,
            options: [.curveEaseOut, .beginFromCurrentState]
        ) {
            self.alpha = 0
        } completion: { _ in
            self.isHidden = true
            self.alpha = 1.0
            self.tearDownPlayerLayer()
            self.removeFromSuperview()
            completion()
        }
    }

    private func applyVideoGravity() {
        guard let playerLayer else { return }
        let mode = SizzleVideoGravityPolicy.selectScalingMode(
            viewWidth: Double(bounds.width),
            viewHeight: Double(bounds.height),
            videoWidth: Double(videoSize.width),
            videoHeight: Double(videoSize.height)
        )
        playerLayer.videoGravity = mode == .aspectFill ? .resizeAspectFill : .resizeAspect
    }

    @objc private func handleMutePressed() {
        onMuteTap?()
    }

    @objc private func handleSkipPressed() {
        onSkipTap?()
    }
}
