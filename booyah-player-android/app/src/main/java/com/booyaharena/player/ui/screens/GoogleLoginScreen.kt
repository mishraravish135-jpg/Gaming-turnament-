package com.booyaharena.player.ui.screens

import android.app.Activity
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booyaharena.player.ui.theme.BooyahColors

@Composable
fun GoogleLoginScreen(
    authLoading: Boolean,
    authError: String?,
    onContinueWithGoogle: (Activity, String?) -> Unit
) {
    val context = LocalContext.current
    var referralInput by remember { mutableStateOf("") }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF0A1120), BooyahColors.Background, Color(0xFF090D16))
                )
            )
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Surface(
                color = BooyahColors.Cyan.copy(alpha = 0.14f),
                shape = RoundedCornerShape(16.dp),
                border = BorderStroke(1.dp, BooyahColors.Cyan.copy(alpha = 0.45f))
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Default.Bolt,
                        contentDescription = null,
                        tint = BooyahColors.Cyan,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "FREE FIRE MAX ESPORTS",
                        style = MaterialTheme.typography.labelMedium,
                        color = BooyahColors.Cyan
                    )
                }
            }

            Spacer(Modifier.height(20.dp))

            Text(
                text = "BOOYAH ARENA",
                style = MaterialTheme.typography.headlineLarge.copy(fontSize = 34.sp),
                color = BooyahColors.TextPrimary,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = "Sign in once with your Google account. Your permanent Player UID, wallet, matches, and registrations sync live across Mobile & Web.",
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center,
                color = BooyahColors.TextSecondary
            )

            Spacer(Modifier.height(28.dp))

            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                shape = RoundedCornerShape(20.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    OutlinedTextField(
                        value = referralInput,
                        onValueChange = { referralInput = it.uppercase().take(16) },
                        label = { Text("Referral Code (Optional)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = BooyahColors.Cyan,
                            unfocusedBorderColor = BooyahColors.SurfaceBorder,
                            focusedTextColor = BooyahColors.TextPrimary,
                            unfocusedTextColor = BooyahColors.TextPrimary
                        )
                    )

                    Spacer(Modifier.height(16.dp))

                    if (!authError.isNullOrBlank()) {
                        Surface(
                            color = BooyahColors.Crimson.copy(alpha = 0.14f),
                            border = BorderStroke(1.dp, BooyahColors.Crimson.copy(alpha = 0.4f)),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = authError,
                                color = Color(0xFFFCA5A5),
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                        Spacer(Modifier.height(14.dp))
                    }

                    Button(
                        onClick = {
                            val act = context as? Activity
                            if (act != null) {
                                onContinueWithGoogle(act, referralInput.ifBlank { null })
                            }
                        },
                        enabled = !authLoading,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = Color.White,
                            contentColor = Color(0xFF0F172A)
                        ),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(54.dp)
                    ) {
                        if (authLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                strokeWidth = 2.dp,
                                color = Color(0xFF0F172A)
                            )
                            Spacer(Modifier.width(10.dp))
                            Text("Connecting Google...", fontWeight = FontWeight.Bold)
                        } else {
                            Text(
                                text = "G  Continue with Google",
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp
                            )
                        }
                    }

                    Spacer(Modifier.height(14.dp))

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = BooyahColors.Emerald,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = "One-Tap Google Sign-In • No separate password needed",
                            style = MaterialTheme.typography.bodyMedium.copy(fontSize = 12.sp),
                            color = BooyahColors.TextSecondary
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileCompletionScreen(
    defaultIgn: String,
    booyahId: String,
    busy: Boolean,
    onSubmit: (ign: String, ffUid: String, referral: String?) -> Unit,
    onSignOut: () -> Unit
) {
    var ign by remember(defaultIgn) { mutableStateOf(defaultIgn) }
    var ffUid by remember { mutableStateOf("") }
    var referral by remember { mutableStateOf("") }
    var validationError by remember { mutableStateOf<String?>(null) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
            border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
            shape = RoundedCornerShape(20.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(20.dp)) {
                Text(
                    text = "COMPLETE PLAYER PROFILE",
                    style = MaterialTheme.typography.headlineSmall,
                    color = BooyahColors.Cyan
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "Permanent Player UID: $booyahId",
                    style = MaterialTheme.typography.labelMedium,
                    color = BooyahColors.Emerald
                )
                Spacer(Modifier.height(10.dp))
                Text(
                    text = "Bind your Free Fire In-Game Name and 8–12 digit Free Fire UID once before registering for Solo or Team tournaments.",
                    style = MaterialTheme.typography.bodyMedium
                )
                Spacer(Modifier.height(16.dp))

                OutlinedTextField(
                    value = ign,
                    onValueChange = { ign = it.take(24) },
                    label = { Text("BOOYAH ARENA Player Name / IGN") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(12.dp))

                OutlinedTextField(
                    value = ffUid,
                    onValueChange = { ffUid = it.filter { ch -> ch.isDigit() }.take(12) },
                    label = { Text("Free Fire UID (8–12 digits)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(12.dp))

                OutlinedTextField(
                    value = referral,
                    onValueChange = { referral = it.uppercase().take(16) },
                    label = { Text("Referral Code (Optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                if (!validationError.isNullOrBlank()) {
                    Spacer(Modifier.height(10.dp))
                    Text(
                        text = validationError!!,
                        color = BooyahColors.Crimson,
                        style = MaterialTheme.typography.bodyMedium
                    )
                }

                Spacer(Modifier.height(18.dp))

                Button(
                    onClick = {
                        when {
                            ign.trim().length < 2 -> validationError = "IGN must be at least 2 characters."
                            !ffUid.trim().matches(Regex("^\\d{8,12}$")) -> validationError = "Free Fire UID must be 8–12 digits."
                            else -> {
                                validationError = null
                                onSubmit(ign.trim(), ffUid.trim(), referral.trim().ifBlank { null })
                            }
                        }
                    },
                    enabled = !busy,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp),
                    shape = RoundedCornerShape(12.dp)
                ) {
                    Text(if (busy) "Saving..." else "Save & Enter Arena", fontWeight = FontWeight.Bold)
                }

                Spacer(Modifier.height(10.dp))
                TextButton(
                    onClick = onSignOut,
                    modifier = Modifier.align(Alignment.CenterHorizontally)
                ) {
                    Text("Switch Google Account", color = BooyahColors.TextSecondary)
                }
            }
        }
    }
}
