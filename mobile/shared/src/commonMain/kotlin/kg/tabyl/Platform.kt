package kg.tabyl

import app.cash.sqldelight.db.SqlDriver
import androidx.compose.runtime.Composable
import io.ktor.client.HttpClient
import io.ktor.client.HttpClientConfig

/** Small key-value store for guest favourites and the city preference. */
expect object Prefs {
    fun get(key: String): String?
    fun set(key: String, value: String?)
}

internal expect object SessionStore {
    suspend fun read(): String?
    suspend fun write(value: String?)
}

expect fun httpClient(config: HttpClientConfig<*>.() -> Unit): HttpClient
internal expect fun catalogDriver(): SqlDriver

/** tel:, https://wa.me/…, payment pages — handed to the system. */
expect fun openUrl(url: String)

/**
 * Pick up to [max] photos from the gallery. Each comes back already shrunk
 * (longest side 1600 px, JPEG, orientation applied) so uploads stay small.
 */
@Composable
expect fun rememberPhotoPicker(max: Int, onPicked: (List<ByteArray>) -> Unit): (Int) -> Unit

@Composable
expect fun rememberCameraCapture(onPicked: (ByteArray) -> Unit, onError: (String) -> Unit): (() -> Unit)?

@Composable
expect fun BackHandler(enabled: Boolean, onBack: () -> Unit)
