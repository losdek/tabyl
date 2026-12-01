package kg.tabyl.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SearchTest : TabylTest() {
    @Test
    fun findsAListingAsTheBuyerTypes() {
        val nonce = backend.nonce()
        val seller = backend.phone()
        val title = "Термос $nonce"
        val other = "Кресло плетёное"
        backend.createListing(seller, title)
        backend.createListing(seller, other)
        labelled("Поиск по объявлениям").performClick()
        labelled(other).assertIsDisplayed()
        input("Поиск по объявлениям").performTextInput(title)
        compose.waitUntil(timeoutMillis = 25_000) {
            compose.onAllNodes(hasContentDescription(title)).fetchSemanticsNodes().size == 1 &&
                compose.onAllNodes(hasContentDescription(other)).fetchSemanticsNodes().isEmpty()
        }
        labelled(title).assertIsDisplayed()
    }
}
