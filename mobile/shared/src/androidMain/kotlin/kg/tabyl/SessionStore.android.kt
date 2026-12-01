package kg.tabyl

import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import androidx.datastore.preferences.SharedPreferencesMigration
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.first
import java.io.File

internal actual object SessionStore {
    private val token = stringPreferencesKey("token")
    private val store by lazy {
        val context = AndroidPlatform.context
        PreferenceDataStoreFactory.create(
            corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() },
            migrations = listOf(SharedPreferencesMigration(context, "tabyl", setOf(token.name))),
            produceFile = { File(context.noBackupFilesDir, "session.preferences_pb") },
        )
    }

    actual suspend fun read(): String? = store.data.first()[token]

    actual suspend fun write(value: String?) {
        store.edit { preferences ->
            if (value == null) preferences.remove(token) else preferences[token] = value
        }
    }
}
