package kr.hwaseong.rentcar;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/**
 * 화성렌트카 — 라이브 웹(https://jisun0914-dotcom.github.io/hwaseong-rentcar-/)을 그대로 불러오는 껍데기 앱.
 *
 * 웹을 고치면 앱은 다음에 열 때 최신 화면을 그대로 받아 옵니다(APK 재설치 불필요).
 * 여기서는 웹만으로는 안 되는 세 가지만 얹습니다.
 *   1) 📲 앱 설치 버튼 숨기기
 *   2) 계약서 이미지를 카톡·문자로 바로 보내기(안드로이드 공유창) + 사진첩 저장
 *   3) 오프라인 안내 화면에서 "다시 시도"
 * 실제 처리는 HwaseongNative.java 가 하고, 화면 쪽 코드는 assets/hw-shim.js 입니다.
 */
public class MainActivity extends BridgeActivity {

    private HwaseongNative hwaseongNative;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Bridge bridge = this.bridge;
        if (bridge == null) return;

        WebView webView = bridge.getWebView();
        if (webView == null) return;

        hwaseongNative = new HwaseongNative(this, webView);
        webView.addJavascriptInterface(hwaseongNative, "HwaseongNative");

        bridge.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageLoaded(WebView view) {
                    injectShim();
                }

                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    injectShim();
                }
            }
        );
    }

    /** 화면이 그려질 때마다 hw-shim.js 를 넣습니다(여러 번 넣어도 한 번만 동작). */
    private void injectShim() {
        try {
            if (hwaseongNative == null || bridge == null) return;
            WebView view = bridge.getWebView();
            if (view == null) return;
            String js = hwaseongNative.shim();
            if (js == null || js.isEmpty()) return;
            view.evaluateJavascript(js, null);
        } catch (Exception e) {
            // 화면 주입 실패는 앱을 멈추지 않습니다. (버튼 숨김·공유만 빠짐)
        }
    }
}
