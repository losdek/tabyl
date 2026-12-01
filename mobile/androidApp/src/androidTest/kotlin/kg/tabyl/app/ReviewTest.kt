package kg.tabyl.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class ReviewTest : TabylTest() {
    @Test
    fun buyerReviewsAfterReceivingALiveReply() {
        val sellerPhone = backend.phone()
        val buyerPhone = backend.phone()
        val title = "Велосипед ${backend.nonce()}"
        val id = backend.createListing(sellerPhone, title)
        val seller = backend.session(sellerPhone)
        val sellerId = seller.getJSONObject("user").getString("id")
        val buyer = backend.session(buyerPhone)
        val chat = backend.startChat(id, buyer)

        signIn(buyerPhone)
        labelled("Назад").performClick()
        search(title)
        labelled(title).performClick()
        text("Написать").performClick()
        input("Сообщение").performTextInput("Можно посмотреть сегодня?")
        labelled("Отправить").performClick()
        text("Можно посмотреть сегодня?").assertIsDisplayed()
        compose.onNode(hasText("Отзыв")).assertDoesNotExist()

        backend.message(chat, seller, "Да, приезжайте после шести")
        text("Да, приезжайте после шести").assertIsDisplayed()
        text("Отзыв").performClick()
        labelled("5 из 5").performClick()
        val review = "Всё как в описании"
        input("Что понравилось или нет (необязательно)").performTextInput(review)
        text("Оставить отзыв").performScrollTo().performClick()

        text(review).assertIsDisplayed()
        val result = backend.sellerPage(sellerId)
        assertEquals(1, result.getJSONObject("rating").getInt("count"))
        assertEquals(review, result.getJSONArray("reviews").getJSONObject(0).getString("text"))
        compose.onNode(hasText("Оставить отзыв")).assertDoesNotExist()
    }

    @Test
    fun sellerRepliesToAnExistingReview() {
        val sellerPhone = backend.phone()
        val title = "Тумбочка ${backend.nonce()}"
        val id = backend.createListing(sellerPhone, title)
        val seller = backend.session(sellerPhone)
        val sellerId = seller.getJSONObject("user").getString("id")
        val buyer = backend.session(backend.phone())
        val chat = backend.startChat(id, buyer)
        backend.message(chat, buyer, "Объявление ещё актуально?")
        backend.message(chat, seller, "Да, можно забрать сегодня")
        backend.addReview(sellerId, buyer, "Хороший продавец")

        signIn(sellerPhone)
        labelled("Назад").performClick()
        labelled("Профиль").performClick()
        text("Как вас видят покупатели").performClick()
        text("Хороший продавец").assertIsDisplayed()
        text("Ответить на отзыв").performScrollTo().performClick()
        val reply = "Спасибо, рад, что всё понравилось"
        input("Ответ на отзыв").performTextInput(reply)
        text("Отправить ответ").performScrollTo().performClick()

        text("Ответ продавца: $reply").assertIsDisplayed()
        val record = backend.sellerPage(sellerId).getJSONArray("reviews").getJSONObject(0)
        assertEquals(reply, record.getString("reply"))
        compose.onNode(hasText("Ответить на отзыв")).assertDoesNotExist()
    }
}
