package com.booyaharena.player.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object BooyahColors {
    val Background = Color(0xFF06070B)
    val Surface = Color(0xFF0D1017)
    val SurfaceElevated = Color(0xFF121622)
    val SurfaceBorder = Color(0xFF1E2638)
    val Cyan = Color(0xFF00D4FF)
    val Violet = Color(0xFFA855F7)
    val Emerald = Color(0xFF10B981)
    val Crimson = Color(0xFFEF4444)
    val Amber = Color(0xFFF59E0B)
    val TextPrimary = Color(0xFFF1F5F9)
    val TextSecondary = Color(0xFF94A3B8)
}

private val BooyahDarkColorScheme = darkColorScheme(
    primary = BooyahColors.Cyan,
    onPrimary = Color(0xFF041019),
    secondary = BooyahColors.Violet,
    onSecondary = Color.White,
    tertiary = BooyahColors.Emerald,
    background = BooyahColors.Background,
    onBackground = BooyahColors.TextPrimary,
    surface = BooyahColors.Surface,
    onSurface = BooyahColors.TextPrimary,
    surfaceVariant = BooyahColors.SurfaceElevated,
    onSurfaceVariant = BooyahColors.TextSecondary,
    error = BooyahColors.Crimson,
    onError = Color.White,
    outline = BooyahColors.SurfaceBorder
)

private val BooyahTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 26.sp,
        letterSpacing = 0.5.sp,
        color = BooyahColors.TextPrimary
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 20.sp,
        color = BooyahColors.TextPrimary
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        color = BooyahColors.TextPrimary
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        color = BooyahColors.TextSecondary
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        color = BooyahColors.Cyan
    )
)

@Composable
fun BooyahPlayerTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = BooyahDarkColorScheme,
        typography = BooyahTypography,
        content = content
    )
}
