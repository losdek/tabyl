package kg.tabyl

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.ImageLoader
import coil3.compose.setSingletonImageLoaderFactory
import coil3.network.ktor3.KtorNetworkFetcherFactory
import kg.tabyl.data.Api
import kg.tabyl.data.ApiException
import kg.tabyl.data.Card
import kg.tabyl.data.Meta
import kg.tabyl.data.OfflineCatalog
import kg.tabyl.data.User
import kg.tabyl.data.asCard
import kg.tabyl.screens.AdScreen
import kg.tabyl.screens.ChatScreen
import kg.tabyl.screens.ChatsScreen
import kg.tabyl.screens.FavoritesScreen
import kg.tabyl.screens.HomeScreen
import kg.tabyl.screens.LoginScreen
import kg.tabyl.screens.PostScreen
import kg.tabyl.screens.ProfileScreen
import kg.tabyl.screens.RecentScreen
import kg.tabyl.screens.PromoteScreen
import kg.tabyl.screens.SearchScreen
import kg.tabyl.screens.SellerScreen
import kg.tabyl.screens.TestPayScreen
import kg.tabyl.ui.Icons
import kg.tabyl.ui.Empty
import kg.tabyl.ui.T
import kg.tabyl.ui.TabylTheme
import kg.tabyl.ui.press
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

sealed interface Route {
    data object Home : Route
    data class Search(val q: String = "", val category: String? = null) : Route
    data class Ad(val id: String) : Route
    data class Login(val next: Route? = null, val register: Boolean = false) : Route
    data class Post(val editId: String? = null) : Route
    data object Favorites : Route
    data object Recent : Route
    data object Chats : Route
    data class Chat(val id: String) : Route
    data object Profile : Route
    data class Seller(val id: String) : Route
    data class Promote(val adId: String) : Route
    data class TestPay(val orderId: String, val amount: Long, val tier: String) : Route
}

/** Everything screens share: the API, reference data, the session and favourites. */
class AppState(val api: Api, private val scope: CoroutineScope) {
    val catalog = OfflineCatalog
    private val guestOwner = "${api.baseUrl}/guest"
    var catalogOwner by mutableStateOf(currentCatalogOwner())
        private set
    var hasSession by mutableStateOf(api.token != null)
        private set
    var meta by mutableStateOf<Meta?>(null)
    var me by mutableStateOf<User?>(null)
    var unread by mutableStateOf(0)
    var favs by mutableStateOf(if (hasSession) emptySet() else guestFavorites())
    private val savingFavorites = mutableSetOf<String>()
    private val favoritesLock = Mutex()
    val stack = mutableStateListOf<Route>(Route.Home)
    var forward by mutableStateOf(true)
    var toast by mutableStateOf<String?>(null)

    val top get() = stack.last()
    val signedIn get() = me != null

    fun go(r: Route) {
        forward = true
        stack.add(r)
    }

    /** Switch tab: the stack restarts at that tab. */
    fun tab(r: Route) {
        forward = true
        stack.clear()
        stack.add(r)
    }

    fun back(): Boolean {
        if (stack.size <= 1) return false
        forward = false
        stack.removeAt(stack.lastIndex)
        return true
    }

    /** Needs an account: go to login and come back afterwards. */
    fun requireLogin(next: Route): Boolean {
        if (signedIn) return true
        go(Route.Login(next))
        return false
    }

    fun photo(id: String) = api.photoUrl(id)
    fun cityName(slug: String) = meta?.cityName(slug) ?: slug

    private fun currentCatalogOwner(): String? =
        if (api.token == null) guestOwner else api.accountId?.let { "${api.baseUrl}/account/$it" }

    private fun guestFavorites(): Set<String> =
        Prefs.get("guestFavs").orEmpty().split(",").filter { it.isNotBlank() }.toSet()

    suspend fun refreshMe() {
        val token = api.token ?: return
        try {
            val profile = api.me()
            if (api.token != token) return
            if (api.accountId != profile.user.id) api.bindAccount(token, profile.user.id)
            if (api.token != token) return
            catalogOwner = currentCatalogOwner()
            me = profile.user
            unread = profile.unread
        } catch (error: CancellationException) {
            throw error
        } catch (error: ApiException) {
            if (error.status == 401) forgetSession(token)
        } catch (_: Exception) {
            // Keep the cache for the saved account while the network is unavailable.
        }
    }

    fun mergeFavs(ids: Collection<String>) {
        favs = favs + ids
    }

    suspend fun loadFavorites(): List<Card> = favoritesLock.withLock {
        val owner = catalogOwner
        val token = api.token
        val cards = if (token != null) {
            try {
                api.favorites().items
            } catch (error: ApiException) {
                if (error.status == 401) forgetSession(token)
                throw error
            }
        } else {
            guestFavorites().mapNotNull { id ->
                try {
                    api.ad(id).asCard()
                } catch (error: ApiException) {
                    if (error.status != 404) throw error
                    catalog.remove(owner, id)
                    null
                }
            }
        }
        if (token != api.token || owner != catalogOwner) return@withLock emptyList()
        if (token != null) favs = cards.map { it.id }.toSet()
        catalog.replaceFavorites(owner, cards)
        cards
    }

    /** Favourites work without an account; on sign-in they move into it. */
    fun toggleFav(card: Card) {
        val owner = catalogOwner
        val token = api.token
        if (token != null && !savingFavorites.add(card.id)) return
        val on = card.id !in favs
        favs = if (on) favs + card.id else favs - card.id
        if (token == null) {
            Prefs.set("guestFavs", favs.joinToString(","))
            scope.launch { favoritesLock.withLock { catalog.setFavorite(owner, card, on) } }
            return
        }
        scope.launch {
            try {
                favoritesLock.withLock {
                    if (api.token != token) return@withLock
                    val saved = api.toggleFavorite(card.id)
                    if (api.token != token) return@withLock
                    favs = if (saved) favs + card.id else favs - card.id
                    catalog.setFavorite(owner, card, saved)
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                if (api.token == token) {
                    favs = if (on) favs - card.id else favs + card.id
                    toast = "Не удалось изменить избранное"
                }
            } finally {
                savingFavorites.remove(card.id)
            }
        }
    }

    suspend fun onSignedIn(user: User) {
        hasSession = true
        catalogOwner = currentCatalogOwner()
        me = user
        favs = emptySet()
        try {
            val guest = guestFavorites()
            if (guest.isNotEmpty()) {
                val existing = api.favorites().items.map { it.id }.toSet()
                guest.filter { it !in existing }.forEach { api.toggleFavorite(it) }
                Prefs.set("guestFavs", null)
                catalog.replaceFavorites(guestOwner, emptyList())
            }
            loadFavorites()
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            // Keep guest favourites for a future successful transfer.
        }
        refreshMe()
    }

    private suspend fun forgetSession(expected: String): Boolean {
        val owner = catalogOwner
        val cleared = try {
            api.clearSession(expected)
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            toast = "Не удалось выйти. Попробуйте ещё раз."
            return false
        }
        if (!cleared) return false
        hasSession = false
        catalogOwner = guestOwner
        me = null
        unread = 0
        favs = guestFavorites()
        scope.launch { catalog.clear(owner) }
        return true
    }

    fun signOut() {
        val token = api.token ?: return
        scope.launch {
            if (!forgetSession(token)) return@launch
            tab(Route.Home)
            runCatching { api.revokeSession(token) }
        }
    }
}

@Composable
fun App(baseUrl: String) {
    setSingletonImageLoaderFactory { ctx -> ImageLoader.Builder(ctx).components { add(KtorNetworkFetcherFactory()) }.build() }
    val scope = rememberCoroutineScope()
    var restored by remember(baseUrl) { mutableStateOf<AppState?>(null) }
    var restoreError by remember(baseUrl) { mutableStateOf(false) }
    var retry by remember(baseUrl) { mutableStateOf(0) }
    LaunchedEffect(baseUrl, retry) {
        restoreError = false
        try {
            restored = AppState(Api.restore(baseUrl), scope)
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            restoreError = true
        }
    }
    val app = restored
    if (app == null) {
        TabylTheme {
            Box(Modifier.fillMaxSize().background(T.page), contentAlignment = Alignment.Center) {
                if (restoreError) Empty("Не удалось открыть Табыл", "Не удалось загрузить данные на устройстве.", "Повторить") { retry++ }
                else Text("Загружаем…", color = T.mut)
            }
        }
        return
    }
    LaunchedEffect(app) {
        launch { runCatching { app.api.meta() }.onSuccess { app.meta = it } }
        app.refreshMe()
        if (app.signedIn) runCatching { app.loadFavorites() }
    }
    BackHandler(enabled = app.stack.size > 1) { app.back() }

    TabylTheme {
        Column(Modifier.fillMaxSize().background(T.page)) {
            Box(Modifier.weight(1f).statusBarsPadding()) {
                AnimatedContent(
                    targetState = app.top,
                    transitionSpec = {
                        val dir = if (app.forward) 1 else -1
                        (slideInHorizontally(tween(260)) { it / 6 * dir } + fadeIn(tween(220))) togetherWith
                            (slideOutHorizontally(tween(260)) { -it / 10 * dir } + fadeOut(tween(160)))
                    },
                    label = "screen",
                ) { r -> Screen(r, app) }
                app.toast?.let { msg ->
                    LaunchedEffect(msg) { kotlinx.coroutines.delay(2600); app.toast = null }
                    Text(
                        msg, color = T.onInk,
                        modifier = Modifier.align(Alignment.BottomCenter).padding(16.dp).clip(RoundedCornerShape(12.dp)).background(T.ink).padding(horizontal = 16.dp, vertical = 12.dp),
                    )
                }
            }
            val r = app.top
            if (r is Route.Home || r is Route.Favorites || r is Route.Chats || r is Route.Profile || r is Route.Search) TabBar(app)
        }
    }
}

@Composable
private fun Screen(r: Route, app: AppState) {
    when (r) {
        Route.Home -> HomeScreen(app)
        is Route.Search -> SearchScreen(app, r)
        is Route.Ad -> AdScreen(app, r.id)
        is Route.Login -> LoginScreen(app, r)
        is Route.Post -> PostScreen(app, r.editId)
        Route.Favorites -> FavoritesScreen(app)
        Route.Recent -> RecentScreen(app)
        Route.Chats -> ChatsScreen(app)
        is Route.Chat -> ChatScreen(app, r.id)
        Route.Profile -> ProfileScreen(app)
        is Route.Seller -> SellerScreen(app, r.id)
        is Route.Promote -> PromoteScreen(app, r.adId)
        is Route.TestPay -> TestPayScreen(app, r)
    }
}

@Composable
private fun TabBar(app: AppState) {
    val top = app.top
    Row(
        Modifier.fillMaxWidth().background(T.bg).border(1.dp, T.line).navigationBarsPadding().padding(horizontal = 8.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceAround, verticalAlignment = Alignment.CenterVertically,
    ) {
        Tab("Главная", Icons.home, top is Route.Home || top is Route.Search) { app.tab(Route.Home) }
        Tab("Избранное", Icons.heart, top is Route.Favorites) { app.tab(Route.Favorites) }
        Box(Modifier.width(54.dp).height(44.dp).clip(RoundedCornerShape(12.dp)).background(T.sun).press({ if (app.requireLogin(Route.Post())) app.go(Route.Post()) }, "Подать объявление"), contentAlignment = Alignment.Center) {
            Icon(Icons.plus, null, tint = T.onSun)
        }
        Tab("Чаты", Icons.chat, top is Route.Chats, badge = app.unread) { if (app.requireLogin(Route.Chats)) app.tab(Route.Chats) }
        Tab("Профиль", Icons.user, top is Route.Profile) { app.tab(Route.Profile) }
    }
}

@Composable
private fun Tab(label: String, icon: ImageVector, on: Boolean, badge: Int = 0, onClick: () -> Unit) {
    Box {
        Column(Modifier.width(64.dp).height(48.dp).press(onClick, label), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Icon(icon, null, Modifier.size(22.dp), tint = if (on) T.fg else T.mut)
            Text(label, fontSize = 11.sp, color = if (on) T.fg else T.mut, fontWeight = if (on) FontWeight.Medium else FontWeight.Normal)
        }
        if (badge > 0) Text(
            "$badge", fontSize = 10.sp, color = T.onInk,
            modifier = Modifier.align(Alignment.TopEnd).padding(end = 12.dp).clip(CircleShape).background(T.ink).padding(horizontal = 5.dp),
        )
    }
}

@Composable
fun MaterialTitle(text: String) = Text(text, style = MaterialTheme.typography.titleLarge)
