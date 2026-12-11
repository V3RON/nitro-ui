package com.margelo.nitro.dev

import android.annotation.SuppressLint
import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Log
import androidx.core.content.edit
import com.margelo.nitro.core.NitroDebugIntegration
import java.net.URI
import java.util.UUID

/** Connects a Debug app to the debugger of its dev server. */
object Debugger {
  private var started = false
  private var pendingIntegrations = emptyList<NitroDebugIntegration>()

  /**
   * Call it on the main thread while [activity] is visible. [loadLibrary] loads the native library, which holds the
   * debugger's core, and runs in the background. [integrations] register when the debugger first reaches a dev server.
   * Further calls do nothing.
   */
  fun start(activity: Activity, loadLibrary: () -> Unit, integrations: List<NitroDebugIntegration> = emptyList()) {
    if (started) return
    started = true
    activity.application.registerActivityLifecycleCallbacks(ForegroundCallbacks(activity, DebuggerSocket::setForeground))
    val context = activity.applicationContext
    DebuggerSocket.post {
      loadLibrary()
      PlatformDebugDomain.start(context)
      setIdentity(context)
      pendingIntegrations = integrations
    }
  }

  internal fun registerIntegrations() {
    val integrations = pendingIntegrations
    pendingIntegrations = emptyList()
    for (integration in integrations) {
      try {
        integration.register()
      } catch (error: Throwable) {
        Log.w(LOG_TAG, "A debugger integration threw.", error)
      }
    }
  }

  /** Stays connected to the server at [serverURL] until another one is passed in. */
  internal fun connect(serverURL: String) {
    // The bundle download reports a malformed URL.
    val server = runCatching { URI(serverURL) }.getOrNull() ?: return
    val authority = server.rawAuthority ?: return
    val scheme = if (server.scheme.equals("https", ignoreCase = true)) "wss" else "ws"
    DebuggerSocket.connect("$scheme://$authority/debugger/device")
  }

  private fun setIdentity(context: Context) {
    DebuggerNative.nativeSetIdentity(
      context.packageName.utf8(),
      stableId(context).utf8(),
      deviceName(context).utf8(),
      Build.MODEL.utf8(),
      Build.VERSION.RELEASE.utf8(),
      systemProperty("ro.boot.qemu.avd_name")?.utf8(),
      android.os.Process.myPid(),
    )
  }

  @SuppressLint("HardwareIds")
  private fun stableId(context: Context): String {
    val androidId = Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
    if (!androidId.isNullOrEmpty()) return androidId
    val preferences = context.getSharedPreferences("NitroUIDev", Context.MODE_PRIVATE)
    preferences.getString("debuggerStableId", null)?.let { return it }
    val created = UUID.randomUUID().toString()
    preferences.edit { putString("debuggerStableId", created) }
    return created
  }

  private fun deviceName(context: Context): String =
    Settings.Global.getString(context.contentResolver, "device_name")?.takeIf { it.isNotEmpty() } ?: Build.MODEL

  @SuppressLint("PrivateApi")
  private fun systemProperty(name: String): String? = runCatching {
    val properties = Class.forName("android.os.SystemProperties")
    properties.getMethod("get", String::class.java).invoke(null, name) as String
  }.getOrNull()?.takeIf { it.isNotEmpty() }
}

private class ForegroundCallbacks(visible: Activity, private val changed: (Boolean) -> Unit) :
  Application.ActivityLifecycleCallbacks {
  // The first Activity started before these callbacks were registered.
  private val startedActivities = hashSetOf(visible)
  private var foreground = true

  override fun onActivityStarted(activity: Activity) {
    startedActivities.add(activity)
    update(true)
  }

  override fun onActivityStopped(activity: Activity) {
    if (startedActivities.remove(activity) && startedActivities.isEmpty() && !activity.isChangingConfigurations) {
      update(false)
    }
  }

  private fun update(value: Boolean) {
    if (foreground == value) return
    foreground = value
    changed(value)
  }

  override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
  override fun onActivityResumed(activity: Activity) = Unit
  override fun onActivityPaused(activity: Activity) = Unit
  override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
  override fun onActivityDestroyed(activity: Activity) = Unit
}

internal fun String.utf8(): ByteArray = toByteArray(Charsets.UTF_8)
