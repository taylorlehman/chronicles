package com.taylorlehman.chronicles.eldermere

import java.net.URI
import java.net.URISyntaxException
import java.util.Locale
import kotlin.math.max

/**
 * Safe-area insets expressed in CSS px (Android dp) to mirror edge-to-edge system bars
 * and display cutouts into the web HUD without clipping.
 */
data class SafeAreaInsets(
    val topDp: Float,
    val bottomDp: Float,
    val leftDp: Float,
    val rightDp: Float,
) {
    fun toCssInjectionScript(): String {
        val top = formatDp(topDp)
        val bottom = formatDp(bottomDp)
        val left = formatDp(leftDp)
        val right = formatDp(rightDp)
        return "(function(){var s=document.documentElement&&document.documentElement.style;" +
            "if(!s)return;" +
            "s.setProperty('--safe-top','${top}px');" +
            "s.setProperty('--safe-bottom','${bottom}px');" +
            "s.setProperty('--safe-left','${left}px');" +
            "s.setProperty('--safe-right','${right}px');" +
            "})();"
    }

    companion object {
        val ZERO = SafeAreaInsets(0f, 0f, 0f, 0f)

        fun fromPixels(
            topPx: Int,
            bottomPx: Int,
            leftPx: Int,
            rightPx: Int,
            density: Float,
        ): SafeAreaInsets {
            val safeDensity = if (density > 0f) density else 1f
            return SafeAreaInsets(
                topDp = max(0, topPx) / safeDensity,
                bottomDp = max(0, bottomPx) / safeDensity,
                leftDp = max(0, leftPx) / safeDensity,
                rightDp = max(0, rightPx) / safeDensity,
            )
        }

        private fun formatDp(value: Float): String =
            String.format(Locale.US, "%.2f", max(0f, value))
    }
}

enum class HapticStyle {
    TAP,
    SELECT,
    COMBAT,
    CAPTURE,
    VICTORY;

    companion object {
        fun fromWireValue(raw: String?): HapticStyle = when (raw?.trim()?.lowercase(Locale.US)) {
            "select" -> SELECT
            "combat" -> COMBAT
            "capture" -> CAPTURE
            "victory" -> VICTORY
            else -> TAP
        }
    }
}

object WebOriginPolicy {
    const val APP_HOST = "appassets.androidplatform.net"
    const val ENTRY_URL = "https://$APP_HOST/assets/www/index.html"

    private val FONT_HOSTS = setOf(
        "fonts.googleapis.com",
        "fonts.gstatic.com",
    )

    fun isAppAssetUrl(scheme: String?, host: String?): Boolean =
        scheme.equals("https", ignoreCase = true) && host.equals(APP_HOST, ignoreCase = true)

    fun isAllowedSubresourceUrl(scheme: String?, host: String?): Boolean {
        if (!scheme.equals("https", ignoreCase = true)) return false
        val normalizedHost = host?.lowercase(Locale.US) ?: return false
        return normalizedHost == APP_HOST || normalizedHost in FONT_HOSTS
    }
}

object ExternalUrlPolicy {
    const val SUPPORT_FALLBACK_URL = "https://www.taylorlehman.com/chronicles/support/"

    fun isAllowedExternalUriParts(
        scheme: String?,
        host: String?,
        schemeSpecificPart: String?,
    ): Boolean {
        if (WebOriginPolicy.isAppAssetUrl(scheme, host)) {
            return false
        }
        return when (scheme?.lowercase(Locale.US)) {
            "https" -> !host.isNullOrBlank()
            "mailto" -> {
                val recipient = schemeSpecificPart
                    ?.substringBefore('?')
                    ?.trim()
                    .orEmpty()
                recipient.length > 2 && recipient.contains('@')
            }
            else -> false
        }
    }

    fun parseExternalUrl(rawUrl: String?): String? {
        val trimmed = rawUrl?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        val uri = try {
            URI(trimmed)
        } catch (_: URISyntaxException) {
            return null
        }
        return if (isAllowedExternalUriParts(uri.scheme, uri.host, uri.schemeSpecificPart)) {
            trimmed
        } else {
            null
        }
    }

    fun fallbackUrlFor(failedUrl: String): String? {
        return if (failedUrl.trim().startsWith("mailto:", ignoreCase = true)) {
            SUPPORT_FALLBACK_URL
        } else {
            null
        }
    }
}

object SplashDismissPolicy {
    const val MIN_SPLASH_DISPLAY_MS = 1500L
    const val MAX_SPLASH_TIMEOUT_MS = 6000L
    const val FADE_OUT_DURATION_MS = 450L

    fun remainingDelayMs(launchElapsedMs: Long, nowElapsedMs: Long): Long {
        val elapsed = max(0L, nowElapsedMs - launchElapsedMs)
        return max(0L, MIN_SPLASH_DISPLAY_MS - elapsed)
    }
}

data class WebViewActivityInput(
    val isAppActive: Boolean,
    val isPageLoaded: Boolean,
    val hasReceivedGameReady: Boolean,
    val isOverlayDismissed: Boolean,
    val isSizzleOverlayActive: Boolean,
)

object WebViewActivityPolicy {
    /**
     * Determines whether the WebView render loop and CSS animations should be active.
     * Allows initial boot until `onGameReady()` fires (while resumed), then suspends WebGL
     * whenever the Activity is paused/stopped or fully obscured by Loading/Sizzle overlays.
     */
    fun shouldWebViewBeActive(input: WebViewActivityInput): Boolean {
        if (!input.isPageLoaded || !input.isAppActive) {
            return false
        }
        if (input.isSizzleOverlayActive) {
            return false
        }
        if (input.hasReceivedGameReady && !input.isOverlayDismissed) {
            return false
        }
        return true
    }

    /**
     * Avoids a redundant pause->resume toggle if `onGameReady()` arrives after the minimum
     * splash delay has elapsed and no sizzle video will play.
     */
    fun shouldPauseDuringRemainingSplash(
        remainingDelayMs: Long,
        shouldPrepareSizzle: Boolean,
        isSizzleOverlayActive: Boolean,
    ): Boolean = remainingDelayMs > 0L || shouldPrepareSizzle || isSizzleOverlayActive

    fun makeAppActiveScript(isActive: Boolean): String {
        val activeLiteral = if (isActive) "true" else "false"
        val pausedLiteral = if (isActive) "false" else "true"
        return "(function(){" +
            "if(typeof window.__eldermereSetAppActive==='function'){" +
            "window.__eldermereSetAppActive($activeLiteral);" +
            "}else if(typeof window.__eldermereSetPaused==='function'){" +
            "window.__eldermereSetPaused($pausedLiteral);" +
            "}" +
            "})();"
    }

    const val SIZZLE_FINISHED_SCRIPT =
        "if(typeof window.__eldermereOnSizzleFinished==='function'){window.__eldermereOnSizzleFinished();}"
}
