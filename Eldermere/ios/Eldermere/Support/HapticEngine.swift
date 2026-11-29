import Foundation
import UIKit

@MainActor
final class HapticEngine {
    private let lightImpact = UIImpactFeedbackGenerator(style: .light)
    private let heavyImpact = UIImpactFeedbackGenerator(style: .heavy)
    private let selectionFeedback = UISelectionFeedbackGenerator()
    private let notificationFeedback = UINotificationFeedbackGenerator()

    init() {
        prepare()
    }

    func prepare() {
        lightImpact.prepare()
        heavyImpact.prepare()
        selectionFeedback.prepare()
        notificationFeedback.prepare()
    }

    func trigger(_ style: HapticStyle) {
        switch style {
        case .tap:
            lightImpact.impactOccurred(intensity: 0.7)
            lightImpact.prepare()
        case .select:
            selectionFeedback.selectionChanged()
            selectionFeedback.prepare()
        case .combat:
            heavyImpact.impactOccurred()
            heavyImpact.prepare()
        case .capture:
            notificationFeedback.notificationOccurred(.success)
            notificationFeedback.prepare()
        case .victory:
            notificationFeedback.notificationOccurred(.success)
            notificationFeedback.prepare()
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.11) { [weak self] in
                self?.heavyImpact.impactOccurred()
                self?.heavyImpact.prepare()
            }
        }
    }
}
