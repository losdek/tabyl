package kg.tabyl.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kg.tabyl.AppState
import kg.tabyl.data.ApiException
import kg.tabyl.ui.Btn
import kg.tabyl.ui.ErrorLine
import kg.tabyl.ui.Kind
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

internal enum class ReportTarget(val type: String, val title: String, val reasons: List<String>) {
    Message("message", "Жалоба на сообщение", listOf("Спам", "Оскорбления", "Мошенничество", "Другое")),
    Profile("user", "Жалоба на профиль", listOf("Мошенник", "Спам", "Оскорбления", "Другое")),
}

@Composable
internal fun ReportDialog(app: AppState, id: String, target: ReportTarget, onClose: () -> Unit) {
    var pending by remember(id, target) { mutableStateOf(false) }
    var error by remember(id, target) { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = { if (!pending) onClose() },
        title = { Text(target.title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ErrorLine(error)
                if (pending) Text("Отправляем жалобу…")
                target.reasons.forEach { reason ->
                    Btn(reason, onClick = {
                        if (!pending) {
                            pending = true
                            error = null
                            scope.launch {
                                try {
                                    app.api.report(target.type, id, reason)
                                    app.toast = "Спасибо, модератор посмотрит"
                                    onClose()
                                } catch (cancelled: CancellationException) {
                                    throw cancelled
                                } catch (failure: ApiException) {
                                    error = failure.message
                                } catch (_: Exception) {
                                    error = "Не удалось отправить жалобу. Попробуйте ещё раз."
                                } finally {
                                    pending = false
                                }
                            }
                        }
                    }, modifier = Modifier.fillMaxWidth(), kind = Kind.Field, enabled = !pending)
                }
            }
        },
        confirmButton = { Btn("Отмена", onClose, kind = Kind.Field, enabled = !pending) },
    )
}
