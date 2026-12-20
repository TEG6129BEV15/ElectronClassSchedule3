// 强调色派生（与 index.html 内同名函数保持同一公式）：
// 用户只选基础色（色相意图），深浅两套界面各自生成可读文字色。
// 浅色压暗并保证对浅灰白底 4.5:1；深色适度提亮、限制饱和度避免荧光。

export function normalizeHexColor(value) {
  const text = String(value || '').trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toUpperCase();
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : '';
}

function rgbToHsl(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: h * 360, s: s * 100, l: l * 100 };
}

function hslToHex(h, s, l) {
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`.toUpperCase();
}

function relativeLuminance(hex) {
  const channel = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const r = channel(parseInt(hex.slice(1, 3), 16));
  const g = channel(parseInt(hex.slice(3, 5), 16));
  const b = channel(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// theme: 'light' | 'dark'；无效输入返回空串。
// lightBg 传实际浅色基底（壁纸色相派生），对比度按真实底色校正。
export function adaptAccentColor(baseColor, theme, lightBg = '#F7F8F7') {
  const base = normalizeHexColor(baseColor);
  if (!base) return '';
  const { h, s, l } = rgbToHsl(base);
  const light = theme === 'light';
  const isYellow = h >= 35 && h <= 70;
  let hue = h;
  let nextL;
  let nextS;
  if (light) {
    if (isYellow) {
      // 亮黄 / 金色在浅色底一律派生为深琥珀，避免亮黄糊成一片
      hue = 33;
      nextS = 90;
      nextL = 36;
    } else if (h < 15 || h > 345) {
      // 红色保持清晰的朱红，避免压成暗砖红
      nextS = Math.min(88, Math.max(70, s));
      nextL = 46;
    } else if (h >= 90 && h <= 165) {
      // 绿色收在深绿区间，避免荧光绿
      nextS = Math.min(78, Math.max(62, s));
      nextL = 30;
    } else {
      nextS = Math.min(85, Math.max(55, s));
      nextL = l > 72 ? 40 : Math.min(44, Math.max(32, l));
    }
  } else {
    nextS = Math.min(88, Math.max(52, s));
    nextL = Math.min(78, Math.max(58, l < 45 ? 66 : l));
  }
  let out = hslToHex(hue, nextS, nextL);
  const bg = light ? lightBg : '#1F1F1F';
  const need = light ? 4.5 : 3;
  for (let i = 0; i < 14 && contrastRatio(out, bg) < need; i += 1) {
    nextL = light ? Math.max(10, nextL - 2) : Math.min(92, nextL + 2);
    out = hslToHex(hue, nextS, nextL);
  }
  return out;
}

// 计算当前组件最终使用的深浅文字色（设置页预览与主窗口逻辑一致）
export function resolveAccentColors(options, lightBg = '#F7F8F7') {
  const base = normalizeHexColor(options?.color) || '';
  const auto = options?.autoAdapt !== false;
  const lightOverride = normalizeHexColor(options?.colorLight) || '';
  const darkOverride = normalizeHexColor(options?.colorDark) || '';
  return {
    base,
    auto,
    light: auto ? adaptAccentColor(base, 'light', lightBg) : (lightOverride || base),
    dark: auto ? adaptAccentColor(base, 'dark') : (darkOverride || base),
  };
}
