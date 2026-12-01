package kg.tabyl.app

import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import org.json.JSONObject
import org.junit.Rule
import java.net.HttpURLConnection
import java.net.URI
import java.net.URLEncoder
import kotlin.random.Random

abstract class TabylTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    protected val backend = TestBackend()

    protected fun await(matcher: SemanticsMatcher): SemanticsNodeInteraction {
        compose.waitUntil(timeoutMillis = 25_000) {
            compose.onAllNodes(matcher).fetchSemanticsNodes().size == 1
        }
        return compose.onNode(matcher)
    }

    protected fun text(value: String) = await(hasText(value))
    protected fun labelled(value: String) = await(hasContentDescription(value))
    protected fun input(label: String) = await(hasSetTextAction() and hasContentDescription(label))

    protected fun requestCode(phone: String): String {
        labelled("Подать объявление").performClick()
        input("Номер телефона").performTextInput(phone.removePrefix("+996"))
        text("Получить код").performClick()
        text("Код из СМС")
        return backend.lastCode(phone)
    }

    protected fun signIn(phone: String) {
        val code = requestCode(phone)
        input("••••••").performTextInput(code)
        text("Новое объявление")
    }

    protected fun search(query: String) {
        labelled("Поиск по объявлениям").performClick()
        input("Поиск по объявлениям").performTextInput(query)
    }
}

class TestBackend {
    private val origin = BuildConfig.API_URL

    fun phone() = "+996770" + Random.nextInt(100_000, 1_000_000)
    fun nonce() = Random.nextInt(100_000, 1_000_000).toString()

    private fun encoded(value: String) = URLEncoder.encode(value, "UTF-8")

    private fun request(path: String, data: JSONObject? = null, token: String? = null): String {
        val connection = URI(origin + path).toURL().openConnection() as HttpURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 8_000
            connection.readTimeout = 20_000
            if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
            if (data != null) {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(data.toString().toByteArray()) }
            }
            val status = connection.responseCode
            check(status in 200..299) { "Android QA backend returned HTTP $status at ${path.substringBefore('?')}" }
            return connection.inputStream.bufferedReader().use { it.readText() }
        } finally {
            connection.disconnect()
        }
    }

    fun lastCode(phone: String) =
        JSONObject(request("/api/dev/last-code?phone=${encoded(phone)}")).getString("code")

    fun createListing(phone: String, title: String): String {
        val session = session(phone)
        val listing = JSONObject()
            .put("category", "home")
            .put("title", title)
            .put("price", 750)
            .put("currency", "KGS")
            .put("city", "bishkek")
            .put("attrs", JSONObject().put("type", "Мебель"))
        return JSONObject(request("/api/v1/ads", listing, session.getString("token"))).getString("id")
    }

    fun session(phone: String): JSONObject {
        request("/api/v1/auth/code", JSONObject().put("phone", phone))
        return JSONObject(request("/api/v1/auth/verify", JSONObject().put("phone", phone).put("code", lastCode(phone))))
    }

    fun startChat(adId: String, buyer: JSONObject) =
        JSONObject(request("/api/v1/ads/$adId/chat", JSONObject(), buyer.getString("token"))).getString("conversationId")

    fun message(chatId: String, sender: JSONObject, body: String) {
        request("/api/v1/chats/$chatId/messages", JSONObject().put("kind", "text").put("body", body), sender.getString("token"))
    }

    fun addReview(sellerId: String, buyer: JSONObject, body: String) {
        request("/api/v1/users/$sellerId/reviews", JSONObject().put("rating", 5).put("text", body), buyer.getString("token"))
    }

    fun sellerPage(sellerId: String) = JSONObject(request("/api/v1/users/$sellerId"))

    fun findListing(title: String): JSONObject {
        val items = JSONObject(request("/api/v1/ads?city=all&q=${encoded(title)}")).getJSONArray("items")
        return (0 until items.length()).map(items::getJSONObject).single { it.getString("title") == title }
    }

    fun website(id: String) = request("/ad/$id")
    fun setListingStatus(id: String, seller: JSONObject, status: String) {
        request("/api/v1/ads/$id/status", JSONObject().put("status", status), seller.getString("token"))
    }
    fun moderationQueue() = request("/admin", token = session("+996700999999").getString("token"))
    fun paymentsUseStub() = JSONObject(request("/api/v1/meta")).getString("payments") == "test"
    fun listing(id: String) = JSONObject(request("/api/v1/ads/$id")).getJSONObject("ad")
}
