package com.booyaharena.admin.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object AdminColors {
    val Background = Color(0xFF06070B)
    val Surface = Color(0xFF0D1017)
    val SurfaceElevated = Color(0xFF121622)
    val Border = Color(0xFF1E2638)
    val Cyan = Color(0xFF00D4FF)
    val Violet = Color(0xFFA855F7)
    val Emerald = Color(0xFF10B981)
    val Amber = Color(0xFFF59E0B)
    val Crimson = Color(0xFFEF4444)
    val TextPrimary = Color(0xFFF1F5F9)
    val TextSecondary = Color(0xFF94A3B8)
}

private val AdminColorScheme = darkColorScheme(
    primary = AdminColors.Cyan,
    onPrimary = Color(0xFF031018),
    secondary = AdminColors.Violet,
    onSecondary = Color.White,
    tertiary = AdminColors.Emerald,
    background = AdminColors.Background,
    onBackground = AdminColors.TextPrimary,
    surface = AdminColors.Surface,
    onSurface = AdminColors.TextPrimary,
    surfaceVariant = AdminColors.SurfaceElevated,
    onSurfaceVariant = AdminColors.TextSecondary,
    error = AdminColors.Crimson,
    outline = AdminColors.Border
)

private val AdminTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.ExtraBold,
        fontSize = 26.sp,
        color = AdminColors.TextPrimary
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 20.sp,
        color = AdminColors.TextPrimary
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        color = AdminColors.TextPrimary
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        color = AdminColors.TextSecondary
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        color = AdminColors.Cyan
    )
)

@Composable
fun BooyahAdminTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = AdminColorScheme,
        typography = AdminTypography,
        content = content
    )
}
