package kr.hwaseong.rentcar;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * 웹(assets/hw-shim.js)과 안드로이드 사이의 다리.
 *
 * 웹은 계약서 이미지를 만들면 base64 를 384KB 씩 나눠 begin → chunk… → end 로 넘기고,
 * 마지막에 save()(사진첩 저장) 또는 share()(카톡·문자 공유창)를 부릅니다.
 * 큰 이미지도 한 번에 넘기지 않아 WebView 브리지가 버티지 못하는 일이 없습니다.
 */
public class HwaseongNative {

    private static final String TAG = "HwaseongNative";
    private static final String LIVE_URL = "https://jisun0914-dotcom.github.io/hwaseong-rentcar-/";
    private static final String FOLDER = "화성렌트카";

    private final Activity activity;
    private final WebView webView;

    private final ByteArrayOutputStream buffer = new ByteArrayOutputStream();
    private String pendingName;
    private String pendingMime;

    private final List<File> stagedFiles = new ArrayList<>();
    private final List<String> stagedMimes = new ArrayList<>();
    private final List<String> stagedNames = new ArrayList<>();

    private String shimJs;

    public HwaseongNative(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    /** assets/hw-shim.js 내용(한 번만 읽어 둡니다). */
    public String shim() {
        if (shimJs == null) {
            try (InputStream is = activity.getAssets().open("hw-shim.js")) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
                shimJs = bos.toString("UTF-8");
            } catch (Exception e) {
                Log.e(TAG, "shim 읽기 실패: " + e.getMessage());
                shimJs = "";
            }
        }
        return shimJs;
    }

    // ── 파일 받기 ────────────────────────────────────────────────────────────

    @JavascriptInterface
    public synchronized void begin(String name, String mime) {
        buffer.reset();
        pendingName = sanitize(name);
        pendingMime = (mime == null || mime.trim().isEmpty()) ? guessMime(pendingName) : mime;
    }

    @JavascriptInterface
    public synchronized void chunk(String base64) {
        if (base64 == null || base64.isEmpty()) return;
        try {
            buffer.write(Base64.decode(base64, Base64.DEFAULT));
        } catch (Exception e) {
            Log.w(TAG, "chunk 실패: " + e.getMessage());
        }
    }

    @JavascriptInterface
    public synchronized void end() {
        try {
            File dir = new File(activity.getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) {
                Log.w(TAG, "공유 폴더를 만들지 못했습니다");
            }
            String name = (pendingName == null || pendingName.isEmpty()) ? ("file-" + System.currentTimeMillis() + ".png") : pendingName;
            File out = new File(dir, name);
            if (stagedFiles.contains(out)) {
                out = new File(dir, System.currentTimeMillis() + "_" + name);
            }
            FileOutputStream fos = new FileOutputStream(out);
            buffer.writeTo(fos);
            fos.close();
            buffer.reset();

            stagedFiles.add(out);
            stagedNames.add(out.getName());
            stagedMimes.add(pendingMime == null ? "application/octet-stream" : pendingMime);
        } catch (Exception e) {
            Log.e(TAG, "end 실패: " + e.getMessage());
        } finally {
            pendingName = null;
        }
    }

    // ── 사진첩·다운로드에 저장 ────────────────────────────────────────────────

    @JavascriptInterface
    public synchronized void save() {
        if (stagedFiles.isEmpty()) return;

        int ok = 0;
        boolean legacy = false;
        for (int i = 0; i < stagedFiles.size(); i++) {
            File f = stagedFiles.get(i);
            String mime = stagedMimes.get(i);
            String name = stagedNames.get(i);
            if (Build.VERSION.SDK_INT >= 29) {
                if (saveToMediaStore(f, mime, name)) ok++;
            } else {
                if (saveToAppFolder(f, mime, name)) {
                    ok++;
                    legacy = true;
                }
            }
        }
        clearStaged();

        if (ok == 0) {
            toast("이미지를 저장하지 못했습니다");
        } else if (legacy) {
            toast(ok + "개 저장했습니다 (사진 폴더 > " + FOLDER + ")");
        }
    }

    private boolean saveToMediaStore(File file, String mime, String name) {
        boolean isImage = mime != null && mime.startsWith("image/");
        Uri collection = isImage
            ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(
                MediaStore.MediaColumns.RELATIVE_PATH,
                isImage ? Environment.DIRECTORY_PICTURES + "/" + FOLDER : Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER
            );
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);

            Uri uri = activity.getContentResolver().insert(collection, values);
            if (uri == null) return false;

            OutputStream os = activity.getContentResolver().openOutputStream(uri);
            if (os == null) return false;
            copy(file, os);

            ContentValues done = new ContentValues();
            done.put(MediaStore.MediaColumns.IS_PENDING, 0);
            activity.getContentResolver().update(uri, done, null, null);
            return true;
        } catch (Exception e) {
            Log.e(TAG, "MediaStore 저장 실패(" + name + "): " + e.getMessage());
            return false;
        }
    }

    private boolean saveToAppFolder(File file, String mime, String name) {
        try {
            boolean isImage = mime != null && mime.startsWith("image/");
            File dir = new File(
                activity.getExternalFilesDir(isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS),
                FOLDER
            );
            if (!dir.exists() && !dir.mkdirs()) return false;
            File out = new File(dir, name);
            FileOutputStream fos = new FileOutputStream(out);
            copy(file, fos);
            return true;
        } catch (Exception e) {
            Log.e(TAG, "앱 폴더 저장 실패(" + name + "): " + e.getMessage());
            return false;
        }
    }

    // ── 공유창(카톡·문자·모바일팩스 등) ────────────────────────────────────────

    @JavascriptInterface
    public synchronized void share(final String title, final String text) {
        if (stagedFiles.isEmpty()) return;

        final ArrayList<Uri> uris = new ArrayList<>();
        String type = "image/*";
        for (int i = 0; i < stagedFiles.size(); i++) {
            String mime = stagedMimes.get(i);
            if (mime == null || !mime.startsWith("image/")) type = mime;
            try {
                uris.add(FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", stagedFiles.get(i)));
            } catch (Exception e) {
                Log.e(TAG, "공유 URI 실패: " + e.getMessage());
            }
        }
        final String shareType = type == null || type.isEmpty() ? "*/*" : type;
        if (uris.isEmpty()) {
            toast("보낼 파일을 준비하지 못했습니다");
            clearStaged();
            return;
        }
        clearStaged();

        activity.runOnUiThread(() -> {
            try {
                Intent send = new Intent(uris.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND);
                send.setType(shareType);
                if (uris.size() > 1) {
                    send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                } else {
                    send.putExtra(Intent.EXTRA_STREAM, uris.get(0));
                }
                if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
                if (title != null && !title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                Intent chooser = Intent.createChooser(send, "보낼 앱 선택");
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                activity.startActivity(chooser);
            } catch (Exception e) {
                Log.e(TAG, "공유창 실패: " + e.getMessage());
                toast("공유창을 열지 못했습니다. 사진첩에 저장해 주세요");
            }
        });
    }

    // ── 그 밖 ────────────────────────────────────────────────────────────────

    /** 오프라인 화면의 "다시 시도" — 웹 주소를 다시 불러옵니다. */
    @JavascriptInterface
    public void reloadApp() {
        activity.runOnUiThread(() -> {
            try {
                if (webView != null) webView.loadUrl(LIVE_URL);
            } catch (Exception e) {
                Log.e(TAG, "다시 열기 실패: " + e.getMessage());
            }
        });
    }

    @JavascriptInterface
    public void toastMessage(final String message) {
        toast(message);
    }

    // ── 도우미 ────────────────────────────────────────────────────────────────

    private void clearStaged() {
        stagedFiles.clear();
        stagedNames.clear();
        stagedMimes.clear();
    }

    private void toast(final String message) {
        activity.runOnUiThread(() -> {
            try {
                Toast.makeText(activity, message, Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                // 무시
            }
        });
    }

    private static void copy(File file, OutputStream os) throws Exception {
        try (InputStream is = new java.io.FileInputStream(file)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
        } finally {
            try {
                os.close();
            } catch (Exception e) {
                // 무시
            }
        }
    }

    private static String sanitize(String name) {
        if (name == null) return null;
        String n = name.replaceAll("[\\\\/:*?\"<>|\\s]", "_").trim();
        if (n.isEmpty()) return null;
        return n.length() > 120 ? n.substring(n.length() - 120) : n;
    }

    private static String guessMime(String name) {
        if (name == null) return "application/octet-stream";
        String n = name.toLowerCase();
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if (n.endsWith(".csv")) return "text/csv";
        return "application/octet-stream";
    }
}
