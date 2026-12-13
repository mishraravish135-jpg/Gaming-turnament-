package com.booyaharena.admin

import com.booyaharena.admin.data.model.AdminAccountDto
import com.booyaharena.admin.data.model.AdminDepartment
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AdminRbacTests {

    @Test
    fun ownerHasAccessToAllFifteenDepartments() {
        val owner = AdminAccountDto(
            id = "adm_owner",
            email = "mishraravish135@gmail.com",
            role = "admin",
            isOwner = true,
            active = true,
            permissions = emptyList()
        )
        val accessible = AdminDepartment.entries.filter { it.isAccessibleBy(owner) }
        assertEquals(15, accessible.size)
        assertTrue(AdminDepartment.DATABASE_BACKUP.isAccessibleBy(owner))
    }

    @Test
    fun subAdminOnlyAccessesGrantedDepartmentsAndNeverOwnerExclusiveBackups() {
        val subAdmin = AdminAccountDto(
            id = "adm_sub",
            email = "mod@booyah.gg",
            role = "admin",
            isOwner = false,
            active = true,
            permissions = listOf("04", "05", "09")
        )
        assertTrue(AdminDepartment.TEAM_MANAGEMENT.isAccessibleBy(subAdmin))
        assertTrue(AdminDepartment.PAYMENT_VERIFICATION.isAccessibleBy(subAdmin))
        assertTrue(AdminDepartment.ROOM_SECURITY.isAccessibleBy(subAdmin))

        assertFalse(AdminDepartment.TOURNAMENT_MANAGEMENT.isAccessibleBy(subAdmin))
        assertFalse(AdminDepartment.AI_MANAGEMENT.isAccessibleBy(subAdmin))
        assertFalse(AdminDepartment.DATABASE_BACKUP.isAccessibleBy(subAdmin))
    }

    @Test
    fun playerRoleAccountIsBlockedFromAllFifteenAdminDepartments() {
        val playerSpoof = AdminAccountDto(
            id = "usr_1",
            email = "player@gmail.com",
            role = "player",
            isOwner = true,
            active = true,
            permissions = listOf("01", "02", "03")
        )
        val accessible = AdminDepartment.entries.filter { it.isAccessibleBy(playerSpoof) }
        assertEquals(0, accessible.size)
    }
}
