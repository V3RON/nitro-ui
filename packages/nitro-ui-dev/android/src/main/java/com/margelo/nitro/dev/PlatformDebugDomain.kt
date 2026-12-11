package com.margelo.nitro.dev

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.core.content.ContextCompat
import com.margelo.nitro.core.NitroDebug
import java.util.TimeZone
import org.json.JSONArray
import org.json.JSONObject

internal object PlatformDebugDomain {
  private const val DOMAIN = "Platform"

  fun start(context: Context) {
    val registered = DebuggerApi.registerPlatformDomain { method, _, reply ->
      when (method) {
        "Platform.getLocale" -> reply.success(localeJSON(context))
        else -> reply.failure("MethodNotFound: $method")
      }
    }
    if (!registered) return

    val actions = IntentFilter(Intent.ACTION_LOCALE_CHANGED).apply {
      addAction(Intent.ACTION_TIMEZONE_CHANGED)
    }
    ContextCompat.registerReceiver(context, object : BroadcastReceiver() {
      override fun onReceive(context: Context, intent: Intent) {
        if (NitroDebug.isEnabled(DOMAIN)) NitroDebug.emit(DOMAIN, "localeChanged", localeJSON(context))
      }
    }, actions, ContextCompat.RECEIVER_NOT_EXPORTED)
  }

  private fun localeJSON(context: Context): String {
    val locales = context.resources.configuration.locales
    val languages = JSONArray()
    for (index in 0 until locales.size()) languages.put(locales[index].toLanguageTag())
    return JSONObject()
      .put("locale", locales[0].toLanguageTag())
      .put("preferredLanguages", languages)
      .put("timeZone", TimeZone.getDefault().id)
      .toString()
  }
}
