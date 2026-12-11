package com.margelo.nitro.dev

import android.util.Log
import java.io.EOFException
import java.io.File
import java.io.IOException
import java.net.ConnectException
import java.net.HttpURLConnection
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.URL
import java.net.UnknownHostException
import java.util.concurrent.Executors
import org.json.JSONObject

internal const val LOG_TAG = "NitroUIDev"

/** The dev client, with either the app bundle or the reason it failed to build. */
sealed interface DevBundleLoad {
  val serverURL: String
  val client: File

  class Ready(override val serverURL: String, override val client: File, val app: File, val fromCache: Boolean) : DevBundleLoad

  class BuildError(override val serverURL: String, override val client: File, val title: String, val message: String) :
    DevBundleLoad
}

/** Owns the selected Debug server across reloads, and loads its scripts. */
object DevSession {
  val downloads = Executors.newSingleThreadExecutor()
  internal var pendingServer: Pair<String, Boolean>? = null
  internal var serverURL: String? = null
  internal var fromCache = false
  internal var appLoaded = false
  private lateinit var directory: File

  /** Opens a server from the launcher, which may pick one without showing its list. */
  fun showLauncher(cacheDirectory: File, onOpen: (String, Boolean) -> Unit) {
    directory = cacheDirectory.resolve("NitroUIDev")
    SavedBundles.directory = directory.resolve("Bundles")
    Launcher.show(onOpen, null)
  }

  fun hideLauncher() {
    Launcher.hide()
  }

  /** Loads both scripts, from the saved bundle if asked or if the server is unreachable. */
  fun load(serverURL: String, useSavedBundle: Boolean): DevBundleLoad {
    Debugger.connect(serverURL)
    val saved = if (useSavedBundle) SavedBundles.files(serverURL) else null
    if (saved != null) return DevBundleLoad.Ready(serverURL, saved.client, saved.app, fromCache = true)
    try {
      return download(serverURL)
    } catch (error: IOException) {
      if (isUnreachable(error) == false) throw error
      val fallback = SavedBundles.files(serverURL) ?: throw error
      return DevBundleLoad.Ready(serverURL, fallback.client, fallback.app, fromCache = true)
    }
  }

  /** Call it before running the dev client, which reads the selected server. */
  fun prepare(serverURL: String, fromCache: Boolean) {
    this.serverURL = serverURL
    this.fromCache = fromCache
    appLoaded = false
  }

  fun markAppLoaded() {
    appLoaded = true
    Launcher.markAppLoaded()
  }

  /** Saves both scripts once the app has run them, so the server can be offline next time. */
  fun save(load: DevBundleLoad.Ready) {
    // A test run's server is the harness's own, so its bundle stays out of the saved list.
    if (load.fromCache || load.serverURL == Launcher.testServerURL) return
    downloads.execute {
      runCatching { SavedBundles.save(load.client, load.app, load.serverURL) }
        .onFailure { error -> Log.w(LOG_TAG, "Could not save the Debug bundle.", error) }
    }
  }

  private fun download(serverURL: String): DevBundleLoad {
    val downloads = directory.resolve("Downloads")
    downloads.mkdirs()
    val client = downloads.resolve("client.js")
    val clientStatus = download(URL("$serverURL/client.js"), client, timeout = 8_000)
    if (clientStatus != HttpURLConnection.HTTP_OK) throw IOException("$serverURL/client.js returned HTTP $clientStatus")
    val app = downloads.resolve("app.js")
    val appStatus = download(URL("$serverURL/app.js?platform=android"), app, timeout = 60_000)
    // The dev server answers a failed build with HTTP 500 and a JSON description.
    if (appStatus == HttpURLConnection.HTTP_INTERNAL_ERROR) {
      val error = JSONObject(app.readText())
      return DevBundleLoad.BuildError(serverURL, client, error.getString("title"), error.getString("message"))
    }
    if (appStatus != HttpURLConnection.HTTP_OK) throw IOException("$serverURL/app.js returned HTTP $appStatus")
    return DevBundleLoad.Ready(serverURL, client, app, fromCache = false)
  }

  private fun download(url: URL, file: File, timeout: Int): Int {
    val connection = url.openConnection() as HttpURLConnection
    connection.connectTimeout = timeout
    connection.readTimeout = timeout
    try {
      val status = connection.responseCode
      val body = if (status < 400) connection.inputStream else connection.errorStream
      // The old runtime can still map the previous file, so the download replaces it only once complete.
      val partial = file.resolveSibling("${file.name}.download")
      body.use { input -> partial.outputStream().use { output -> input.copyTo(output) } }
      if (partial.renameTo(file) == false) throw IOException("Could not save ${file.name}.")
      return status
    } finally {
      connection.disconnect()
    }
  }

  // The errors that mean the server can't be reached. `adb reverse` without a server closes the connection
  // right away, which HttpURLConnection reports as an IOException caused by an EOFException.
  private fun isUnreachable(error: IOException): Boolean =
    error is ConnectException || error is SocketTimeoutException || error is UnknownHostException ||
      error is NoRouteToHostException || error.cause is EOFException
}
