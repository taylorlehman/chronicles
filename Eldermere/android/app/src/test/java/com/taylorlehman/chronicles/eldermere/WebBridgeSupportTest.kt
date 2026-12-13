package com.taylorlehman.chronicles.eldermere

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WebBridgeSupportTest {

    @Test
    fun safeAreaInsets_convertsPixelsToDpAndFormatsCssScript() {
        val insets = SafeAreaInsets.fromPixels(
            topPx = 108,
            bottomPx = 72,
            leftPx = 0,
            rightPx = 24,
            density = 3.0f,
        )
        assertEquals(36f, insets.topDp, 0.001f)
        assertEquals(24f, insets.bottomDp, 0.001f)
        assertEquals(0f, insets.leftDp, 0.001f)
        assertEquals(8f, insets.rightDp, 0.001f)

        val script = insets.toCssInjectionScript()
        assertTrue(script.contains("'--safe-top','36.00px'"))
        assertTrue(script.contains("'--safe-bottom','24.00px'"))
        assertTrue(script.contains("'--safe-left','0.00px'"))
        assertTrue(script.contains("'--safe-right','8.00px'"))
    }

    @Test
    fun safeAreaInsets_clampsNegativeValuesAndZeroDensity() {
        val insets = SafeAreaInsets.fromPixels(
            topPx = -10,
            bottomPx = 16,
            leftPx = 0,
            rightPx = 0,
            density = 0f,
        )
        assertEquals(0f, insets.topDp, 0.001f)
        assertEquals(16f, insets.bottomDp, 0.001f)
    }

    @Test
    fun hapticStyle_parsesKnownAndUnknownWireValues() {
        assertEquals(HapticStyle.TAP, HapticStyle.fromWireValue("tap"))
        assertEquals(HapticStyle.SELECT, HapticStyle.fromWireValue("SELECT"))
        assertEquals(HapticStyle.COMBAT, HapticStyle.fromWireValue(" combat "))
        assertEquals(HapticStyle.CAPTURE, HapticStyle.fromWireValue("capture"))
        assertEquals(HapticStyle.VICTORY, HapticStyle.fromWireValue("victory"))
        assertEquals(HapticStyle.TAP, HapticStyle.fromWireValue(null))
        assertEquals(HapticStyle.TAP, HapticStyle.fromWireValue("unknown"))
    }

    @Test
    fun webOriginPolicy_allowsOnlyBundledAssetsAndFontsOverHttps() {
        assertTrue(WebOriginPolicy.isAppAssetUrl("https", "appassets.androidplatform.net"))
        assertFalse(WebOriginPolicy.isAppAssetUrl("http", "appassets.androidplatform.net"))
        assertFalse(WebOriginPolicy.isAppAssetUrl("file", ""))
        assertFalse(WebOriginPolicy.isAppAssetUrl("https", "example.com"))

        assertTrue(WebOriginPolicy.isAllowedSubresourceUrl("https", "appassets.androidplatform.net"))
        assertTrue(WebOriginPolicy.isAllowedSubresourceUrl("https", "fonts.googleapis.com"))
        assertTrue(WebOriginPolicy.isAllowedSubresourceUrl("https", "fonts.gstatic.com"))
        assertFalse(WebOriginPolicy.isAllowedSubresourceUrl("http", "fonts.googleapis.com"))
        assertFalse(WebOriginPolicy.isAllowedSubresourceUrl("https", "evil.example"))
    }

    @Test
    fun splashDismissPolicy_enforcesMinimumDisplayDuration() {
        assertEquals(1500L, SplashDismissPolicy.remainingDelayMs(launchElapsedMs = 1000L, nowElapsedMs = 1000L))
        assertEquals(900L, SplashDismissPolicy.remainingDelayMs(launchElapsedMs = 1000L, nowElapsedMs = 1600L))
        assertEquals(0L, SplashDismissPolicy.remainingDelayMs(launchElapsedMs = 1000L, nowElapsedMs = 3000L))
    }

    @Test
    fun appActiveScript_prefersSetAppActiveWithLegacyPausedFallback() {
        val activeScript = WebViewActivityPolicy.makeAppActiveScript(isActive = true)
        assertTrue(activeScript.contains("window.__eldermereSetAppActive(true)"))
        assertTrue(activeScript.contains("window.__eldermereSetPaused(false)"))

        val inactiveScript = WebViewActivityPolicy.makeAppActiveScript(isActive = false)
        assertTrue(inactiveScript.contains("window.__eldermereSetAppActive(false)"))
        assertTrue(inactiveScript.contains("window.__eldermereSetPaused(true)"))

        assertTrue(WebViewActivityPolicy.SIZZLE_FINISHED_SCRIPT.contains("window.__eldermereOnSizzleFinished()"))
    }

    @Test
    fun webViewActivityPolicy_suspendsWhenPausedOrObscured() {
        // Before onGameReady while resumed: active so initial RAFs fire onGameReady
        assertTrue(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = true,
                    isPageLoaded = true,
                    hasReceivedGameReady = false,
                    isOverlayDismissed = false,
                    isSizzleOverlayActive = false,
                ),
            ),
        )

        // Paused/stopped before onGameReady: suspended immediately
        assertFalse(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = false,
                    isPageLoaded = true,
                    hasReceivedGameReady = false,
                    isOverlayDismissed = false,
                    isSizzleOverlayActive = false,
                ),
            ),
        )

        // After onGameReady while Loading overlay still covers WebView: suspended
        assertFalse(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = true,
                    isPageLoaded = true,
                    hasReceivedGameReady = true,
                    isOverlayDismissed = false,
                    isSizzleOverlayActive = false,
                ),
            ),
        )

        // Loading dismissed on repeat launch (no sizzle): active
        assertTrue(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = true,
                    isPageLoaded = true,
                    hasReceivedGameReady = true,
                    isOverlayDismissed = true,
                    isSizzleOverlayActive = false,
                ),
            ),
        )

        // Loading dismissed into Sizzle video: stays suspended until Sizzle ends
        assertFalse(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = true,
                    isPageLoaded = true,
                    hasReceivedGameReady = true,
                    isOverlayDismissed = true,
                    isSizzleOverlayActive = true,
                ),
            ),
        )

        // onResume mid-Sizzle: must remain suspended behind Sizzle overlay
        assertFalse(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = true,
                    isPageLoaded = true,
                    hasReceivedGameReady = true,
                    isOverlayDismissed = true,
                    isSizzleOverlayActive = true,
                ),
            ),
        )

        // Backgrounded during gameplay: suspended
        assertFalse(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = false,
                    isPageLoaded = true,
                    hasReceivedGameReady = true,
                    isOverlayDismissed = true,
                    isSizzleOverlayActive = false,
                ),
            ),
        )

        // Before page load: never evaluates JS
        assertFalse(
            WebViewActivityPolicy.shouldWebViewBeActive(
                WebViewActivityInput(
                    isAppActive = true,
                    isPageLoaded = false,
                    hasReceivedGameReady = false,
                    isOverlayDismissed = true,
                    isSizzleOverlayActive = false,
                ),
            ),
        )

        assertFalse(
            WebViewActivityPolicy.shouldPauseDuringRemainingSplash(
                remainingDelayMs = 0L,
                shouldPrepareSizzle = false,
                isSizzleOverlayActive = false,
            ),
        )
        assertTrue(
            WebViewActivityPolicy.shouldPauseDuringRemainingSplash(
                remainingDelayMs = 300L,
                shouldPrepareSizzle = false,
                isSizzleOverlayActive = false,
            ),
        )
        assertTrue(
            WebViewActivityPolicy.shouldPauseDuringRemainingSplash(
                remainingDelayMs = 0L,
                shouldPrepareSizzle = true,
                isSizzleOverlayActive = false,
            ),
        )
    }

    @Test
    fun externalUrlPolicy_allowsHttpsAndMailtoOutsideAppOriginAndFallsBackForMailto() {
        val privacyUrl = "https://www.taylorlehman.com/chronicles/privacy/"
        val supportMailto = "mailto:taylor@tl-labs.com?subject=Chronicles%20of%20Eldermere%20Support"

        assertEquals(privacyUrl, ExternalUrlPolicy.parseExternalUrl("  $privacyUrl  "))
        assertEquals(supportMailto, ExternalUrlPolicy.parseExternalUrl(supportMailto))

        assertTrue(
            ExternalUrlPolicy.isAllowedExternalUriParts(
                scheme = "https",
                host = "www.taylorlehman.com",
                schemeSpecificPart = "//www.taylorlehman.com/chronicles/privacy/",
            ),
        )
        assertTrue(
            ExternalUrlPolicy.isAllowedExternalUriParts(
                scheme = "mailto",
                host = null,
                schemeSpecificPart = "taylor@tl-labs.com?subject=Chronicles%20of%20Eldermere%20Support",
            ),
        )

        // Internal app host and disallowed/malformed schemes must be rejected
        assertNull(ExternalUrlPolicy.parseExternalUrl("https://appassets.androidplatform.net/assets/www/index.html"))
        assertNull(ExternalUrlPolicy.parseExternalUrl("http://www.taylorlehman.com/chronicles/privacy/"))
        assertNull(ExternalUrlPolicy.parseExternalUrl("file:///android_asset/www/index.html"))
        assertNull(ExternalUrlPolicy.parseExternalUrl("javascript:alert(1)"))
        assertNull(ExternalUrlPolicy.parseExternalUrl("mailto:"))
        assertNull(ExternalUrlPolicy.parseExternalUrl("mailto:not-an-email"))
        assertNull(ExternalUrlPolicy.parseExternalUrl(null))
        assertNull(ExternalUrlPolicy.parseExternalUrl("   "))

        assertEquals(
            "https://www.taylorlehman.com/chronicles/support/",
            ExternalUrlPolicy.fallbackUrlFor(supportMailto),
        )
        assertNull(ExternalUrlPolicy.fallbackUrlFor(privacyUrl))
    }

    @Test
    fun jsBridge_openExternalUrlForwardsOnlyValidatedUrls() {
        val opened = mutableListOf<String>()
        val bridge = EldermereJsBridge(
            onGameReadyCallback = {},
            onHapticCallback = {},
            onOpenExternalUrlCallback = { opened.add(it) },
        )

        bridge.openExternalUrl("https://www.taylorlehman.com/chronicles/privacy/")
        bridge.openExternalUrl("mailto:taylor@tl-labs.com?subject=Chronicles%20of%20Eldermere%20Support")
        bridge.openExternalUrl("javascript:alert(1)")
        bridge.openExternalUrl("https://appassets.androidplatform.net/assets/www/index.html")
        bridge.openExternalUrl(null)

        assertEquals(
            listOf(
                "https://www.taylorlehman.com/chronicles/privacy/",
                "mailto:taylor@tl-labs.com?subject=Chronicles%20of%20Eldermere%20Support",
            ),
            opened,
        )
    }
}
