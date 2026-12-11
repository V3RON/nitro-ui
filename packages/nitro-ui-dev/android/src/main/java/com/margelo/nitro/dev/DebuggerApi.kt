package com.margelo.nitro.dev

import android.util.Log
import com.facebook.proguard.annotations.DoNotStrip
import com.margelo.nitro.core.NitroDebug

@DoNotStrip
internal object DebuggerApi : NitroDebug.Backend {
  @DoNotStrip
  @JvmStatic
  fun install() {
    NitroDebug.install(this)
  }

  override fun registerDomain(domain: String, handler: NitroDebug.Handler): Boolean =
    nativeRegister(domain.utf8(), RequestCallback(handler))

  /** Serves `Platform`, a name that [registerDomain] refuses so that no library can take it. */
  fun registerPlatformDomain(handler: NitroDebug.Handler): Boolean = nativeRegisterPlatform(RequestCallback(handler))

  override fun emit(domain: String, event: String, json: String?) =
    nativeEmit(domain.utf8(), event.utf8(), json?.utf8())

  override fun isEnabled(domain: String): Boolean = nativeIsEnabled(domain.utf8())

  override fun setEnabledListener(domain: String, listener: ((Boolean) -> Unit)?) =
    nativeSetEnabledListener(domain.utf8(), listener?.let(::EnabledCallback))

  override fun addBlob(ticket: Long, data: ByteArray): Int = nativeAddBlob(ticket, data)
  override fun succeed(ticket: Long, json: String) = nativeSuccess(ticket, json.utf8())
  override fun fail(ticket: Long, message: String) = nativeFailure(ticket, message.utf8())

  @JvmStatic private external fun nativeRegister(domain: ByteArray, handler: RequestCallback): Boolean
  @JvmStatic private external fun nativeRegisterPlatform(handler: RequestCallback): Boolean
  @JvmStatic private external fun nativeEmit(domain: ByteArray, event: ByteArray, params: ByteArray?)
  @JvmStatic private external fun nativeIsEnabled(domain: ByteArray): Boolean
  @JvmStatic private external fun nativeSetEnabledListener(domain: ByteArray, listener: EnabledCallback?)
  @JvmStatic private external fun nativeAddBlob(ticket: Long, data: ByteArray): Int
  @JvmStatic private external fun nativeSuccess(ticket: Long, json: ByteArray)
  @JvmStatic private external fun nativeFailure(ticket: Long, message: ByteArray)

  @DoNotStrip
  private class RequestCallback(private val handler: NitroDebug.Handler) {
    @DoNotStrip
    fun onRequest(method: ByteArray, params: ByteArray, ticket: Long) {
      val reply = NitroDebug.Reply(DebuggerApi, ticket)
      try {
        handler.handle(String(method, Charsets.UTF_8), String(params, Charsets.UTF_8), reply)
      } catch (error: Throwable) {
        reply.failure(error.message ?: error.javaClass.name)
      }
    }
  }

  @DoNotStrip
  private class EnabledCallback(private val listener: (Boolean) -> Unit) {
    @DoNotStrip
    fun onEnabled(enabled: Boolean) {
      try {
        listener(enabled)
      } catch (error: Throwable) {
        Log.w(LOG_TAG, "A debugger enabled listener threw.", error)
      }
    }
  }
}
