import UIKit

enum EldermereColors {
    static let splashBg = UIColor(hex: 0x07112B)
    static let bgDark = UIColor(hex: 0x0B1221)
    static let surfaceDark = UIColor(hex: 0x131D33)
    static let gold = UIColor(hex: 0xE8C168)
    static let goldBright = UIColor(hex: 0xFBE8A6)
    static let goldDeep = UIColor(hex: 0xA8792A)
    static let goldMuted = UIColor(hex: 0xD8C28B)
    static let inkLight = UIColor(hex: 0xEEF3FA)
    static let tipText = UIColor(hex: 0xF6ECD2)
    static let inkSoft = UIColor(hex: 0xCAD7EB)
    static let progressTrack = UIColor(hex: 0x09101E, alpha: 0.54)
    static let progressStroke = UIColor(hex: 0xE8C168, alpha: 0.40)
    static let sizzlePillBg = UIColor(hex: 0x0F1930, alpha: 0.72)
    static let sizzlePillStroke = UIColor(hex: 0xE8C168, alpha: 0.60)
    static let stateClearedBackdrop = UIColor(hex: 0x080F1E, alpha: 0.70)
}

private extension UIColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1.0) {
        let r = CGFloat((hex >> 16) & 0xFF) / 255.0
        let g = CGFloat((hex >> 8) & 0xFF) / 255.0
        let b = CGFloat(hex & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b, alpha: alpha)
    }
}
