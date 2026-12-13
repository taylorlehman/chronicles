@testable import Eldermere
import XCTest

final class WebBridgeSupportTests: XCTestCase {
    func testSafeAreaInsetsFormatsPointsAndCssScript() {
        let insets = SafeAreaInsets.clamped(top: 59, bottom: 34, left: 0, right: 16.5)
        XCTAssertEqual(insets.top, 59, accuracy: 0.001)
        XCTAssertEqual(insets.bottom, 34, accuracy: 0.001)
        XCTAssertEqual(insets.left, 0, accuracy: 0.001)
        XCTAssertEqual(insets.right, 16.5, accuracy: 0.001)

        let script = insets.toCssInjectionScript()
        XCTAssertTrue(script.contains("'--safe-top','59.00px'"))
        XCTAssertTrue(script.contains("'--safe-bottom','34.00px'"))
        XCTAssertTrue(script.contains("'--safe-left','0.00px'"))
        XCTAssertTrue(script.contains("'--safe-right','16.50px'"))
    }

    func testSafeAreaInsetsClampsNegativeAndNonFiniteValues() {
        let insets = SafeAreaInsets.clamped(
            top: -12,
            bottom: 20,
            left: .nan,
            right: .infinity
        )
        XCTAssertEqual(insets.top, 0, accuracy: 0.001)
        XCTAssertEqual(insets.bottom, 20, accuracy: 0.001)
        XCTAssertEqual(insets.left, 0, accuracy: 0.001)
        XCTAssertEqual(insets.right, 0, accuracy: 0.001)
    }

    func testHapticStyleParsesKnownAndUnknownWireValues() {
        XCTAssertEqual(HapticStyle.fromWireValue("tap"), .tap)
        XCTAssertEqual(HapticStyle.fromWireValue("SELECT"), .select)
        XCTAssertEqual(HapticStyle.fromWireValue(" combat "), .combat)
        XCTAssertEqual(HapticStyle.fromWireValue("capture"), .capture)
        XCTAssertEqual(HapticStyle.fromWireValue("victory"), .victory)
        XCTAssertEqual(HapticStyle.fromWireValue(nil), .tap)
        XCTAssertEqual(HapticStyle.fromWireValue("unknown"), .tap)
    }

    func testWebOriginPolicyAllowsOnlyBundledAssetsAndHttpsFonts() {
        XCTAssertTrue(WebOriginPolicy.isAppAssetURL(URL(string: "eldermere://app/index.html")))
        XCTAssertTrue(WebOriginPolicy.isAppAssetURL(URL(string: "ELDERMERE://APP/assets/main.js")))
        XCTAssertFalse(WebOriginPolicy.isAppAssetURL(URL(string: "https://appassets.androidplatform.net/assets/www/index.html")))
        XCTAssertFalse(WebOriginPolicy.isAppAssetURL(URL(string: "http://app/index.html")))
        XCTAssertFalse(WebOriginPolicy.isAppAssetURL(URL(string: "file:///index.html")))
        XCTAssertFalse(WebOriginPolicy.isAppAssetURL(URL(string: "eldermere://other/index.html")))

        XCTAssertTrue(WebOriginPolicy.isAllowedSubresourceURL(URL(string: "eldermere://app/assets/font.woff2")))
        XCTAssertTrue(WebOriginPolicy.isAllowedSubresourceURL(URL(string: "https://fonts.googleapis.com/css2")))
        XCTAssertTrue(WebOriginPolicy.isAllowedSubresourceURL(URL(string: "https://fonts.gstatic.com/s/font.woff2")))
        XCTAssertFalse(WebOriginPolicy.isAllowedSubresourceURL(URL(string: "http://fonts.googleapis.com/css2")))
        XCTAssertFalse(WebOriginPolicy.isAllowedSubresourceURL(URL(string: "https://evil.example/payload.js")))
    }

    func testSplashDismissPolicyEnforcesMinimumDisplayDuration() {
        XCTAssertEqual(SplashDismissPolicy.remainingDelayMs(launchElapsedMs: 1000, nowElapsedMs: 1000), 1500)
        XCTAssertEqual(SplashDismissPolicy.remainingDelayMs(launchElapsedMs: 1000, nowElapsedMs: 1600), 900)
        XCTAssertEqual(SplashDismissPolicy.remainingDelayMs(launchElapsedMs: 1000, nowElapsedMs: 3000), 0)
    }

    func testBridgeUserScriptInjectsFirstRunFlagAndClass() {
        let firstRunScript = EldermereBridgeScript.makeUserScriptSource(isFirstRun: true)
        XCTAssertTrue(firstRunScript.contains("classList.add('ios-webview')"))
        XCTAssertTrue(firstRunScript.contains("window.EldermereIOS"))
        XCTAssertTrue(firstRunScript.contains("openExternalUrl"))
        XCTAssertTrue(firstRunScript.contains("return true;"))

        let repeatScript = EldermereBridgeScript.makeUserScriptSource(isFirstRun: false)
        XCTAssertTrue(repeatScript.contains("return false;"))
        XCTAssertFalse(repeatScript.contains("return true;"))
    }

    func testExternalURLPolicyValidatesSchemesAndProvidesMailtoFallback() {
        let privacyURL = URL(string: "https://www.taylorlehman.com/chronicles/privacy/")!
        let supportMailtoURL = URL(string: "mailto:taylor@tl-labs.com?subject=Chronicles%20of%20Eldermere%20Support")!

        XCTAssertTrue(ExternalURLPolicy.isAllowedExternalURL(privacyURL))
        XCTAssertTrue(ExternalURLPolicy.isAllowedExternalURL(supportMailtoURL))
        XCTAssertEqual(ExternalURLPolicy.parseExternalURL(from: "  \(privacyURL.absoluteString)  "), privacyURL)
        XCTAssertEqual(ExternalURLPolicy.parseExternalURL(from: supportMailtoURL.absoluteString), supportMailtoURL)

        // Bundled app scheme and unsafe/malformed schemes are rejected
        XCTAssertFalse(ExternalURLPolicy.isAllowedExternalURL(URL(string: "eldermere://app/index.html")))
        XCTAssertFalse(ExternalURLPolicy.isAllowedExternalURL(URL(string: "http://www.taylorlehman.com/chronicles/privacy/")))
        XCTAssertFalse(ExternalURLPolicy.isAllowedExternalURL(URL(string: "file:///index.html")))
        XCTAssertFalse(ExternalURLPolicy.isAllowedExternalURL(URL(string: "javascript:alert(1)")))
        XCTAssertFalse(ExternalURLPolicy.isAllowedExternalURL(URL(string: "mailto:")))
        XCTAssertFalse(ExternalURLPolicy.isAllowedExternalURL(URL(string: "mailto:invalid")))
        XCTAssertNil(ExternalURLPolicy.parseExternalURL(from: nil))
        XCTAssertNil(ExternalURLPolicy.parseExternalURL(from: "   "))
        XCTAssertNil(ExternalURLPolicy.parseExternalURL(from: "eldermere://app/index.html"))

        // Mailto fallback resolves to web support URL; https has no fallback
        XCTAssertEqual(
            ExternalURLPolicy.fallbackURL(for: supportMailtoURL)?.absoluteString,
            "https://www.taylorlehman.com/chronicles/support/"
        )
        XCTAssertNil(ExternalURLPolicy.fallbackURL(for: privacyURL))
    }

    func testAppActiveScriptPrefersSetAppActiveWithLegacyPausedFallback() {
        let activeScript = EldermereBridgeScript.makeAppActiveScript(isActive: true)
        XCTAssertTrue(activeScript.contains("window.__eldermereSetAppActive(true)"))
        XCTAssertTrue(activeScript.contains("window.__eldermereSetPaused(false)"))

        let inactiveScript = EldermereBridgeScript.makeAppActiveScript(isActive: false)
        XCTAssertTrue(inactiveScript.contains("window.__eldermereSetAppActive(false)"))
        XCTAssertTrue(inactiveScript.contains("window.__eldermereSetPaused(true)"))

        XCTAssertTrue(EldermereBridgeScript.sizzleFinishedScript.contains("window.__eldermereOnSizzleFinished()"))
    }

    func testWebViewActivityPolicySuspendsWhenInactiveOrObscured() {
        // Before onGameReady while app active: stays active so boot RAFs can fire onGameReady
        XCTAssertTrue(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: true,
            isPageLoaded: true,
            hasReceivedGameReady: false,
            isOverlayDismissed: false,
            isSizzleOverlayActive: false
        )))

        // Backgrounded before onGameReady: paused immediately
        XCTAssertFalse(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: false,
            isPageLoaded: true,
            hasReceivedGameReady: false,
            isOverlayDismissed: false,
            isSizzleOverlayActive: false
        )))

        // After onGameReady while Loading overlay still covers WebView: paused
        XCTAssertFalse(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: true,
            isPageLoaded: true,
            hasReceivedGameReady: true,
            isOverlayDismissed: false,
            isSizzleOverlayActive: false
        )))

        // Loading dismissed on repeat launch (no sizzle): active
        XCTAssertTrue(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: true,
            isPageLoaded: true,
            hasReceivedGameReady: true,
            isOverlayDismissed: true,
            isSizzleOverlayActive: false
        )))

        // Loading dismissed into Sizzle video: stays paused until Sizzle ends
        XCTAssertFalse(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: true,
            isPageLoaded: true,
            hasReceivedGameReady: true,
            isOverlayDismissed: true,
            isSizzleOverlayActive: true
        )))

        // Returning to foreground while Sizzle is still active: must stay paused
        XCTAssertFalse(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: true,
            isPageLoaded: true,
            hasReceivedGameReady: true,
            isOverlayDismissed: true,
            isSizzleOverlayActive: true
        )))

        // Backgrounded during gameplay: paused
        XCTAssertFalse(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: false,
            isPageLoaded: true,
            hasReceivedGameReady: true,
            isOverlayDismissed: true,
            isSizzleOverlayActive: false
        )))

        // Before page load: never evaluates JS
        XCTAssertFalse(WebViewActivityPolicy.shouldWebViewBeActive(WebViewActivityInput(
            isAppActive: true,
            isPageLoaded: false,
            hasReceivedGameReady: false,
            isOverlayDismissed: true,
            isSizzleOverlayActive: false
        )))

        XCTAssertFalse(WebViewActivityPolicy.shouldPauseDuringRemainingSplash(
            remainingDelayMs: 0,
            shouldPrepareSizzle: false,
            isSizzleOverlayActive: false
        ))
        XCTAssertTrue(WebViewActivityPolicy.shouldPauseDuringRemainingSplash(
            remainingDelayMs: 400,
            shouldPrepareSizzle: false,
            isSizzleOverlayActive: false
        ))
        XCTAssertTrue(WebViewActivityPolicy.shouldPauseDuringRemainingSplash(
            remainingDelayMs: 0,
            shouldPrepareSizzle: true,
            isSizzleOverlayActive: false
        ))
    }
}
