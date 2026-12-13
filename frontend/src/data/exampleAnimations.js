export const DEFAULT_ANIMATION_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Geometric Motion Scene</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #090b12;
      font-family: system-ui, -apple-system, sans-serif;
    }
    .stage {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at 50% 45%, #192340 0%, #090b12 72%);
    }
    .orbit {
      position: relative;
      width: 340px;
      height: 340px;
      border-radius: 50%;
      border: 1px solid rgba(148, 163, 184, 0.25);
      animation: spin 5s linear forwards;
    }
    .orb {
      position: absolute;
      top: -18px;
      left: 50%;
      transform: translateX(-50%);
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: #38bdf8;
      box-shadow: 0 0 32px rgba(56, 189, 248, 0.75);
    }
    .core {
      position: absolute;
      inset: 70px;
      border-radius: 28px;
      background: linear-gradient(135deg, #3b82f6, #8b5cf6);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-size: 30px;
      font-weight: 700;
      letter-spacing: 0.08em;
      animation: pulseCore 5s cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }
    @keyframes spin {
      0% { transform: rotate(0deg) scale(0.85); opacity: 0; }
      15% { opacity: 1; }
      85% { opacity: 1; }
      100% { transform: rotate(360deg) scale(1); opacity: 1; }
    }
    @keyframes pulseCore {
      0% { transform: scale(0.6) rotate(-12deg); opacity: 0; }
      25% { transform: scale(1.06) rotate(0deg); opacity: 1; }
      75% { transform: scale(1) rotate(0deg); opacity: 1; }
      100% { transform: scale(0.95) rotate(6deg); opacity: 0.9; }
    }
  </style>
</head>
<body>
  <div class="stage">
    <div class="orbit">
      <div class="orb"></div>
      <div class="core">STUDIO</div>
    </div>
  </div>
</body>
</html>`;
