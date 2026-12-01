package kg.tabyl.app

import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class PostAdTest : TabylTest() {
    @Test
    fun publishesAListingThatAppearsOnTheWebsite() {
        signIn(backend.phone())
        val title = "Комод ${backend.nonce()}"
        text("Дом и сад").performClick()
        input("Название").performTextInput(title)
        text("Мебель").performScrollTo().performClick()
        text("Даром").performScrollTo().performClick()
        text("Опубликовать").performClick()
        text("Продвинуть")

        val ad = backend.findListing(title)
        assertEquals(0L, ad.getLong("price"))
        assertTrue(backend.website(ad.getString("id")).contains(title))
    }
}
