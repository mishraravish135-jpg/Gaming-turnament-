package com.booyaharena.player

import com.booyaharena.player.data.model.GoogleAuthResponse
import com.booyaharena.player.data.model.TournamentDto
import com.booyaharena.player.data.repo.PlayerAuthRepository
import com.google.gson.Gson
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlayerDomainTests {

    private val gson = Gson()

    @Test
    fun tournamentSlotAvailabilityCalculationMatchesSharedContract() {
        val tour = TournamentDto(
            id = "tour_1",
            title = "Booyah Clash",
            mode = "Squad",
            maxSlots = 12,
            confirmedCount = 9,
            waitlistCount = 2
        )
        assertEquals(3, tour.availableSlots)
        assertEquals(0.75f, tour.fillRatio, 0.001f)
    }

    @Test
    fun googleAuthResponsePreservesExistingBooyahUidAndZeroDuplicationFlag() {
        val json = """
            {
              "token": "tok_abc",
              "isNewAccount": false,
              "needsProfileCompletion": false,
              "user": {
                "id": "usr_1",
                "booyahId": "BYH-998811",
                "email": "striker@gmail.com",
                "ign": "StrikerFF",
                "ffUid": "123456789",
                "walletBalance": 250.0,
                "pointsBalance": 150
              }
            }
        """.trimIndent()
        val parsed = gson.fromJson(json, GoogleAuthResponse::class.java)
        assertFalse(parsed.isNewAccount)
        assertFalse(parsed.needsProfileCompletion)
        assertEquals("BYH-998811", parsed.user.booyahId)
        assertEquals(250.0, parsed.user.walletBalance, 0.001)
    }

    @Test
    fun errorBodyParserExtractsBackendMessageSafely() {
        val parsed = PlayerAuthRepository.parseErrorMessage(
            """{"error":"This Free Fire UID is already linked."}""",
            "Fallback"
        )
        assertTrue(parsed.contains("Free Fire UID"))
    }
}
