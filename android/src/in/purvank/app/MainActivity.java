package in.purvank.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/** Opens the Purvank site as an app. Screenshots are blocked while an exam is open. */
public class MainActivity extends Activity {
    private static final String HOST = "purvank.onrender.com";
    private static final String HOME = "https://" + HOST + "/";
    private static final int PICK = 7;
    private static final String OFFLINE = "<!doctype html><meta name=viewport content='width=device-width'><body style='font-family:sans-serif;background:#0C3B2E;color:#fff;text-align:center;padding:28vh 24px'><h2>No connection</h2><p>Check your internet, then try again. Answers you gave in an exam are kept on this phone.</p><p><a href='" + HOME + "home' style='display:inline-block;background:#FFD93B;color:#0F2820;padding:14px 28px;border-radius:10px;text-decoration:none'>Try again</a></p>";
    private WebView web;
    private ValueCallback<Uri[]> picking;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFFF2F8F4);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " PurvankApp/2");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);

        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return leavesApp(Uri.parse(url)); }
            @Override public void doUpdateVisitedHistory(WebView v, String url, boolean reload) { guard(url); }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadDataWithBaseURL(HOME, OFFLINE, "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(i, PICK); return true; } catch (ActivityNotFoundException e) { picking = null; return false; }
            }
        });
        web.setDownloadListener(new DownloadListener() {
            @Override public void onDownloadStart(String url, String ua, String disposition, String mime, long size) { download(url, ua, disposition, mime); }
        });
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    /** Our own pages stay in the app. WhatsApp, phone, email and other sites open in their own apps. */
    private boolean leavesApp(Uri u) {
        if ("https".equals(u.getScheme()) && HOST.equalsIgnoreCase(u.getHost())) return false;
        String k = u.getScheme();
        if (!"https".equals(k) && !"http".equals(k) && !"tel".equals(k) && !"mailto".equals(k) && !"whatsapp".equals(k)) return true;
        try { startActivity(new Intent("tel".equals(k) ? Intent.ACTION_DIAL : "mailto".equals(k) ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, u)); }
        catch (ActivityNotFoundException e) { say("No app on this phone can open that."); }
        return true;
    }

    private void guard(String url) {
        String path = url == null ? null : Uri.parse(url).getPath();
        boolean exam = path != null && path.startsWith("/exam/");
        int f = WindowManager.LayoutParams.FLAG_SECURE | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        if (exam) getWindow().addFlags(f); else getWindow().clearFlags(f);
    }

    private void download(String url, String ua, String disposition, String mime) {
        Uri u = Uri.parse(url);
        if (!"https".equals(u.getScheme()) || !HOST.equalsIgnoreCase(u.getHost())) { say("Open the website in a browser to save this."); return; }
        try {
            String name = URLUtil.guessFileName(url, disposition, mime);
            DownloadManager.Request r = new DownloadManager.Request(u);
            r.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
            r.addRequestHeader("User-Agent", ua);
            r.setTitle(name);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            if (Build.VERSION.SDK_INT >= 29) r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
            else r.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, name);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
            say("Downloading " + name);
        } catch (RuntimeException e) { say("This file could not be downloaded."); }
    }

    private void say(String m) { Toast.makeText(this, m, Toast.LENGTH_LONG).show(); }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK) { super.onActivityResult(code, result, data); return; }
        if (picking != null) picking.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
        picking = null;
    }

    @Override public void onBackPressed() {
        String url = web.getUrl();
        if (url != null && url.contains("/exam/")) { say("Submit your exam before leaving."); return; }
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
