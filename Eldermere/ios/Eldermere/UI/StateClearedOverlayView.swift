import UIKit

final class StateClearedOverlayView: UIView {
    private static let fadeInSec: TimeInterval = 0.20
    private static let holdSec: TimeInterval = 0.90
    private static let fadeOutSec: TimeInterval = 1.60

    private let pillContainer = UIView()
    private let messageLabel = UILabel()
    private var holdWorkItem: DispatchWorkItem?

    override init(frame: CGRect) {
        super.init(frame: frame)
        setupView()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    deinit {
        holdWorkItem?.cancel()
    }

    private func setupView() {
        backgroundColor = EldermereColors.stateClearedBackdrop
        isHidden = true
        alpha = 0
        isUserInteractionEnabled = true

        pillContainer.backgroundColor = EldermereColors.sizzlePillBg
        pillContainer.layer.cornerRadius = 28
        pillContainer.layer.borderWidth = 1.0
        pillContainer.layer.borderColor = EldermereColors.sizzlePillStroke.cgColor
        pillContainer.translatesAutoresizingMaskIntoConstraints = false
        addSubview(pillContainer)

        messageLabel.attributedText = NSAttributedString(
            string: "State has been cleared",
            attributes: [
                .font: UIFont(name: "Georgia-Bold", size: 18) ?? UIFont.boldSystemFont(ofSize: 18),
                .foregroundColor: EldermereColors.goldBright,
                .kern: 1.08,
            ]
        )
        messageLabel.textAlignment = .center
        messageLabel.translatesAutoresizingMaskIntoConstraints = false
        pillContainer.addSubview(messageLabel)

        NSLayoutConstraint.activate([
            pillContainer.centerXAnchor.constraint(equalTo: centerXAnchor),
            pillContainer.centerYAnchor.constraint(equalTo: centerYAnchor),
            pillContainer.leadingAnchor.constraint(greaterThanOrEqualTo: safeAreaLayoutGuide.leadingAnchor, constant: 24),
            pillContainer.trailingAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.trailingAnchor, constant: -24),

            messageLabel.topAnchor.constraint(equalTo: pillContainer.topAnchor, constant: 16),
            messageLabel.bottomAnchor.constraint(equalTo: pillContainer.bottomAnchor, constant: -16),
            messageLabel.leadingAnchor.constraint(equalTo: pillContainer.leadingAnchor, constant: 28),
            messageLabel.trailingAnchor.constraint(equalTo: pillContainer.trailingAnchor, constant: -28),
        ])
    }

    func presentAndComplete(completion: @escaping () -> Void) {
        holdWorkItem?.cancel()
        layer.removeAllAnimations()
        alpha = 0
        isHidden = false

        UIView.animate(
            withDuration: Self.fadeInSec,
            delay: 0,
            options: [.curveEaseOut, .beginFromCurrentState]
        ) {
            self.alpha = 1.0
        } completion: { _ in
            let work = DispatchWorkItem { [weak self] in
                guard let self else { return }
                UIView.animate(
                    withDuration: Self.fadeOutSec,
                    delay: 0,
                    options: [.curveEaseOut, .beginFromCurrentState]
                ) {
                    self.alpha = 0
                } completion: { _ in
                    self.isHidden = true
                    completion()
                }
            }
            self.holdWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + Self.holdSec, execute: work)
        }
    }

    func reset() {
        holdWorkItem?.cancel()
        holdWorkItem = nil
        layer.removeAllAnimations()
        isHidden = true
        alpha = 0
    }
}
