package kg.tabyl.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import kg.tabyl.AppState
import kg.tabyl.Route
import kg.tabyl.data.AdDetail
import kg.tabyl.data.ApiException
import kg.tabyl.data.Card
import kg.tabyl.data.NBSP
import kg.tabyl.data.allowsOfflineFallback
import kg.tabyl.data.asCard
import kg.tabyl.data.attrText
import kg.tabyl.data.count
import kg.tabyl.data.formatNumber
import kg.tabyl.data.formatPhone
import kg.tabyl.data.lastSeen
import kg.tabyl.data.relativeTime
import kg.tabyl.data.somHint
import kg.tabyl.openUrl
import kg.tabyl.ui.Avatar
import kg.tabyl.ui.Btn
import kg.tabyl.ui.Divider
import kg.tabyl.ui.Empty
import kg.tabyl.ui.ErrorLine
import kg.tabyl.ui.Gap
import kg.tabyl.ui.Heart
import kg.tabyl.ui.IconBtn
import kg.tabyl.ui.Icons
import kg.tabyl.ui.Kind
import kg.tabyl.ui.PriceSticker
import kg.tabyl.ui.T
import kg.tabyl.ui.TopBar
import kg.tabyl.ui.press
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private val STATUS = mapOf(
    "pending" to "На проверке у модератора — пока его видите только вы",
    "rejected" to "Отклонено модератором", "sold" to "Продано", "closed" to "Снято с публикации",
)

@Composable
fun AdScreen(app: AppState, id: String) {
    val owner = app.catalogOwner
    var data by remember(owner, id) { mutableStateOf<AdDetail?>(null) }
    var summary by remember(owner, id) { mutableStateOf<Card?>(null) }
    var offline by remember(owner, id) { mutableStateOf(false) }
    var loading by remember(owner, id) { mutableStateOf(true) }
    var error by remember(owner, id) { mutableStateOf<String?>(null) }
    var phone by remember(owner, id) { mutableStateOf<String?>(null) }
    var reportOpen by remember(owner, id) { mutableStateOf(false) }
    var reportPending by remember(owner, id) { mutableStateOf(false) }
    var reportError by remember(owner, id) { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun submitReport(reason: String) {
        if (reportPending) return
        reportPending = true
        reportError = null
        scope.launch {
            try {
                app.api.report("ad", id, reason)
                reportOpen = false
                app.toast = "Спасибо, модератор посмотрит"
            } catch (error: CancellationException) {
                throw error
            } catch (error: ApiException) {
                reportError = error.message
            } catch (_: Exception) {
                reportError = "Не удалось отправить жалобу. Попробуйте ещё раз."
            } finally {
                reportPending = false
            }
        }
    }

    suspend fun load() {
        loading = true
        error = null
        try {
            if (data == null && summary == null) {
                data = app.catalog.viewed(owner, id)
                if (data == null) summary = app.catalog.favorite(owner, id)
                offline = data != null || summary != null
            }
            val listing = app.api.ad(id)
            if (owner != app.catalogOwner) return
            data = listing
            summary = null
            offline = false
            if (listing.favorite) app.mergeFavs(listOf(id))
            app.catalog.saveViewed(owner, listing)
            if (id in app.favs) app.catalog.setFavorite(owner, listing.asCard(), true)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            offline = e.allowsOfflineFallback() && (data != null || summary != null)
            if (!offline) {
                data = null
                summary = null
                if (e is ApiException && e.status == 404) app.catalog.remove(owner, id)
            }
            error = if (e.allowsOfflineFallback()) "Подключитесь к интернету, чтобы открыть объявление." else e.message
        } finally {
            loading = false
        }
    }
    LaunchedEffect(owner, id) { load() }
    val d = data
    val ad = d?.ad ?: summary ?: return Column(Modifier.fillMaxSize()) {
        TopBar("Объявление", { app.back() })
        if (loading) Text("Загружаем…", Modifier.padding(12.dp), color = T.mut)
        else Empty("Не удалось открыть объявление", error.orEmpty(), "Повторить") { scope.launch { load() } }
    }
    val photos = d?.photos ?: listOfNotNull(ad.photo)
    val cat = app.meta?.category(ad.category)

    fun withPhone(then: (String) -> Unit) {
        if (!app.requireLogin(Route.Ad(id))) return
        phone?.let(then) ?: scope.launch { runCatching { app.api.phone(id) }.onSuccess { phone = it; then(it) }.onFailure { app.toast = it.message } }
    }

    Column(Modifier.fillMaxSize().background(T.bg)) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState())) {
            Box {
                val pager = rememberPagerState { photos.size.coerceAtLeast(1) }
                HorizontalPager(pager, Modifier.fillMaxWidth().aspectRatio(4f / 3f).background(T.field)) { i ->
                    photos.getOrNull(i)?.let { p ->
                        AsyncImage(app.api.photoUrl(p.id, if (d == null) 640 else 1280), if (i == 0) ad.title else null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                    } ?: Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Без фото", color = T.mut) }
                }
                Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    IconBtn(Icons.back, "Назад", { app.back() }, bg = T.bg.copy(alpha = .92f))
                    if (!offline) Heart(id in app.favs, { app.toggleFav(ad.copy(photo = photos.firstOrNull())) }, size = 44.dp, bg = T.bg.copy(alpha = .92f))
                }
                if (photos.size > 1) Text(
                    "${pager.currentPage + 1} / ${photos.size}", color = Color.White, style = MaterialTheme.typography.labelSmall.copy(color = Color.White),
                    modifier = Modifier.align(Alignment.BottomEnd).padding(end = 12.dp, bottom = 30.dp).clip(RoundedCornerShape(8.dp)).background(Color.Black.copy(alpha = .55f)).padding(horizontal = 8.dp, vertical = 3.dp),
                )
            }
            Column(
                Modifier.offset(y = (-20).dp).clip(RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp)).background(T.bg).padding(horizontal = 16.dp, vertical = 18.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (offline) {
                    Text("Сохранённая копия", style = MaterialTheme.typography.titleSmall)
                    if (!loading) Btn("Обновить", { scope.launch { load() } }, kind = Kind.Field)
                }
                STATUS[ad.status]?.let { Text(it, style = MaterialTheme.typography.bodySmall.copy(color = T.fg), modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(T.field).padding(10.dp)) }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    PriceSticker(ad.price, ad.currency, big = true)
                    somHint(ad.price, ad.currency)?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    if (ad.negotiable && (ad.price ?: 0) > 0) Text("торг", style = MaterialTheme.typography.bodySmall)
                }
                Text(ad.title, style = MaterialTheme.typography.titleLarge)
                Text(
                    "${app.cityName(ad.city)}${if (ad.district.isNotBlank()) ", ${ad.district}" else ""} · ${relativeTime(ad.createdAt)} · ${count(ad.views, "просмотр", "просмотра", "просмотров")}",
                    style = MaterialTheme.typography.bodySmall,
                )
                val specs = buildList {
                    ad.condition?.let { add("Состояние" to if (it == "new") "Новое" else "Б/у") }
                    cat?.attrs?.forEach { a ->
                        val v = ad.attrs.attrText(a.key) ?: return@forEach
                        when (a.kind) {
                            "bool" -> if (v == "true") add(a.label to "Да")
                            "number" -> add(a.label to ((v.toDoubleOrNull()?.let { n -> if (n >= 10000) formatNumber(n.toLong()) else v.removeSuffix(".0").replace('.', ',') } ?: v) + (a.unit?.let { "$NBSP$it" } ?: "")))
                            else -> add(a.label to v)
                        }
                    }
                }
                if (specs.isNotEmpty()) {
                    Divider()
                    specs.chunked(2).forEach { row ->
                        Row(Modifier.fillMaxWidth()) {
                            row.forEach { (k, v) ->
                                Column(Modifier.weight(1f)) {
                                    Text(k, style = MaterialTheme.typography.bodySmall)
                                    Text(v, style = MaterialTheme.typography.bodyLarge)
                                }
                            }
                            if (row.size == 1) Box(Modifier.weight(1f))
                        }
                    }
                    Divider()
                }
                if (ad.description.isNotBlank()) Text(ad.description, style = MaterialTheme.typography.bodyLarge)
                if (!offline && d != null) Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).press({ app.go(Route.Seller(d.seller.id)) }).padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Avatar(d.seller.name, 48.dp)
                    Column(Modifier.weight(1f)) {
                        Text(d.seller.name.ifBlank { "Продавец" }, style = MaterialTheme.typography.titleSmall)
                        Text(
                            (if (d.seller.rating.count > 0) "★$NBSP${d.seller.rating.avg.toString().replace('.', ',')} · ${count(d.seller.rating.count.toLong(), "отзыв", "отзыва", "отзывов")} · " else "") + lastSeen(d.seller.lastSeenAt),
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    Icon(Icons.next, null, tint = T.mut)
                }
                if (!offline) phone?.let { Text("${formatPhone(it)} — скажите, что нашли на Табыле", style = MaterialTheme.typography.bodyMedium) }
                Text("Не переводите предоплату. Встречайтесь в людных местах и проверяйте товар до оплаты.", style = MaterialTheme.typography.bodySmall)
                if (!offline && d != null && !d.mine && ad.status == "active") {
                    Text("Пожаловаться", style = MaterialTheme.typography.bodySmall, modifier = Modifier.press({
                        if (!reportPending) {
                            reportOpen = !reportOpen
                            reportError = null
                        }
                    }).padding(vertical = 8.dp))
                    if (reportOpen) Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        ErrorLine(reportError)
                        if (reportPending) Text("Отправляем жалобу…", style = MaterialTheme.typography.bodySmall)
                        listOf("Мошенничество", "Товар продан", "Неверная цена", "Запрещённый товар", "Дубликат", "Оскорбления", "Другое").forEach { reason ->
                            Btn(reason, onClick = { submitReport(reason) }, kind = Kind.Field, enabled = !reportPending)
                        }
                    }
                }
                Gap(8.dp)
            }
        }
        // bottom actions
        if (!offline && d != null) {
            Row(
                Modifier.fillMaxWidth().background(T.bg).navigationBarsPadding().padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically,
            ) {
                if (d.mine) {
                    if (ad.status == "active") Btn("Продвинуть", { app.go(Route.Promote(id)) }, Modifier.weight(1f), kind = Kind.Sun)
                    Btn("Изменить", { app.go(Route.Post(id)) }, Modifier.weight(1f), kind = Kind.Field)
                    val next = if (ad.status == "active") "sold" else "active"
                    Btn(if (next == "sold") "Продано" else "Вернуть", {
                        scope.launch { runCatching { app.api.setStatus(id, next) }.onSuccess { load() }.onFailure { app.toast = it.message } }
                    }, kind = Kind.Field)
                } else if (ad.status == "active") {
                    if (d.seller.hasPhone) {
                        IconBtn(Icons.phone, "Позвонить", { withPhone { openUrl("tel:$it") } }, bg = T.field, size = 52.dp)
                        IconBtn(Icons.wa, "Написать в WhatsApp", { withPhone { openUrl("https://wa.me/${it.removePrefix("+")}") } }, bg = T.field, size = 52.dp)
                    }
                    Btn("Написать", {
                        if (app.requireLogin(Route.Ad(id))) scope.launch {
                            runCatching { app.api.startChat(id) }.onSuccess { app.go(Route.Chat(it)) }.onFailure { app.toast = it.message }
                        }
                    }, Modifier.weight(1f).size(52.dp))
                }
            }
        }
    }
}
