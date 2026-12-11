package com.margelo.nitro.dev

import com.facebook.proguard.annotations.DoNotStrip

/** The calls between the debugger's native core and its socket. */
@DoNotStrip
internal object DebuggerNative {
  @JvmStatic external fun nativeSetIdentity(
    appId: ByteArray,
    stableId: ByteArray,
    name: ByteArray,
    model: ByteArray,
    osVersion: ByteArray,
    avdName: ByteArray?,
    pid: Int,
  )

  @JvmStatic external fun nativeOpened(socket: Long, url: ByteArray): Long

  @JvmStatic external fun nativeText(connection: Long, text: ByteArray)

  @JvmStatic external fun nativeBinary(connection: Long, frame: ByteArray)

  @JvmStatic external fun nativePong(connection: Long, payload: ByteArray)

  @JvmStatic external fun nativeClosed(connection: Long)

  @DoNotStrip @JvmStatic fun sendText(socket: Long, text: ByteArray) = DebuggerSocket.send(socket, DebuggerWebSocket.TEXT, text)

  @DoNotStrip @JvmStatic fun sendBinary(socket: Long, frame: ByteArray) =
    DebuggerSocket.send(socket, DebuggerWebSocket.BINARY, frame)

  @DoNotStrip @JvmStatic fun sendPing(socket: Long, payload: ByteArray) =
    DebuggerSocket.send(socket, DebuggerWebSocket.PING, payload)

  @DoNotStrip @JvmStatic fun close(socket: Long, code: Int, reason: ByteArray) =
    DebuggerSocket.close(socket, code, String(reason, Charsets.UTF_8))
}
