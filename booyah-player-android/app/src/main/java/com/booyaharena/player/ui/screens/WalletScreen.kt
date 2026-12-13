package com.booyaharena.player.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.booyaharena.player.data.model.PlayerDashboardResponse
import com.booyaharena.player.data.model.PlayerUserDto
import com.booyaharena.player.data.model.WalletAccountDto
import com.booyaharena.player.ui.theme.BooyahColors

@Composable
fun WalletScreen(
    user: PlayerUserDto,
    wallet: WalletAccountDto?,
    dashboard: PlayerDashboardResponse?,
    busy: Boolean,
    onRequestWithdraw: (amount: Double, method: String, destination: String) -> Unit
) {
    var showWithdrawDialog by remember { mutableStateOf(false) }
    var tabIndex by remember { mutableIntStateOf(0) }

    val available = wallet?.availableBalance ?: user.walletBalance
    val verifiedWinnings = wallet?.totalVerifiedWinning ?: 0.0
    val pendingWd = wallet?.pendingWithdrawalBalance ?: 0.0

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(BooyahColors.Background)
            .padding(horizontal = 16.dp),
        contentPadding = PaddingValues(top = 16.dp, bottom = 28.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                border = BorderStroke(1.dp, BooyahColors.Emerald.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(18.dp)) {
                    Text("AVAILABLE WALLET BALANCE", style = MaterialTheme.typography.labelMedium, color = BooyahColors.Emerald)
                    Spacer(Modifier.height(6.dp))
                    Text("₹${"%.2f".format(available)}", fontWeight = FontWeight.ExtraBold, fontSize = 30.sp, color = BooyahColors.TextPrimary)
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = "Winning Total: ₹${"%.2f".format(verifiedWinnings)} • Bonus Pts: ${user.pointsBalance} • Pending Payout: ₹${"%.2f".format(pendingWd)}",
                        style = MaterialTheme.typography.bodyMedium
                    )
                    wallet?.walletId?.let {
                        Spacer(Modifier.height(4.dp))
                        Text("Wallet ID: $it • Status: ${wallet.securityStatus}", style = MaterialTheme.typography.labelMedium)
                    }
                    Spacer(Modifier.height(14.dp))
                    Button(
                        onClick = { showWithdrawDialog = true },
                        enabled = !busy && available >= 10.0 && (wallet?.securityStatus ?: "ACTIVE") == "ACTIVE",
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp)
                    ) {
                        Text("Request Withdrawal (UPI / Bank)", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = tabIndex == 0, onClick = { tabIndex = 0 }, label = { Text("Ledger (${dashboard?.walletTransactions?.size ?: 0})") })
                FilterChip(selected = tabIndex == 1, onClick = { tabIndex = 1 }, label = { Text("Payments (${dashboard?.payments?.size ?: 0})") })
                FilterChip(selected = tabIndex == 2, onClick = { tabIndex = 2 }, label = { Text("Withdrawals (${dashboard?.withdrawalRequests?.size ?: 0})") })
            }
        }

        when (tabIndex) {
            0 -> {
                val txs = dashboard?.walletTransactions.orEmpty()
                if (txs.isEmpty()) {
                    item { EmptyWalletNotice("No wallet transactions recorded yet.") }
                } else {
                    items(txs, key = { it.id }) { tx ->
                        Card(
                            colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                            border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(tx.type, style = MaterialTheme.typography.labelMedium)
                                    Text("₹${"%.2f".format(tx.amount)}", fontWeight = FontWeight.Bold, color = BooyahColors.Emerald)
                                }
                                Spacer(Modifier.height(4.dp))
                                Text(tx.description, style = MaterialTheme.typography.bodyMedium)
                                Text("Bal: ₹${"%.2f".format(tx.balanceBefore)} -> ₹${"%.2f".format(tx.balanceAfter)}", style = MaterialTheme.typography.labelMedium, color = BooyahColors.TextSecondary)
                            }
                        }
                    }
                }
            }
            1 -> {
                val pays = dashboard?.payments.orEmpty()
                if (pays.isEmpty()) {
                    item { EmptyWalletNotice("No entry fee or top-up payments yet.") }
                } else {
                    items(pays, key = { it.id }) { pay ->
                        Card(
                            colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                            border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(pay.tournamentTitle ?: pay.type, fontWeight = FontWeight.Bold)
                                    Text(pay.status, color = if (pay.status == "Verified") BooyahColors.Emerald else BooyahColors.Amber)
                                }
                                Spacer(Modifier.height(4.dp))
                                Text("₹${pay.amount.toInt()} via ${pay.gatewayMethod} • Ref: ${pay.transactionRef}", style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }
            else -> {
                val wds = dashboard?.withdrawalRequests.orEmpty()
                if (wds.isEmpty()) {
                    item { EmptyWalletNotice("No withdrawal requests yet.") }
                } else {
                    items(wds, key = { it.id }) { wd ->
                        Card(
                            colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
                            border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("₹${"%.2f".format(wd.amount)} (${wd.method ?: "UPI"})", fontWeight = FontWeight.Bold)
                                    Text(wd.stage ?: wd.status, color = BooyahColors.Cyan)
                                }
                                wd.maskedDestination?.let {
                                    Text("To: $it", style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showWithdrawDialog) {
        var amountText by remember { mutableStateOf("") }
        var upiId by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showWithdrawDialog = false },
            containerColor = BooyahColors.Surface,
            title = { Text("Withdraw Winnings", color = BooyahColors.Cyan) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Available: ₹${"%.2f".format(available)}", style = MaterialTheme.typography.bodyMedium)
                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { amountText = it.filter { c -> c.isDigit() || c == '.' } },
                        label = { Text("Amount (INR)") },
                        singleLine = true
                    )
                    OutlinedTextField(
                        value = upiId,
                        onValueChange = { upiId = it.trim() },
                        label = { Text("Verified UPI ID (e.g. player@upi)") },
                        singleLine = true
                    )
                }
            },
            confirmButton = {
                Button(
                    enabled = !busy && (amountText.toDoubleOrNull() ?: 0.0) >= 10.0 && upiId.contains("@"),
                    onClick = {
                        val amt = amountText.toDoubleOrNull() ?: 0.0
                        showWithdrawDialog = false
                        onRequestWithdraw(amt, "UPI", upiId)
                    }
                ) { Text("Submit Request") }
            },
            dismissButton = {
                TextButton(onClick = { showWithdrawDialog = false }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun EmptyWalletNotice(text: String) {
    Card(
        colors = CardDefaults.cardColors(containerColor = BooyahColors.Surface),
        border = BorderStroke(1.dp, BooyahColors.SurfaceBorder),
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(16.dp))
    }
}
