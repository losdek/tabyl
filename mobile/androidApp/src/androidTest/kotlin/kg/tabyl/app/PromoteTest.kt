package kg.tabyl.app

import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class PromoteTest : TabylTest() {
    @Test
    fun testCheckoutPromotesTheListing() {
        assertTrue("The QA backend must use test checkout", backend.paymentsUseStub())
        val seller = backend.phone()
        val title = "Диван ${backend.nonce()}"
        val id = backend.createListing(seller, title)
        signIn(seller)
        labelled("Назад").performClick()
        search(title)
        labelled(title).performClick()
        text("Продвинуть").performClick()
        labelled("ТОП на 3 дня")
        text("Перейти к оплате").performClick()
        text("Тестовый режим: деньги не списываются.")
        text("Оплатить").performClick()
        text("Оплачено. Объявление уже в топе.")
        assertFalse(backend.listing(id).isNull("promotedUntil"))
    }
}
