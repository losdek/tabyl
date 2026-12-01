package kg.tabyl.app

import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.hasText
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SignInTest : TabylTest() {
    @Test
    fun nativePhoneSignInShowsOnlyUsableOptions() {
        labelled("Подать объявление").performClick()
        text("Получить код")
        compose.onNode(hasText("Google", substring = true)).assertDoesNotExist()
        text("Регистрация").performClick()
        compose.onNode(hasText("Google", substring = true)).assertDoesNotExist()
    }

    @Test
    fun rejectsAnIncorrectCodeAndAcceptsTheIssuedCode() {
        val code = requestCode(backend.phone())
        input("••••••").performTextReplacement(if (code == "000000") "111111" else "000000")
        text("Неверный код")
        input("••••••").performTextReplacement(code)
        text("Новое объявление")
        labelled("Назад").performClick()
        labelled("Профиль").performClick()
        text("Как вас видят покупатели")
    }
}
