import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private weak var rootViewController: EldermereViewController?

    func scene(
        _ scene: UIScene,
        willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let controller = EldermereViewController()
        let window = UIWindow(windowScene: windowScene)
        window.backgroundColor = EldermereColors.bgDark
        window.rootViewController = controller
        window.makeKeyAndVisible()
        self.window = window
        self.rootViewController = controller
    }

    func sceneWillResignActive(_ scene: UIScene) {
        rootViewController?.handleAppWillResignActive()
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        rootViewController?.handleAppDidEnterBackground()
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        rootViewController?.handleAppDidBecomeActive()
    }
}
