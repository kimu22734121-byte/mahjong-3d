// Windows版のアイコン build/icon.png を作る。
// 使い方：npm start でサーバーを起動してから node tools/build-icon.cjs build/icon.png
const { chromium } = require('playwright');
const fs = require('fs');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('http://localhost:8080/README.md');
  const b64 = await page.evaluate(async () => {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/fonts/fonts.css'; document.head.appendChild(link);
    await new Promise((r) => setTimeout(r, 300));
    await document.fonts.load('900 120px "Noto Serif JP"', '麻雀3D');
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    const rr = (X, Y, W, H, R) => { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); };
    // 木のフチ
    const wood = x.createLinearGradient(0, 0, S, S); wood.addColorStop(0, '#6b3f22'); wood.addColorStop(0.5, '#4a2914'); wood.addColorStop(1, '#2e180b');
    rr(8, 8, S - 16, S - 16, 100); x.fillStyle = wood; x.fill();
    // 緑のフェルト
    const felt = x.createRadialGradient(S / 2, S * 0.42, 30, S / 2, S / 2, S * 0.62);
    felt.addColorStop(0, '#2f8a63'); felt.addColorStop(1, '#14503a');
    rr(34, 34, S - 68, S - 68, 78); x.fillStyle = felt; x.fill();
    x.strokeStyle = 'rgba(255,220,150,0.35)'; x.lineWidth = 3; rr(34, 34, S - 68, S - 68, 78); x.stroke();
    // 牌
    const W = 290, H = 370, X = (S - W) / 2, Y = 52;
    x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 26; x.shadowOffsetY = 14;
    rr(X, Y + 36, W, H, 32); x.fillStyle = '#4fa6dc'; x.fill();
    x.shadowColor = 'transparent';
    rr(X, Y + 24, W, H, 32); x.fillStyle = '#86c8ee'; x.fill();
    const face = x.createLinearGradient(0, Y, 0, Y + H); face.addColorStop(0, '#ffffff'); face.addColorStop(1, '#ece6d6');
    rr(X, Y, W, H, 32); x.fillStyle = face; x.fill();
    x.strokeStyle = 'rgba(0,0,0,0.08)'; x.lineWidth = 2; x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    // 麻雀
    x.fillStyle = '#16603f';
    x.font = '900 112px "Noto Serif JP"';
    x.fillText('麻雀', S / 2, Y + 108);
    // 3D
    x.fillStyle = '#c8202b';
    x.font = '900 178px "Noto Serif JP"';
    x.fillText('3D', S / 2, Y + 262);
    return c.toDataURL('image/png').split(',')[1];
  });
  fs.writeFileSync(process.argv[2], Buffer.from(b64, 'base64'));
  await browser.close();
})();
