package com.margelo.nitro.dev

import android.util.Log
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

private const val RETRY_MILLIS = 2_000L
private const val MAX_RETRY_MILLIS = 10_000L
private const val ATTEMPT_MILLIS = 5_000L
private const val CLOSE_MILLIS = 1_000L

internal object DebuggerSocket : DebuggerWebSocket.Listener {
  private val queue = Executors.newSingleThreadScheduledExecutor { task ->
    Thread(task, "nitro-debugger-socket").apply { isDaemon = true }
  }

  private var url: String? = null
  @Volatile private var current: DebuggerWebSocket? = null
  private var lastId = 0L
  private var retry = 0L
  private var retryMillis = RETRY_MILLIS
  private var foreground = true
  private var lastFailure: String? = null

  fun connect(url: String) = post { connectOnQueue(url) }

  fun setForeground(value: Boolean) = post {
    foreground = value
    if (!value) {
      retry++
      return@post
    }
    retryMillis = RETRY_MILLIS
    if (current == null) open()
  }

  fun send(socket: Long, opcode: Int, payload: ByteArray) {
    val connection = current ?: return
    if (connection.id == socket) connection.send(opcode, payload)
  }

  fun close(socket: Long, code: Int, reason: String) = post {
    val connection = current
    if (connection != null && connection.id == socket) lost(connection, "closed with $code $reason", code, reason)
  }

  override fun opened(connection: DebuggerWebSocket) = post {
    if (connection.dropped) return@post
    lastFailure = null
    Debugger.registerIntegrations()
    connection.core = DebuggerNative.nativeOpened(connection.id, connection.url.utf8())
    if (connection.core == 0L) return@post
    retryMillis = RETRY_MILLIS
    Log.i(LOG_TAG, "connected to ${connection.url}")
  }

  override fun text(connection: DebuggerWebSocket, bytes: ByteArray) = post {
    if (!connection.dropped) DebuggerNative.nativeText(connection.core, bytes)
  }

  override fun binary(connection: DebuggerWebSocket, bytes: ByteArray) = post {
    if (!connection.dropped) DebuggerNative.nativeBinary(connection.core, bytes)
  }

  override fun pong(connection: DebuggerWebSocket, payload: ByteArray) = post {
    if (!connection.dropped) DebuggerNative.nativePong(connection.core, payload)
  }

  override fun ended(connection: DebuggerWebSocket, why: String) = post { lost(connection, why) }

  // A dev server without the debugger answers 404. It stays that way, so the next attempt waits for the app to open
  // a server again or to return to the foreground.
  override fun refused(connection: DebuggerWebSocket) = post {
    if (connection.dropped) return@post
    Log.i(LOG_TAG, "${connection.url} has no debugger (HTTP 404)")
    drop(connection, DebuggerWebSocket.GOING_AWAY, "")
  }

  private fun connectOnQueue(target: String) {
    retryMillis = RETRY_MILLIS
    if (target == url && current != null) return
    lastFailure = null
    current?.let { drop(it, DebuggerWebSocket.GOING_AWAY, "another dev server") }
    if (!DebuggerWebSocket.accepts(target)) {
      url = null
      retry++
      Log.w(LOG_TAG, "The debugger requires an http dev server on Android.")
      return
    }
    url = target
    open()
  }

  private fun open() {
    retry++
    val connection = DebuggerWebSocket(++lastId, url ?: return, ATTEMPT_MILLIS.toInt(), this)
    current = connection
    connection.start()
    schedule(ATTEMPT_MILLIS) {
      if (current === connection && connection.core == 0L) lost(connection, "no answer in ${ATTEMPT_MILLIS / 1000} s")
    }
  }

  private fun drop(connection: DebuggerWebSocket, code: Int, reason: String) {
    if (connection.dropped) return
    connection.dropped = true
    if (current === connection) current = null
    if (connection.core == 0L) {
      connection.abort()
    } else {
      connection.close(code, reason)
      schedule(CLOSE_MILLIS) { connection.abort() }
      DebuggerNative.nativeClosed(connection.core)
    }
  }

  private fun lost(
    connection: DebuggerWebSocket,
    why: String,
    code: Int = DebuggerWebSocket.GOING_AWAY,
    reason: String = "",
  ) {
    if (connection.dropped) return
    val wasCurrent = current === connection
    val wasOpen = connection.core != 0L
    if (wasOpen || why != lastFailure) {
      Log.i(LOG_TAG, "${if (wasOpen) "lost" else "cannot reach"} ${connection.url}: $why")
      lastFailure = if (wasOpen) null else why
    }
    drop(connection, code, reason)
    if (wasCurrent && foreground) scheduleRetry()
  }

  private fun scheduleRetry() {
    val ticket = ++retry
    schedule(retryMillis) { if (ticket == retry && current == null) open() }
    retryMillis = minOf(retryMillis * 2, MAX_RETRY_MILLIS)
  }

  fun post(task: () -> Unit) {
    queue.execute(guarded(task))
  }

  private fun schedule(delayMillis: Long, task: () -> Unit) {
    queue.schedule(guarded(task), delayMillis, TimeUnit.MILLISECONDS)
  }

  private fun guarded(task: () -> Unit) = Runnable {
    try {
      task()
    } catch (error: Throwable) {
      Log.e(LOG_TAG, "socket task failed", error)
    }
  }
}
