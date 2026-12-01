package kg.tabyl.data

import kg.tabyl.cache.CatalogDatabase
import kg.tabyl.cache.CatalogQueries
import kg.tabyl.catalogDriver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO
import kotlinx.coroutines.withContext
import kotlin.time.Clock

/** Local snapshots. Network responses remain the authority when available. */
object OfflineCatalog {
    private val queries by lazy { CatalogDatabase(catalogDriver()).catalogQueries }

    private suspend fun <T> access(owner: String?, fallback: T, block: CatalogQueries.(String) -> T): T {
        if (owner == null) return fallback
        return withContext(Dispatchers.IO) {
            try {
                queries.block(owner)
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                fallback
            }
        }
    }

    suspend fun viewed(owner: String?, id: String): AdDetail? = access(owner, null) {
        selectEntry(it, "viewed", id).executeAsOneOrNull()?.let { payload -> decode<AdDetail>(payload) }
    }

    suspend fun recent(owner: String?): List<Card> = access(owner, emptyList()) {
        selectCollection(it, "viewed").executeAsList().mapNotNull { payload -> decode<AdDetail>(payload)?.asCard() }
    }

    suspend fun saveViewed(owner: String?, item: AdDetail) = access(owner, Unit) {
        transaction {
            if (item.ad.status == "active" || item.ad.status == "sold") {
                saveEntry(it, "viewed", item.ad.id, json.encodeToString(item), Clock.System.now().toEpochMilliseconds())
                trimViewed(it)
            } else {
                removeEntry(it, "viewed", item.ad.id)
            }
        }
    }

    suspend fun favorite(owner: String?, id: String): Card? = access(owner, null) {
        selectEntry(it, "favorite", id).executeAsOneOrNull()?.let { payload -> decode<Card>(payload) }
    }

    suspend fun favorites(owner: String?): List<Card> = access(owner, emptyList()) {
        selectCollection(it, "favorite").executeAsList().mapNotNull { payload -> decode<Card>(payload) }
    }

    suspend fun replaceFavorites(owner: String?, cards: List<Card>) = access(owner, Unit) {
        transaction {
            removeCollection(it, "favorite")
            cards.forEachIndexed { index, card ->
                if (card.canCache()) {
                    saveEntry(it, "favorite", card.id, json.encodeToString(card), -index.toLong())
                } else {
                    removeEntry(it, "viewed", card.id)
                }
            }
        }
    }

    suspend fun setFavorite(owner: String?, card: Card, saved: Boolean) {
        access(owner, Unit) {
            if (saved && card.canCache()) saveEntry(it, "favorite", card.id, json.encodeToString(card), Clock.System.now().toEpochMilliseconds())
            else removeEntry(it, "favorite", card.id)
            Unit
        }
    }

    suspend fun remove(owner: String?, id: String) {
        access(owner, Unit) { removeListing(it, id); Unit }
    }

    suspend fun clear(owner: String?) {
        access(owner, Unit) { removeOwner(it); Unit }
    }

    private inline fun <reified T> decode(payload: String): T? =
        runCatching { json.decodeFromString<T>(payload) }.getOrNull()
}

internal fun AdDetail.asCard() = ad.copy(photo = photos.firstOrNull())
private fun Card.canCache() = status == "active" || status == "sold"

internal fun Exception.allowsOfflineFallback() = this !is ApiException || status >= 500
