package com.chryspar.chryspar_mobile

import android.content.Intent
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterFragmentActivity() {
  private var deepLinkChannel: MethodChannel? = null
  private var initialLink: String? = null

  override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    initialLink = intent?.dataString
    val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "chryspar/deep_link")
    deepLinkChannel = channel
    channel.setMethodCallHandler { call, result ->
      if (call.method == "getInitialLink") {
        val link = initialLink
        initialLink = null
        result.success(link)
      } else {
        result.notImplemented()
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    val link = intent.dataString
    if (link != null) {
      deepLinkChannel?.invokeMethod("onDeepLink", link)
    }
  }
}
