// 手機 App 自我測試（網址帶 ?selftest 時執行）：在裝置上實際產生範例並壓縮，結果用 console.log 與 iOS 橋回報。
// iOS：xcrun devicectl device process launch --console --environment-variables '{"XK_SELFTEST":"1"}' --device <id> com.achir.xiaokecompress
import { androidApp, iosApp } from './xiaoke';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function report(kind: string, text: string) {
  console.log(`[selftest] ${kind} ${text}`);
  void iosApp()?.postMessage({ cmd: 'log', args: [`selftest`, `${kind} ${text}`] });
}

async function makePng(): Promise<File> {
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 1200;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `hsl(${i * 9},80%,55%)`;
    g.fillRect(i * 40, 0, 40, 1200);
  }
  g.fillStyle = '#fff';
  g.font = 'bold 120px sans-serif';
  g.fillText('小柯測試圖片', 300, 640);
  const b = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/png'));
  return new File([b], '測試圖片.png', { type: 'image/png' });
}

async function makeWav(): Promise<File> {
  const sr = 44100;
  const n = sr * 10;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((i / sr) * 2 * Math.PI * 440) * 12000, true);
  return new File([buf], '測試聲音.wav', { type: 'audio/wav' });
}

export async function runSelfTest() {
  const app = window.xkApp;
  let ok = 0;
  let fail = 0;
  const check = (name: string, cond: boolean, info = '') => {
    cond ? ok++ : fail++;
    report(cond ? 'PASS' : 'FAIL', `${name}${info ? ` — ${info}` : ''}`);
  };
  try {
    for (let i = 0; i < 50 && !app.ready?.(); i++) await sleep(200);
    report('INFO', `UA ${navigator.userAgent}`);
    report('INFO', `VideoEncoder=${typeof VideoEncoder} AudioEncoder=${typeof AudioEncoder} iOS=${!!iosApp()}`);
    check('網頁版模式', app.web());
    let t0 = performance.now();
    const id = await app.addSample();
    check('產生範例影片', !!id, `${((performance.now() - t0) / 1000).toFixed(1)} 秒・${JSON.stringify(app.items()[0]?.size)} bytes`);
    await app.addFiles([await makePng(), await makeWav()]);
    await sleep(3000);
    check('影片縮圖', !!document.querySelector('#queue li .thumb[style*="background-image"]'));
    check('加入圖片與聲音', app.items().length === 3, app.items().map((x) => `${x.kind}:${x.summary}`).join(' | '));
    app.setMode('quality');
    t0 = performance.now();
    await app.start();
    for (const it of app.items())
      check(`壓縮 ${it.name}`, it.status === 'done' && it.outSize > 0 && it.outSize < it.size, `${it.status} ${(it.size / 1024).toFixed(0)}→${(it.outSize / 1024).toFixed(0)} KB ${it.error} ${it.warnings.join(';')}`);
    report('INFO', `壓縮總時間 ${((performance.now() - t0) / 1000).toFixed(1)} 秒`);
    // 指定大小
    app.setMode('size');
    app.setSetting('targetMB', 3);
    const id2 = await app.addSample();
    await app.start();
    const s = app.items().find((x) => x.id === id2)!;
    check('指定 3 MB', s.status === 'done' && s.outSize < 3 * 1048576 * 1.12, `${(s.outSize / 1048576).toFixed(2)} MB ${s.error}`);
    // 壓縮結果能播放
    const v = document.createElement('video');
    v.muted = true;
    v.src = app.items()[0].out;
    const r = await Promise.race([new Promise((res) => ((v.onloadedmetadata = () => res('meta')), (v.onerror = () => res('error')))), sleep(8000).then(() => 'timeout')]);
    check('壓縮後影片可播放', r === 'meta', `${r} ${v.videoWidth}x${v.videoHeight} ${v.duration?.toFixed(1)}s`);
    check('比較視窗', app.openCompare(app.items()[0].id));
    app.closeDialogs();
    // Android：存到手機（「影片／圖片／音樂/小柯壓縮」）；iOS 會跳分享選單，不在自動測試裡做
    if (androidApp()) {
      for (const it of app.items().slice(0, 3)) {
        try {
          await app.save(it.id);
          check(`存到手機 ${it.name}`, true);
        } catch (e) {
          check(`存到手機 ${it.name}`, false, String((e as Error)?.message ?? e));
        }
      }
    }
    app.setMode('quality');
  } catch (e) {
    fail++;
    report('FAIL', `例外 ${(e as Error)?.stack ?? e}`);
  }
  report('DONE', `${ok} 項通過，${fail} 項失敗`);
}
