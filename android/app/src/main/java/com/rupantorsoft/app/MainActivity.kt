package com.rupantorsoft.app

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import com.rupantorsoft.app.databinding.ActivityMainBinding

/**
 * The whole app is one screen: rupantorsoft.com in a WebView, wrapped in
 * native pieces (splash, bottom tabs, pull to refresh, offline screen, back
 * navigation, deep links). Pages on rupantorsoft.com stay in the app; every
 * other link opens in the browser or the app that handles it.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var syncingTabs = false
    private var lastBackPress = 0L
    private var pageReady = false

    private val pickFiles =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            fileCallback?.onReceiveValue(
                WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            )
            fileCallback = null
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        // Keep the splash up until the first page has drawn (or 3 s at most).
        val started = SystemClock.uptimeMillis()
        splash.setKeepOnScreenCondition {
            !pageReady && SystemClock.uptimeMillis() - started < SPLASH_MAX_MS
        }
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(ContextCompat.getColor(this, R.color.ink_900)),
        )
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        applyInsets()
        setUpWebView()
        setUpTabs()
        setUpRefresh()
        setUpBack()
        binding.retryButton.setOnClickListener { retry() }

        val restored = savedInstanceState?.let { binding.webView.restoreState(it) } != null
        if (!restored) open(urlFromIntent(intent) ?: HOME_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        urlFromIntent(intent)?.let { open(it) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        binding.webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        binding.webView.onResume()
    }

    override fun onPause() {
        binding.webView.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onDestroy() {
        binding.webView.destroy()
        super.onDestroy()
    }

    /* ---------- Layout ---------- */

    private fun applyInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(binding.root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            val keyboardOpen = insets.isVisible(WindowInsetsCompat.Type.ime())
            // Hide the tabs while typing so the form field stays visible.
            binding.bottomNav.isVisible = !keyboardOpen
            view.setPadding(bars.left, bars.top, bars.right, if (keyboardOpen) ime.bottom else 0)
            insets
        }
    }

    /* ---------- WebView ---------- */

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUpWebView() {
        val web = binding.webView
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true // Supabase keeps the login session in localStorage.
            loadWithOverviewMode = true
            useWideViewPort = true
            builtInZoomControls = false
            setSupportMultipleWindows(false) // target="_blank" opens in place.
            mediaPlaybackRequiresUserGesture = true
            allowFileAccess = false
            allowContentAccess = false
            userAgentString = "$userAgentString RupantorsoftApp/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptCookie(true)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                handleNavigation(request.url)

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                binding.progress.isVisible = true
            }

            override fun onPageFinished(view: WebView, url: String?) {
                binding.progress.isVisible = false
                binding.swipeRefresh.isRefreshing = false
                pageReady = true
            }

            override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                url?.let { syncTab(Uri.parse(it)) }
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) showError()
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, newProgress: Int) {
                binding.progress.setProgressCompat(newProgress, true)
                if (newProgress >= 100) binding.progress.isVisible = false
            }

            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    pickFiles.launch(Intent.createChooser(params.createIntent(), getString(R.string.choose_file)))
                    true
                } catch (e: ActivityNotFoundException) {
                    fileCallback = null
                    false
                }
            }
        }

        web.setDownloadListener { url, _, _, _, _ -> openExternally(Uri.parse(url)) }
    }

    /** Returns true when the WebView should not load [uri] itself. */
    private fun handleNavigation(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase()
        if (scheme != "http" && scheme != "https") {
            openExternally(uri)
            return true
        }
        val host = uri.host?.lowercase().orEmpty()
        return when {
            host in SITE_HOSTS -> false
            // Supabase email links (confirm, reset) redirect back to the site.
            host == SUPABASE_HOST && !isOAuthStart(uri) -> false
            else -> {
                openInBrowser(uri)
                true
            }
        }
    }

    /** Google blocks sign-in inside WebViews, so OAuth goes to the browser. */
    private fun isOAuthStart(uri: Uri) = uri.path.orEmpty().startsWith("/auth/v1/authorize")

    private fun open(url: String) {
        hideError()
        binding.webView.settings.cacheMode =
            if (isOnline()) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_CACHE_ELSE_NETWORK
        binding.webView.loadUrl(url)
    }

    private fun retry() {
        val current = binding.webView.url
        if (current.isNullOrEmpty() || current == "about:blank") open(HOME_URL) else open(current)
    }

    private fun showError() {
        binding.errorTitle.setText(if (isOnline()) R.string.error_title else R.string.offline_title)
        binding.errorView.isVisible = true
        binding.swipeRefresh.isRefreshing = false
        binding.progress.isVisible = false
        pageReady = true
    }

    private fun hideError() {
        binding.errorView.isVisible = false
    }

    private fun isOnline(): Boolean {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return true
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    /* ---------- Links outside the site ---------- */

    private fun openInBrowser(uri: Uri) {
        val colors = CustomTabColorSchemeParams.Builder()
            .setToolbarColor(ContextCompat.getColor(this, R.color.ink_950))
            .build()
        try {
            CustomTabsIntent.Builder()
                .setDefaultColorSchemeParams(colors)
                .setShowTitle(true)
                .build()
                .launchUrl(this, uri)
        } catch (e: ActivityNotFoundException) {
            openExternally(uri)
        }
    }

    private fun openExternally(uri: Uri) {
        val intent = if (uri.scheme == "intent") {
            runCatching { Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME) }.getOrNull()
                ?.apply { addCategory(Intent.CATEGORY_BROWSABLE); component = null; selector = null }
        } else {
            Intent(Intent.ACTION_VIEW, uri)
        }
        try {
            if (intent != null) startActivity(intent) else throw ActivityNotFoundException()
        } catch (e: ActivityNotFoundException) {
            val fallback = intent?.getStringExtra("browser_fallback_url")
            if (fallback != null) {
                openInBrowser(Uri.parse(fallback))
            } else {
                Toast.makeText(this, R.string.no_app_for_link, Toast.LENGTH_SHORT).show()
            }
        }
    }

    /* ---------- Deep links ---------- */

    /** https://rupantorsoft.com/… and rupantorsoft://… both open that page. */
    private fun urlFromIntent(intent: Intent?): String? {
        val data = intent?.data ?: return null
        return when (data.scheme?.lowercase()) {
            "https", "http" -> if (data.host.orEmpty().lowercase() in SITE_HOSTS) {
                data.buildUpon().scheme("https").build().toString()
            } else null
            "rupantorsoft" -> {
                val path = listOfNotNull(data.host, data.path?.trim('/'))
                    .filter { it.isNotEmpty() }
                    .joinToString("/")
                val query = data.encodedQuery?.let { "?$it" }.orEmpty()
                val fragment = data.encodedFragment?.let { "#$it" }.orEmpty()
                "$SITE_ORIGIN/$path$query$fragment"
            }
            else -> null
        }
    }

    /* ---------- Bottom tabs ---------- */

    private fun setUpTabs() {
        binding.bottomNav.setOnItemSelectedListener { item ->
            if (!syncingTabs) TAB_URLS[item.itemId]?.let { open(it) }
            true
        }
        binding.bottomNav.setOnItemReselectedListener { item ->
            // Tapping the current tab again returns to its start page.
            TAB_URLS[item.itemId]?.let { open(it) }
        }
    }

    private fun syncTab(uri: Uri) {
        if (uri.host.orEmpty().lowercase() !in SITE_HOSTS) return
        val path = uri.path.orEmpty()
        val id = when {
            path.startsWith("/saas/postpilot/login") ||
                path.startsWith("/saas/postpilot/signup") ||
                path.startsWith("/saas/postpilot/dashboard") -> R.id.nav_account
            path.startsWith("/saas/postpilot") -> R.id.nav_postpilot
            path.startsWith("/saas") -> R.id.nav_software
            else -> R.id.nav_home
        }
        if (binding.bottomNav.selectedItemId != id) {
            syncingTabs = true
            binding.bottomNav.selectedItemId = id
            syncingTabs = false
        }
    }

    /* ---------- Pull to refresh ---------- */

    private fun setUpRefresh() {
        with(binding.swipeRefresh) {
            setColorSchemeColors(ContextCompat.getColor(context, R.color.brand_400))
            setProgressBackgroundColorSchemeColor(ContextCompat.getColor(context, R.color.ink_800))
            // Only pull to refresh when the page is scrolled to the top.
            setOnChildScrollUpCallback { _, _ -> binding.webView.canScrollVertically(-1) }
            setOnRefreshListener {
                if (binding.errorView.isVisible) retry() else binding.webView.reload()
            }
        }
    }

    /* ---------- Back button ---------- */

    private fun setUpBack() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val web = binding.webView
                when {
                    web.canGoBack() -> {
                        hideError()
                        web.goBack()
                    }
                    SystemClock.uptimeMillis() - lastBackPress < BACK_EXIT_WINDOW_MS -> finish()
                    else -> {
                        lastBackPress = SystemClock.uptimeMillis()
                        Toast.makeText(this@MainActivity, R.string.press_back_again, Toast.LENGTH_SHORT).show()
                    }
                }
            }
        })
    }

    private companion object {
        const val SITE_ORIGIN = "https://rupantorsoft.com"
        const val HOME_URL = "$SITE_ORIGIN/"
        val SITE_HOSTS = setOf("rupantorsoft.com", "www.rupantorsoft.com")
        const val SUPABASE_HOST = "byekvckxvsqsxpsiefzl.supabase.co"
        const val SPLASH_MAX_MS = 3000L
        const val BACK_EXIT_WINDOW_MS = 2000L

        val TAB_URLS = mapOf(
            R.id.nav_home to HOME_URL,
            R.id.nav_software to "$SITE_ORIGIN/saas",
            R.id.nav_postpilot to "$SITE_ORIGIN/saas/postpilot",
            // The login page sends signed-in users straight to the dashboard.
            R.id.nav_account to "$SITE_ORIGIN/saas/postpilot/login/",
        )
    }
}
