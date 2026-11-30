// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
package ru.chirkin.stonehenge;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (url.startsWith("https://stonehenge.kub/")) {
                    String path = url.substring("https://stonehenge.kub/".length());
                    if (path.isEmpty()) path = "index.html";
                    String mime = "text/plain";
                    if (path.endsWith(".html")) mime = "text/html";
                    else if (path.endsWith(".js")) mime = "application/javascript";
                    else if (path.endsWith(".wasm")) mime = "application/wasm";

                    try {
                        InputStream is = getAssets().open(path);
                        Map<String, String> headers = new HashMap<>();
                        headers.put("Cross-Origin-Opener-Policy", "same-origin");
                        headers.put("Cross-Origin-Embedder-Policy", "require-corp");
                        headers.put("Cross-Origin-Resource-Policy", "same-origin");
                        headers.put("Cache-Control", "no-store");
                        return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, is);
                    } catch (Exception e) {
                        return null;
                    }
                }
                return super.shouldInterceptRequest(view, req);
            }
        });

        setContentView(webView);
        webView.loadUrl("https://stonehenge.kub/index.html");
    }
}
