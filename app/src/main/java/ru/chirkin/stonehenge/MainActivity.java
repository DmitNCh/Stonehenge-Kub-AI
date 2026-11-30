// © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
package ru.chirkin.stonehenge;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;

public class MainActivity extends Activity {
    private WebView webView;
    private ServerSocket serverSocket;
    private volatile boolean running = true;
    private int port = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        startLocalCoopServer();

        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        webView.setWebViewClient(new WebViewClient());
        setContentView(webView);

        // Ждём старта локального сокета 127.0.0.1 и открываем контур
        while (port == 0) {
            try { Thread.sleep(15); } catch (InterruptedException ignored) {}
        }
        webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
    }

    private void startLocalCoopServer() {
        new Thread(() -> {
            try {
                serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
                port = serverSocket.getLocalPort();
                while (running) {
                    Socket client = serverSocket.accept();
                    new Thread(() -> handleClient(client)).start();
                }
            } catch (Exception ignored) {}
        }).start();
    }

    private void handleClient(Socket client) {
        try (Socket c = client;
             BufferedReader in = new BufferedReader(new InputStreamReader(c.getInputStream()));
             OutputStream out = c.getOutputStream()) {

            String reqLine = in.readLine();
            if (reqLine == null || reqLine.isEmpty()) return;
            String[] parts = reqLine.split(" ");
            String path = parts.length > 1 ? parts[1] : "/index.html";
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            if (path.equals("/") || path.isEmpty()) path = "/index.html";
            if (path.startsWith("/")) path = path.substring(1);

            // Читаем остальные заголовки запроса до пустой строки
            String line;
            while ((line = in.readLine()) != null && !line.isEmpty()) {}

            byte[] body;
            String status = "200 OK";
            String mime = "text/plain; charset=utf-8";
            if (path.endsWith(".html")) mime = "text/html; charset=utf-8";
            else if (path.endsWith(".js")) mime = "application/javascript; charset=utf-8";
            else if (path.endsWith(".wasm")) mime = "application/wasm";

            try (InputStream is = getAssets().open(path)) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int r;
                while ((r = is.read(buf)) != -1) bos.write(buf, 0, r);
                body = bos.toByteArray();
            } catch (Exception nf) {
                status = "404 Not Found";
                body = new byte[0];
            }

            String headers = "HTTP/1.1 " + status + "\r\n" +
                    "Content-Type: " + mime + "\r\n" +
                    "Content-Length: " + body.length + "\r\n" +
                    "Cross-Origin-Opener-Policy: same-origin\r\n" +
                    "Cross-Origin-Embedder-Policy: require-corp\r\n" +
                    "Cross-Origin-Resource-Policy: same-origin\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "Connection: close\r\n\r\n";

            out.write(headers.getBytes("UTF-8"));
            out.write(body);
            out.flush();
        } catch (Exception ignored) {}
    }

    @Override
    protected void onDestroy() {
        running = false;
        try { if (serverSocket != null) serverSocket.close(); } catch (Exception ignored) {}
        super.onDestroy();
    }
}
