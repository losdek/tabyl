package kg.tabyl.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ReportTest : TabylTest() {
    @Test
    fun buyerRetriesAnUnavailableListingReportAndModeratorReceivesIt() {
        val sellerPhone = backend.phone()
        val title = "Торшер ${backend.nonce()}"
        val id = backend.createListing(sellerPhone, title)
        val seller = backend.session(sellerPhone)

        search(title)
        labelled(title).performClick()
        text("Пожаловаться").performScrollTo().performClick()
        backend.setListingStatus(id, seller, "closed")
        text("Неверная цена").performScrollTo().performClick()
        text("Объявление больше недоступно").performScrollTo().assertIsDisplayed()

        backend.setListingStatus(id, seller, "active")
        text("Неверная цена").performScrollTo().performClick()
        text("Спасибо, модератор посмотрит").assertIsDisplayed()
        val queue = backend.moderationQueue()
        assertTrue(queue.contains("href=\"/ad/$id\"") && queue.contains(">Неверная цена<"))
    }

    @Test
    fun buyerReportsAChatMessageAndModeratorReceivesIt() {
        val sellerPhone = backend.phone()
        val buyerPhone = backend.phone()
        val title = "Кресло ${backend.nonce()}"
        val id = backend.createListing(sellerPhone, title)
        val chat = backend.startChat(id, backend.session(buyerPhone))
        val message = "Спам в переписке ${backend.nonce()}"
        backend.message(chat, backend.session(sellerPhone), message)

        signIn(buyerPhone)
        labelled("Назад").performClick()
        search(title)
        labelled(title).performClick()
        text("Написать").performClick()
        text(message).assertIsDisplayed()
        labelled("Пожаловаться на сообщение").performClick()
        text("Жалоба на сообщение").assertIsDisplayed()
        text("Спам").performClick()
        text("Спасибо, модератор посмотрит").assertIsDisplayed()
        val queue = backend.moderationQueue()
        assertTrue(queue.contains(message) && queue.contains(">Спам<"))
    }

    @Test
    fun buyerReportsASellerFromTheirProfile() {
        val sellerPhone = backend.phone()
        val buyerPhone = backend.phone()
        val title = "Стеллаж ${backend.nonce()}"
        backend.createListing(sellerPhone, title)
        val sellerId = backend.session(sellerPhone).getJSONObject("user").getString("id")

        search(title)
        labelled(title).performClick()
        text("Продавец").performScrollTo().performClick()
        text("Пожаловаться на профиль").performClick()
        input("Номер телефона").performTextInput(buyerPhone.removePrefix("+996"))
        text("Получить код").performClick()
        text("Код из СМС")
        input("••••••").performTextInput(backend.lastCode(buyerPhone))
        text("Пожаловаться на профиль").performClick()
        text("Жалоба на профиль").assertIsDisplayed()
        text("Мошенник").performClick()
        text("Спасибо, модератор посмотрит").assertIsDisplayed()
        val queue = backend.moderationQueue()
        assertTrue(queue.contains("href=\"/u/$sellerId\"") && queue.contains(">Мошенник<"))
        labelled("Назад").performClick()
        text("Написать").assertIsDisplayed()
    }
}
