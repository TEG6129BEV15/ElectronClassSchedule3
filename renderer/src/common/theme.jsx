import { useEffect, useState } from 'react';
import { makeStaticStyles, makeStyles, tokens } from '@fluentui/react-components';
// WinUI 3 外观层：只加载 token / 控件映射。
// 不加载主题包的 base.css —— 它通过远程 URL 引入 Segoe UI Variable Web 字体，
// 本项目要求 Electron 离线使用系统字体。
import '@pstrikez/fluent-winui-theme/winui.css';
import { fluentComponents, useWinuiTheme } from '@pstrikez/fluent-winui-theme';
import { FONT_MONO, FONT_TEXT } from './fonts.js';

const { FluentProvider } = fluentComponents;

// 文档级基础样式（Griffel 静态样式，不引入外部 CSS 文件）：
// 与主题包 base.css 中我们实际用到的部分等价，但字体全部走系统字体。
const useGlobalStyles = makeStaticStyles({
  '*, *::before, *::after': {
    boxSizing: 'border-box',
  },
  ':root': {
    colorScheme: 'light dark',
    // ===== 浅色材质（对齐 Win11 浅色设置）=====
    // 窗口 Mica 会透出壁纸；浅色下先铺一层高明度去饱和的“洗色层”，
    // 只留下约 6% 的壁纸染色，避免整窗发黄绿。
    '--app-window-wash': 'rgba(248, 249, 251, 0.94)',
    // 材质不可用时的窗口底色（浅色）
    '--app-window-base': '#F3F4F6',
    // 侧栏：比主背景略深一点的浅灰白，基本不透明，独立成一层
    '--app-sidebar-surface': 'rgba(238, 241, 245, 0.92)',
    // 卡片：近白、高不透明度，比背景更亮（不再用黑色压暗叠层）
    '--app-card-surface': 'rgba(255, 255, 255, 0.88)',
    '--app-card-border': 'rgba(9, 30, 66, 0.08)',
    '--app-card-shadow': '0 1px 2px rgba(9, 30, 66, 0.04)',
    // 控件（输入框 / 下拉框）描边
    '--app-control-border': '#D9DEE5',
    '--app-selection-surface': 'rgba(9, 30, 66, 0.045)',
    // 导航选中指示条：浅色 Win11 蓝、深色亮蓝
    '--nav-indicator-color': '#0078D4',
    // Win11 现代滚动条：无箭头、透明轨道、圆角滑块
    '--app-scrollbar-thumb': 'rgba(0, 0, 0, 0.26)',
    '--app-scrollbar-thumb-hover': 'rgba(0, 0, 0, 0.42)',
    '--app-scrollbar-thumb-active': 'rgba(0, 0, 0, 0.56)',
  },
  'html[data-theme="dark"]': {
    // 深色保持现有 Mica 透出，不铺洗色层、侧栏保持透明
    '--app-window-wash': 'transparent',
    '--app-window-base': '#202020',
    '--app-sidebar-surface': 'transparent',
    '--app-card-surface': 'rgba(255, 255, 255, 0.045)',
    '--app-card-border': 'rgba(255, 255, 255, 0.08)',
    '--app-card-shadow': 'none',
    '--app-control-border': 'rgba(255, 255, 255, 0.1)',
    '--app-selection-surface': 'rgba(255, 255, 255, 0.06)',
    '--nav-indicator-color': '#60CDFF',
    '--app-scrollbar-thumb': 'rgba(255, 255, 255, 0.28)',
    '--app-scrollbar-thumb-hover': 'rgba(255, 255, 255, 0.5)',
    '--app-scrollbar-thumb-active': 'rgba(255, 255, 255, 0.66)',
  },
  'html, body': {
    margin: 0,
    padding: 0,
  },
  body: {
    fontFamily: FONT_TEXT,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightRegular,
  },
  // ===== Win11 现代滚动条 =====
  // 去掉经典系统滚动条与上下箭头，轨道透明，滑块 6px 圆角条（8px 槽宽内留 1px 视觉留白）。
  // 只作用于可滚动容器，不额外占位，也不会出现浅灰宽轨。
  '::-webkit-scrollbar': {
    width: '8px',
    height: '8px',
  },
  '::-webkit-scrollbar-button': {
    display: 'none',
    width: 0,
    height: 0,
  },
  '::-webkit-scrollbar-track': {
    backgroundColor: 'transparent',
    border: 'none',
  },
  '::-webkit-scrollbar-thumb': {
    backgroundColor: 'var(--app-scrollbar-thumb)',
    borderRadius: tokens.borderRadiusCircular,
    border: '1px solid transparent',
    backgroundClip: 'content-box',
    minHeight: '24px',
  },
  '::-webkit-scrollbar-thumb:hover': {
    backgroundColor: 'var(--app-scrollbar-thumb-hover)',
  },
  '::-webkit-scrollbar-thumb:active': {
    backgroundColor: 'var(--app-scrollbar-thumb-active)',
  },
  '::-webkit-scrollbar-corner': {
    backgroundColor: 'transparent',
  },
  // ===== 主按钮 =====
  // WinUI 主题包通过 [data-winui-appearance=primary] 用浅蓝 accent 填充（黑字），
  // 这里按项目规范覆盖为实心品牌蓝 + 白字：默认 #0078D4、悬停 #2899F5、按下 #005A9E。
  '.fui-Button.fui-Button[data-winui-appearance="primary"]': {
    backgroundColor: '#0078D4 !important',
    color: '#ffffff !important',
    borderColor: 'transparent !important',
  },
  '.fui-Button.fui-Button[data-winui-appearance="primary"]:hover:not(:disabled):not([aria-disabled="true"])': {
    backgroundColor: '#2899F5 !important',
    color: '#ffffff !important',
  },
  '.fui-Button.fui-Button[data-winui-appearance="primary"]:hover:active:not(:disabled):not([aria-disabled="true"])': {
    backgroundColor: '#005A9E !important',
    color: '#ffffff !important',
  },
  // 禁用态保持中性底色，避免被上面的实心蓝覆盖
  '.fui-Button.fui-Button[data-winui-appearance="primary"]:disabled, .fui-Button.fui-Button[data-winui-appearance="primary"][aria-disabled="true"]': {
    backgroundColor: `${tokens.colorNeutralBackgroundDisabled} !important`,
    color: `${tokens.colorNeutralForegroundDisabled} !important`,
    borderColor: 'transparent !important',
  },
  // ===== ClassIsland 风格设置行（SettingsCard）=====
  // 把所有 Fluent Field 重排为“标题在左、控件在右”的行式布局：
  // 行高 ≥ 52px、行间细分割线、说明位于标题下方，控件右对齐并限宽。
  '.fui-Field': {
    display: 'grid !important',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    columnGap: '24px',
    rowGap: '2px',
    alignItems: 'center',
    minHeight: '52px',
    padding: '8px 12px',
    borderRadius: '6px',
    borderBottom: '1px solid var(--app-row-divider, rgba(128, 128, 128, 0.18))',
  },
  '.fui-Field:last-child': {
    borderBottomColor: 'transparent',
  },
  '.fui-Field > .fui-Field__label': {
    gridColumn: '1',
    gridRow: '1',
    alignSelf: 'center',
    margin: 0,
    padding: 0,
    fontSize: '14px',
    lineHeight: '20px',
    fontWeight: '400',
  },
  '.fui-Field > .fui-Field__hint, .fui-Field > .fui-Field__validationMessage': {
    gridColumn: '1',
    gridRow: '2',
    margin: 0,
    fontSize: '12px',
    lineHeight: '16px',
  },
  '.fui-Field > :not(.fui-Field__label):not(.fui-Field__hint):not(.fui-Field__validationMessage)': {
    gridColumn: '2',
    gridRow: '1 / span 2',
    justifySelf: 'end',
    alignSelf: 'center',
    maxWidth: 'min(340px, 46vw)',
  },
  // 多行文本这类需要整行宽度的字段保持上下排列
  '.fui-Field:has(textarea)': {
    gridTemplateColumns: 'minmax(0, 1fr)',
  },
  '.fui-Field:has(textarea) > *': {
    gridColumn: '1 !important',
    gridRow: 'auto !important',
    justifySelf: 'stretch !important',
    maxWidth: 'none !important',
  },
  // 显式标记为整行的字段（同一行内多个控件，如按周轮换校准）
  '.fui-Field.settingsRowWide': {
    gridTemplateColumns: 'minmax(0, 1fr)',
  },
  '.fui-Field.settingsRowWide > *': {
    gridColumn: '1 !important',
    gridRow: 'auto !important',
    justifySelf: 'stretch !important',
    maxWidth: 'none !important',
  },
  // ===== 浅色控件层次 =====
  // 输入框 / 下拉框保持白色，用 #D9DEE5 细描边与卡片区分（深色不追加，保持现有外观）
  'html[data-theme="light"] .fui-Input, html[data-theme="light"] .fui-Dropdown__button, html[data-theme="light"] .fui-Textarea': {
    backgroundColor: '#ffffff !important',
    boxShadow: 'inset 0 0 0 1px var(--app-control-border)',
  },
  'html[data-theme="light"] .fui-Input:hover, html[data-theme="light"] .fui-Dropdown__button:hover, html[data-theme="light"] .fui-Textarea:hover': {
    boxShadow: 'inset 0 0 0 1px #C7CED8',
  },
  // WinUI 浅色输入框默认带一条较深的下边线（约 45% 黑），与浅色托底割裂；
  // 未聚焦时统一压到 #C9D0D9，聚焦时仍由主题显示品牌色下边线。
  'html[data-theme="light"] .fui-Input:not(:focus-within), html[data-theme="light"] .fui-Dropdown__button:not(:focus-within), html[data-theme="light"] .fui-Textarea:not(:focus-within)': {
    borderBottomColor: '#C9D0D9 !important',
  },
});

// 窗口本身由主进程套用 Mica/亚克力材质，Provider 不能盖一层不透明底色；
// 材质不可用时（非 Windows / 原生模块加载失败）退回与主题一致的窗口底色。
// 注意：不要给 Provider 加 height —— Fluent 会把 Provider 的 className 复制到
// Portal 挂载节点（position:absolute; inset:0; z-index:1000000），加上 height:100%
// 会让这个节点铺满整窗并拦截所有真实点击（表现为下拉菜单点不开）。
const useProviderStyles = makeStyles({
  root: {
    backgroundColor: 'transparent',
  },
  // 材质不可用时铺一层与主题一致的窗口底色。用独立 fixed 层而不是给 Provider 加高度，
  // 避免 className 被复制到 Portal 节点后拦截点击。
  backdrop: {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'var(--app-window-base)',
    zIndex: 0,
  },
  // 浅色洗色层：压低 Mica 透出的壁纸饱和度与亮度，只保留极淡氛围色。
  // pointer-events:none 保证不吞掉真实点击。
  wash: {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'var(--app-window-wash)',
    zIndex: 0,
    pointerEvents: 'none',
  },
});

// 浅色 Mica 调色板变量：由主进程从壁纸提取色相后写入（深色时移除，保持深色原参数）
const PALETTE_VARS = [
  '--app-window-wash',
  '--app-window-base',
  '--app-sidebar-surface',
  '--app-card-surface',
  '--app-card-border',
  '--app-card-shadow',
  '--app-control-border',
  '--app-selection-surface',
];

function applyWallpaperPalette(palette) {
  const root = document.documentElement;
  if (!palette) {
    PALETTE_VARS.forEach((key) => root.style.removeProperty(key));
    return;
  }
  const hue = Number(palette.hue) || 0;
  const sat = Number(palette.saturation) || 0;
  const sideSat = Math.round(Math.min(60, sat * 0.5));
  const cardSat = Math.round(Math.min(70, sat * 0.6));
  root.style.setProperty('--app-window-wash', `hsla(${hue}, ${sat}%, 90%, 0.88)`);
  root.style.setProperty('--app-window-base', palette.bg || `hsl(${hue}, ${sat}%, 91%)`);
  // 侧栏：同源浅色上的半透明白纱，而不是冷灰实心
  root.style.setProperty('--app-sidebar-surface', `hsla(${hue}, ${sideSat}%, 97%, 0.24)`);
  // 卡片：浅色白纱 0.55 叠在浅色底上，配合模糊与高光边
  root.style.setProperty('--app-card-surface', `hsla(${hue}, ${cardSat}%, 99%, 0.55)`);
  root.style.setProperty('--app-card-border', `hsla(${hue}, 80%, 100%, 0.72)`);
  root.style.setProperty('--app-card-shadow', `0 4px 12px hsla(${hue}, ${Math.round(sat * 0.7)}%, 22%, 0.10)`);
  root.style.setProperty('--app-control-border', `hsla(${hue}, ${Math.round(sat * 0.6)}%, 42%, 0.16)`);
  // 选中胶囊底：浅绿底上的同色系低透明叠色
  root.style.setProperty('--app-selection-surface', `hsla(${hue}, 18%, 22%, 0.06)`);
}

function useSystemDark() {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const [dark, setDark] = useState(media.matches);
  useEffect(() => {
    const onChange = (event) => setDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [media]);
  return dark;
}

// 主进程创建窗口时会把已保存的主题模式通过 URL 参数注入（?themeMode=dark|light|auto），
// 渲染层首帧即可用正确主题，避免“先 auto 挂载、再异步读取切换”造成的深浅色闪烁或错配。
export function initialThemeFromQuery() {
  try {
    const value = new URLSearchParams(window.location.search).get('themeMode');
    return value === 'dark' || value === 'light' || value === 'auto' ? value : '';
  } catch {
    return '';
  }
}

export function AppTheme({ mode, children }) {
  useGlobalStyles();
  const providerStyles = useProviderStyles();
  const systemDark = useSystemDark();
  // 窗口材质是否可用：null = 尚未查询，先保持透明（Mica 为首选）
  const [acrylicEnabled, setAcrylicEnabled] = useState(null);
  // 壁纸调色板：浅色材质与文字都跟随实际壁纸色相
  const [palette, setPalette] = useState(null);
  // 若调用方未显式传 mode，则优先用 URL 参数，再异步从 settings 读取用户设置的 theme_mode
  const [resolvedMode, setResolvedMode] = useState(mode || initialThemeFromQuery() || 'auto');
  // 主进程解析出的具体深浅色（null 表示尚未取到，此时回退到 matchMedia 的实时取值）
  const [materialDark, setMaterialDark] = useState(null);
  useEffect(() => {
    if (mode) {
      setResolvedMode(mode);
      return;
    }
    let cancelled = false;
    const cleanup = [];
    import('../common/electron.js').then(({ ipcRenderer }) => {
      if (cancelled) return;
      // URL 参数（?themeMode=）由主进程读磁盘配置注入，已经可靠；
      // 若无条件再异步读一次 read-settings-file，其回包可能基于"预览中尚未落盘"的
      // 旧文件内容，把已被 settings-theme-changed 广播修正的主题错误地覆盖回去
      //（暗色模式下偶发残留浅色打底的竞态根因）。仅当 URL 参数缺失时才异步读取。
      if (!initialThemeFromQuery()) {
        ipcRenderer.invoke('read-settings-file').then((s) => {
          if (!cancelled) setResolvedMode(s?.theme_mode || 'auto');
        }).catch(() => {});
      }
      // 其他窗口（软件设置）保存主题后，主进程广播：已打开的本窗口立即跟随切换
      const onThemeChanged = (_event, nextMode) => {
        if (!cancelled && (nextMode === 'dark' || nextMode === 'light' || nextMode === 'auto')) {
          setResolvedMode(nextMode);
        }
      };
      ipcRenderer.on('settings-theme-changed', onThemeChanged);
      cleanup.push(() => ipcRenderer.removeListener('settings-theme-changed', onThemeChanged));
    }).catch(() => {});
    return () => {
      cancelled = true;
      cleanup.forEach((fn) => fn());
    };
  }, [mode]);

  // auto 模式下优先采用主进程解析出的具体深浅色：窗口材质由主进程切换，
  // 界面配色必须与材质取自同一判定，否则会出现“Fluent 深色 + CSS 令牌浅色”的错配。
  const useDark = resolvedMode === 'dark'
    ? true
    : resolvedMode === 'light'
      ? false
      : (materialDark === null ? systemDark : materialDark);
  const concreteMode = resolvedMode === 'dark' || resolvedMode === 'light'
    ? resolvedMode
    : (useDark ? 'dark' : 'light');

  // WinUI 主题包负责把 Fluent token 重指向 WinUI 3 的取值。
  // 它的 Theme 是扁平结构（fontFamilyBase / fontFamilyMonospace），这里覆盖为系统字体栈，
  // 确保所有 Fluent 组件（含 Portal 内的下拉、浮层）都继承，且不依赖远程 Web 字体。
  const { theme: winuiTheme } = useWinuiTheme(concreteMode);
  // 深色下按 Win11 文本层级收敛：主文字 0.92、次要 0.60、辅助 0.45，
  // 避免纯白在 Mica 上过于刺眼；浅色沿用主题包取值。
  const theme = {
    ...winuiTheme,
    fontFamilyBase: FONT_TEXT,
    fontFamilyMonospace: FONT_MONO,
    // 浅色：文字跟随壁纸色相的深炭色，避免冷灰发虚
    ...(concreteMode === 'light' && palette
      ? {
        colorNeutralForeground1: `hsl(${palette.hue}, 10%, 17%)`,
        colorNeutralForeground2: `hsl(${palette.hue}, 8%, 38%)`,
        colorNeutralForeground3: `hsl(${palette.hue}, 6%, 46%)`,
      }
      : {}),
    ...(concreteMode === 'dark'
      ? {
        colorNeutralForeground1: 'rgba(255, 255, 255, 0.92)',
        colorNeutralForeground2: 'rgba(255, 255, 255, 0.6)',
        colorNeutralForeground3: 'rgba(255, 255, 255, 0.45)',
        // 主按钮：实心品牌蓝 + 白字。WinUI 主题包深色下把 brandBackground 指到
        // 浅蓝 accent（黑字），与“主按钮 #0078D4”的要求不符，这里显式覆盖；
        // 强调色（选中竖条、开关、滑块）仍走 colorBrandForeground1 / compound 系列。
        colorBrandBackground: '#0078D4',
        colorBrandBackgroundHover: '#2899F5',
        colorBrandBackgroundPressed: '#005A9E',
        colorNeutralForegroundOnBrand: '#ffffff',
      }
      : {}),
  };

  // 同步 data-theme 到 html 根元素，使主题包（Theme/*/theme.css）的 [data-theme] 规则生效。
  // auto 模式也写入解析后的具体深浅色，使主题包与 Fluent 主题始终一致。
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', concreteMode);
  }, [concreteMode]);

  // 浅色材质跟随壁纸：向主进程取壁纸主色相并写入材质变量；
  // 深色时移除这些覆盖，完全保持深色原有参数。
  useEffect(() => {
    let cancelled = false;
    import('../common/electron.js').then(({ ipcRenderer }) => {
      if (cancelled) return;
      ipcRenderer.invoke('wallpaper-palette').then((value) => {
        if (cancelled) return;
        setPalette(value || null);
        applyWallpaperPalette(concreteMode === 'light' ? value : null);
      }).catch(() => {
        if (!cancelled) applyWallpaperPalette(null);
      });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [concreteMode]);

  // 通知主进程切换亚克力窗口材质，并用主进程返回的解析结果校正 auto 模式的配色；
  // 同时监听系统深浅色变化广播。仅依赖 prefers-color-scheme 的 change 事件会出现
  // “材质已跟随系统、界面仍停留在切换前取值”的错配（下拉框发灰、标题白字不可见）。
  useEffect(() => {
    let cancelled = false;
    const cleanup = [];
    import('../common/electron.js').then(({ ipcRenderer }) => {
      if (cancelled) return;
      const onSystemTheme = (_event, concrete) => {
        if (concrete === 'dark' || concrete === 'light') setMaterialDark(concrete === 'dark');
      };
      ipcRenderer.on('system-theme-resolved', onSystemTheme);
      cleanup.push(() => ipcRenderer.removeListener('system-theme-resolved', onSystemTheme));
      Promise.resolve(ipcRenderer.invoke('acrylic-theme-changed', resolvedMode))
        .then((concrete) => {
          if (cancelled) return;
          if (concrete === 'dark' || concrete === 'light') setMaterialDark(concrete === 'dark');
        })
        .catch(() => {});
    }).catch(() => {});
    return () => {
      cancelled = true;
      cleanup.forEach((fn) => fn());
    };
  }, [resolvedMode]);

  // 挂载时向主进程查询当前窗口是否已启用亚克力材质：
  // 启用则窗口保持透明，由系统材质透上来；未启用（非 Windows / 原生模块加载失败）
  // 时给 Provider 铺一层主题底色，避免“深色主题 + 白色窗口底”导致文字不可见。
  useEffect(() => {
    let cancelled = false;
    import('../common/electron.js').then(({ ipcRenderer }) => {
      ipcRenderer.invoke('window-acrylic-state').then((state) => {
        if (cancelled) return;
        const enabled = !!(state && state.enabled);
        setAcrylicEnabled(enabled);
        if (enabled) document.documentElement.classList.add('acrylic');
      }).catch(() => { if (!cancelled) setAcrylicEnabled(false); });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return (
    <FluentProvider theme={theme} className={providerStyles.root}>
      {acrylicEnabled === false && <div className={providerStyles.backdrop} aria-hidden="true" />}
      {acrylicEnabled === true && concreteMode === 'light' && (
        <div className={providerStyles.wash} aria-hidden="true" />
      )}
      {children}
    </FluentProvider>
  );
}
