import Foundation
import UIKit

import Foundation
import UIKit

/// Fires tactile feedback on demand without keeping the Taptic Engine continuously prepared.
@MainActor
final class HapticEngine {
    private var lightImpact: UIImpactFeedbackGenerator?
    private var heavyImpact: UIImpactFeedbackGenerator?
    private var selectionFeedback: UISelectionFeedbackGenerator?
    private var notificationFeedback: UINotificationFeedbackGenerator?
    private var pendingVictoryWorkItem: DispatchWorkItem?

    deinit {
        pendingVictoryWorkItem?.cancel()
    }

    var activeGeneratorCount: Int {
        [lightImpact, heavyImpact, selectionFeedback, notificationFeedback]
            .compactMap { $0 }
            .count
    }

    var hasPendingVictoryWork: Bool {
        pendingVictoryWorkItem != nil
    }

    /// Releases cached feedback generators and pending delayed impacts when leaving the foreground
    /// so UIKit does not retain prepared Taptic Engine state while backgrounded or idle.
    func releaseGenerators() {
        pendingVictoryWorkItem?.cancel()
        pendingVictoryWorkItem = nil
        lightImpact = nil
        heavyImpact = nil
        selectionFeedback = nil
        notificationFeedback = nil
    }

    func trigger(_ style: HapticStyle) {
        switch style {
        case .tap:
            let generator = lightImpact ?? UIImpactFeedbackGenerator(style: .light)
            lightImpact = generator
            generator.impactOccurred(intensity: 0.7)
        case .select:
            let generator = selectionFeedback ?? UISelectionFeedbackGenerator()
            selectionFeedback = generator
            generator.selectionChanged()
        case .combat:
            let generator = heavyImpact ?? UIImpactFeedbackGenerator(style: .heavy)
            heavyImpact = generator
            generator.impactOccurred()
        case .capture:
            let generator = notificationFeedback ?? UINotificationFeedbackGenerator()
            notificationFeedback = generator
            generator.notificationOccurred(.success)
        case .victory:
            pendingVictoryWorkItem?.cancel()
            let noteGenerator = notificationFeedback ?? UINotificationFeedbackGenerator()
            notificationFeedback = noteGenerator
            noteGenerator.notificationOccurred(.success)

            let followUpGenerator = heavyImpact ?? UIImpactFeedbackGenerator(style: .heavy)
            heavyImpact = followUpGenerator
            followUpGenerator.prepare()

            let work = DispatchWorkItem { [weak self] in
                guard let self else { return }
                self.pendingVictoryWorkItem = nil
                self.heavyImpact?.impactOccurred()
            }
            pendingVictoryWorkItem = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.11, execute: work)
        }
    }
}
