package kg.tabyl

import androidx.compose.runtime.Composable
import app.cash.sqldelight.driver.native.NativeSqliteDriver
import app.cash.sqldelight.db.SqlDriver
import io.ktor.client.HttpClient
import io.ktor.client.HttpClientConfig
import io.ktor.client.engine.darwin.Darwin
import kg.tabyl.cache.CatalogDatabase
import platform.Foundation.NSURL
import platform.Foundation.NSUserDefaults
import platform.UIKit.UIApplication

// iOS is built on a Mac later; these are complete enough to compile there.
actual object Prefs {
    actual fun get(key: String): String? = NSUserDefaults.standardUserDefaults.stringForKey("tabyl.$key")
    actual fun set(key: String, value: String?) {
        if (value == null) NSUserDefaults.standardUserDefaults.removeObjectForKey("tabyl.$key")
        else NSUserDefaults.standardUserDefaults.setObject(value, "tabyl.$key")
    }
}

internal actual object SessionStore {
    actual suspend fun read(): String? = Prefs.get("token")
    actual suspend fun write(value: String?) = Prefs.set("token", value)
}

actual fun httpClient(config: HttpClientConfig<*>.() -> Unit): HttpClient = HttpClient(Darwin, config)

internal actual fun catalogDriver(): SqlDriver = NativeSqliteDriver(CatalogDatabase.Schema, "tabyl-catalog.db")

actual fun openUrl(url: String) {
    NSURL.URLWithString(url)?.let { UIApplication.sharedApplication.openURL(it, emptyMap<Any?, Any>(), null) }
}

@Composable
actual fun rememberPhotoPicker(max: Int, onPicked: (List<ByteArray>) -> Unit): (Int) -> Unit = { _ -> } // PHPicker: to do on Mac

@Composable
actual fun rememberCameraCapture(onPicked: (ByteArray) -> Unit, onError: (String) -> Unit): (() -> Unit)? = null

@Composable
actual fun BackHandler(enabled: Boolean, onBack: () -> Unit) {}
