const { app, BrowserWindow, Menu, ipcMain, dialog, screen, Tray, nativeImage, shell, powerMonitor, nativeTheme, net, safeStorage, systemPreferences, desktopCapturer } = require('electron')
const path = require('path');
const fs = require('fs')
const os = require('os')
const crypto = require('crypto')
const { execFile, exec, spawn } = require('child_process')
const createShortcut = require('windows-shortcuts')
const yaml = require('js-yaml')
const { parseTableFile, parseImageFile, parseClassIslandProfile, parseClassWidgetsProfile } = require('./schedule-import');
const startupFolderPath = path.join(os.homedir(), 'AppData', 'Roaming', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
const Store = require('electron-store');
const { DisableMinimize } = require('electron-disable-minimize');
const store = new Store();

// ===== 浅色 Mica 调色板：从壁纸主色相推导浅色基底（换壁纸自动跟随） =====
// 只提取色相与大致饱和度，再归一化到高明度、中低饱和的安全区间；
// 不写死任何颜色，深色模式不使用这里的值。
function hslHex(hue, saturation, lightness) {
    const h = ((hue % 360) + 360) % 360 / 360;
    const s = Math.max(0, Math.min(100, saturation)) / 100;
    const l = Math.max(0, Math.min(100, lightness)) / 100;
    const k = (n) => (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const to = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
    return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}

let wallpaperPaletteCache = { key: '', value: null };

function readWallpaperPalette() {
    const fallback = { hue: 210, saturation: 18, lightness: 91, bg: '#EDF0F3' };
    try {
        let wallpaperPath = '';
        try {
            const output = require('child_process').execFileSync(
                'reg',
                ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'],
                { encoding: 'utf8', windowsHide: true }
            );
            const match = /WallPaper\s+REG_SZ\s+(.+)/i.exec(output);
            wallpaperPath = match ? match[1].trim() : '';
        } catch (error) { /* 读取注册表失败时用兜底 */ }
        if (!wallpaperPath || !fs.existsSync(wallpaperPath)) return fallback;
        const stat = fs.statSync(wallpaperPath);
        const cacheKey = `${wallpaperPath}:${stat.mtimeMs}`;
        if (wallpaperPaletteCache.key === cacheKey && wallpaperPaletteCache.value) {
            return wallpaperPaletteCache.value;
        }
        const image = nativeImage.createFromPath(wallpaperPath);
        if (image.isEmpty()) return fallback;
        const small = image.resize({ width: 48, height: 48, quality: 'good' });
        const { width, height } = small.getSize();
        const bitmap = small.getBitmap(); // BGRA
        let sumX = 0;
        let sumY = 0;
        let sumSat = 0;
        let sumLight = 0;
        let count = 0;
        for (let i = 0; i < width * height; i += 1) {
            const b = bitmap[i * 4] / 255;
            const g = bitmap[i * 4 + 1] / 255;
            const r = bitmap[i * 4 + 2] / 255;
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const l = (max + min) / 2;
            // 跳过过暗/过亮像素，避免黑边与高光把色相带偏
            if (l < 0.12 || l > 0.95) continue;
            const d = max - min;
            const s = d === 0 ? 0 : (l > 0.5 ? d / (2 - max - min) : d / (max + min));
            if (s < 0.08) continue;
            let h;
            if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
            else if (max === g) h = ((b - r) / d + 2) / 6;
            else h = ((r - g) / d + 4) / 6;
            h *= Math.PI * 2;
            // 按饱和度加权求环形平均色相，弱化局部脏块的影响
            sumX += Math.cos(h) * s;
            sumY += Math.sin(h) * s;
            sumSat += s;
            sumLight += l;
            count += 1;
        }
        if (!count) return fallback;
        let hue = Math.atan2(sumY, sumX) * 180 / Math.PI;
        if (hue < 0) hue += 360;
        const avgSat = sumSat / count;
        // 归一化：明度落在 88~93，饱和度收敛到 25~45 的清新区间
        const saturation = Math.min(45, Math.max(25, Math.round(avgSat * 100 * 0.9)));
        const lightness = 90;
        const palette = { hue: Math.round(hue), saturation, lightness, bg: hslHex(hue, saturation, lightness) };
        wallpaperPaletteCache = { key: cacheKey, value: palette };
        return palette;
    } catch (error) {
        return fallback;
    }
}

ipcMain.handle('wallpaper-palette', () => readWallpaperPalette());

// ===== 全局异常兜底：主进程未捕获异常/拒绝不应导致整个程序崩溃退出 =====
process.on('uncaughtException', (error) => {
    console.error('[main] uncaughtException:', error);
});
process.on('unhandledRejection', (reason) => {
    console.error('[main] unhandledRejection:', reason);
});

// ===== Win11 Mica 云母材质（仅用于设置类窗口；Win10/21H2 无 Mica，回退 user32 亚克力） =====
// mica-electron 在 require 时会追加 enable-transparent-visuals 命令行开关，必须在 app.ready 之前加载。
let micaElectron = null;
let acrylicAvailable = false;
if (process.platform === 'win32') {
    try {
        micaElectron = require('mica-electron');
        acrylicAvailable = !!(micaElectron && micaElectron.MicaBrowserWindow);
    } catch (error) {
        console.log('[acrylic] mica-electron 加载失败，设置窗口将使用普通不透明背景:', error && error.message ? error.message : error);
    }
}
// 所有已启用亚克力材质的窗口，用于主题切换时批量同步 DWM 深浅色
const acrylicWindows = new Set();

// DWMWA_SYSTEMBACKDROP_TYPE（Mica/桌面亚克力系统背景）从 Win11 22H2(build 22621) 才支持。
// Win11 21H2(22000) 上设置该属性会被系统直接忽略，而 mica-electron 又强制窗口全透明，
// 结果就是窗口没有任何材质底色：有的窗口看不到亚克力、有的窗口完全透明、文字难以辨认。
// 21H2 及更早系统回退到 user32 的 SetWindowCompositionAttribute 亚克力（Win10 1803+ 均支持）。
function getWindowsBuild() {
    const parts = String(os.release()).split('.');
    const build = Number(parts[2]);
    return Number.isFinite(build) ? build : 0;
}
const dwmBackdropSupported = acrylicAvailable
    && !!micaElectron.IS_WINDOWS_11
    && getWindowsBuild() >= 22621;
// ===== 弹层材质底图（托盘右键菜单 / 密码验证窗）=====
// 这两个弹层要的是 Win11 亚克力那种“背后内容被模糊”的材质。但系统材质（Mica/Acrylic）
// 在这类窗口上实测只渲染成一块纯灰：既不采样壁纸，也不模糊下层内容，看着还不如半透明；
// 渲染层的 backdrop-filter 又拿不到窗口后面的桌面。因此自己实现亚克力的做法：
// 弹层显示前先截一张背后的屏幕，交给页面做高斯模糊当作材质底（此时弹层还没出现，
// 不会把弹层自己拍进去）。截图失败时页面回退成原来的半透明表面，不影响使用。
const POPUP_BACKDROP_PAD = 64;   // 截图比弹层每边多裁一圈，模糊时才不会有边缘发虚
const POPUP_BACKDROP_SCALE = 0.4; // 反正要模糊，低分辨率截图足够，枚举与传输都更快

// 截一张整屏低分辨率图（返回 Promise<NativeImage|null>）
function capturePopupSource(display) {
    return desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: {
            width: Math.max(1, Math.round(display.size.width * POPUP_BACKDROP_SCALE)),
            height: Math.max(1, Math.round(display.size.height * POPUP_BACKDROP_SCALE)),
        },
    }).then((sources) => {
        const source = sources.find((item) => String(item.display_id) === String(display.id)) || sources[0];
        if (!source || !source.thumbnail || source.thumbnail.isEmpty()) return null;
        return source.thumbnail;
    }).catch(() => null);
}

// 从整屏截图里裁出弹层背后的区域（屏幕坐标 → 缩略图坐标）
function cropPopupBackdrop(source, display, bounds) {
    try {
        const shot = source.getSize();
        const k = shot.width / display.size.width;
        const pad = POPUP_BACKDROP_PAD;
        const x = Math.round((bounds.x - display.bounds.x - pad) * k);
        const y = Math.round((bounds.y - display.bounds.y - pad) * k);
        const left = Math.max(0, Math.min(x, shot.width - 1));
        const top = Math.max(0, Math.min(y, shot.height - 1));
        const rect = {
            x: left,
            y: top,
            width: Math.max(1, Math.min(shot.width - left, Math.round((bounds.width + pad * 2) * k))),
            height: Math.max(1, Math.min(shot.height - top, Math.round((bounds.height + pad * 2) * k))),
        };
        return source.crop(rect).toDataURL();
    } catch (error) {
        return null;
    }
}

// 截图就绪后裁切并下发；页面收到后淡入材质底
function sendPopupBackdrop(winObj, backdrop, bounds) {
    if (!winObj || winObj.isDestroyed() || !backdrop) return;
    Promise.resolve(backdrop.source).then((source) => {
        if (!source || winObj.isDestroyed() || winObj.webContents.isDestroyed()) return;
        const dataUrl = cropPopupBackdrop(source, backdrop.display, bounds);
        if (!dataUrl || winObj.isDestroyed() || winObj.webContents.isDestroyed()) return;
        winObj.webContents.send('popup-backdrop', dataUrl);
    }).catch(() => { });
}

// user32 亚克力的主题色 tint（ABGR 由 mica-electron 内部组装，这里传 HTML 色 + 透明度）
const USER32_ACRYLIC_TINT = {
    dark: { color: '#202020', alpha: 0.7 },
    light: { color: '#f3f3f3', alpha: 0.65 },
};
let tray = undefined;
var win = undefined;
let configEditorWin = undefined;
let softwareSettingsWin = undefined;
let courseFusionWin = undefined;
let earlyDismissalWin = undefined;
let tempAdjustWin = undefined;
let tempAdjustOpening = false;
// 应用是否正在真正退出（before-quit 触发后为 true）。主窗口常驻托盘，
// 仅在此时才允许窗口 close，避免 Alt+F4 等用户关闭把主界面销毁后无法恢复。
let isAppQuitting = false;
// 主窗口心跳 / 光标轮询定时器：重建主窗口前先清掉，避免重复定时器叠加
let mainHeartbeatTimer = null;
let mainCursorTimer = null;

// ===== 临时覆盖层 =====
// - 临时调课：持久化到 userData（带周一日期键），本周内重启软件/系统都保持，
//   进入下一周后自动清空并恢复原始课表
// - 提前放学：仅存主进程内存，重启软件即失效；跨天后由渲染层按日期判断失效
// 保存在主进程（而非渲染层）是为了让主窗口 reload（如保存配置后）后仍可拉回
let runtimeTempCourseChanges = null; // { weekStart, items: [{ date, dayIndex, slotIndex, subject }] }
let runtimeEarlyDismissal = null;    // { date, time: 'HH:MM' }

function runtimeTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function localDateKey(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

function runtimeWeekKey(date = new Date()) {
    const monday = new Date(date);
    const day = monday.getDay();
    monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1));
    monday.setHours(0, 0, 0, 0);
    return localDateKey(monday);
}

function isDateInRuntimeWeek(value, weekStart) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!match) return false;
    const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return localDateKey(date) === value && runtimeWeekKey(date) === weekStart;
}

// 临时调课持久化文件（userData 目录随软件卸载/清理，不影响原始课表配置）
// 放在专用保护子目录内：该目录在启用密码保护后会拒绝删除（userData 根目录
// 不能整体保护，Chromium 缓存需要频繁删除目录项）
const PROTECTED_DATA_DIRNAME = 'eschedule-secure';
const protectedDataDir = () => path.join(app.getPath('userData'), PROTECTED_DATA_DIRNAME);

// 建保护目录并把旧版本散落在 userData 根下的关键文件迁移进来（必须在任何
// 读取发生前调用）
function ensureProtectedDataLayout() {
    const dir = protectedDataDir();
    try { fs.mkdirSync(dir, { recursive: true }); } catch { /* 已存在即可 */ }
    const userData = app.getPath('userData');
    for (const name of ['.eschedule-lock.dat', 'temp-course-changes.json']) {
        const from = path.join(userData, name);
        const to = path.join(dir, name);
        try {
            if (fs.existsSync(from) && !fs.existsSync(to)) fs.renameSync(from, to);
        } catch { /* 迁移失败时旧路径兜底逻辑不受影响 */ }
    }
    return dir;
}

const tempCourseChangesPath = () => path.join(protectedDataDir(), 'temp-course-changes.json');

function normalizeTempCourseChanges(payload) {
    const weekStart = runtimeWeekKey();
    if (!payload || payload.weekStart !== weekStart || !Array.isArray(payload.items)) return null;
    const items = [];
    for (const item of payload.items) {
        if (!item || !isDateInRuntimeWeek(item.date, weekStart)
            || !Number.isInteger(item.dayIndex) || item.dayIndex < 0
            || !Number.isInteger(item.slotIndex) || item.slotIndex < 0
            || typeof item.subject !== 'string') return null;
        items.push({
            date: item.date,
            dayIndex: item.dayIndex,
            slotIndex: item.slotIndex,
            subject: item.subject
        });
    }
    return { weekStart, items };
}

function loadTempCourseChanges() {
    try {
        const data = JSON.parse(fs.readFileSync(tempCourseChangesPath(), 'utf8'));
        runtimeTempCourseChanges = normalizeTempCourseChanges(data);
    } catch (error) {
        runtimeTempCourseChanges = null;
    }
    // 旧版按天数据、非法数据和上周数据均不恢复，并顺手清盘。
    if (!runtimeTempCourseChanges) saveTempCourseChanges();
}

function saveTempCourseChanges() {
    try {
        fs.writeFileSync(tempCourseChangesPath(),
            JSON.stringify(runtimeTempCourseChanges || {}), 'utf8');
    } catch (error) { /* 写盘失败时覆盖层仅本次运行有效 */ }
}

function broadcastTempCourseChanges() {
    if (win && !win.isDestroyed()) {
        win.webContents.send('temp-course-changes-changed', runtimeTempCourseChanges);
    }
}

function resetTempCourseChangesIfExpired(now = new Date()) {
    if (!runtimeTempCourseChanges || runtimeTempCourseChanges.weekStart === runtimeWeekKey(now)) return;
    runtimeTempCourseChanges = null;
    saveTempCourseChanges();
    broadcastTempCourseChanges();
    // 已打开的周快照也已过期，关闭以避免把上周操作重新提交。
    if (tempAdjustWin && !tempAdjustWin.isDestroyed()) tempAdjustWin.close();
}

ipcMain.handle('get-temp-course-changes', () => {
    resetTempCourseChangesIfExpired();
    return runtimeTempCourseChanges;
})
ipcMain.handle('set-temp-course-changes', (event, payload) => {
    const next = payload === null ? null : normalizeTempCourseChanges(payload);
    if (payload !== null && !next) return { ok: false, error: '调课数据无效或已跨周，请重新打开调课窗口。' };
    runtimeTempCourseChanges = next;
    saveTempCourseChanges();
    broadcastTempCourseChanges();
    return { ok: true, changes: runtimeTempCourseChanges };
})

ipcMain.handle('get-temp-early-dismissal', () => runtimeEarlyDismissal)
ipcMain.on('set-temp-early-dismissal', (event, payload) => {
    const time = payload && /^\d{1,2}:\d{2}(:\d{2})?$/.test(String(payload.time || ''))
        ? String(payload.time).slice(0, 5)
        : null;
    // date 由主进程按当天时间记录（收起时校验），渲染层按该日期判断跨天失效
    runtimeEarlyDismissal = time ? { date: runtimeTodayKey(), time } : null;
    if (win && !win.isDestroyed()) {
        win.webContents.send('early-dismissal-changed', runtimeEarlyDismissal);
    }
})
// 托盘图标必须用 __dirname 绝对路径：相对路径依赖进程当前工作目录，
// 从快捷方式/开机自启/任务计划/外部进程拉起时 CWD 可能不是程序目录，
// 会导致 new Tray 抛错、托盘图标缺失
const trayIconPath = path.join(__dirname, 'image', 'icon.png')
// 双进程看门狗：带 --guardian <主进程PID> 启动的实例是无窗口守护进程。
// 守护进程使用不同的可执行文件名（由主程序硬链接生成），避免任务管理器
// “结束任务”按同名进程批量分组时把主程序与守护进程一次全部杀掉。
const GUARDIAN_ARG = '--guardian';
const GUARDIAN_EXE_NAME = 'eschedule-guard.exe';
const MAIN_EXE_NAME = 'eSchedule.exe';
const guardianMode = process.argv.includes(GUARDIAN_ARG);
const guardianMainPid = (() => {
    const idx = process.argv.indexOf(GUARDIAN_ARG);
    if (idx < 0) return 0;
    const n = parseInt(process.argv[idx + 1], 10);
    return Number.isInteger(n) && n > 0 ? n : 0;
})();
// 守护进程（--guardian）不创建窗口、不持有单实例锁，因此跳过锁检查
if (!guardianMode && !app.requestSingleInstanceLock({ key: 'classSchedule' })) {
    app.quit();
}
const createWindow = () => {
    // 按位置模式确定初始 bounds（top/top-right 全宽置顶，right 贴右垂直居中）；
    // 渲染层加载后会异步测量内容并再次上报精确尺寸
    const initialPositionMode = readWindowPositionMode();
    const mainWindowOptions = {
        ...getMainWindowBounds(initialPositionMode, null),
        frame: false,
        transparent: true,
        // 透明窗口在首帧前默认是白底，21H2 等环境启动时会闪白：
        // 显式把预渲染底色设为全透明，配合窗口自身的透明属性消除闪白
        backgroundColor: '#00000000',
        alwaysOnTop: store.get('isWindowAlwaysOnTop', true),
        minimizable: false,
        maximizable: false,
        autoHideMenuBar: true,
        resizable: false,
        type: 'toolbar',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true,
            // 本窗口是常驻置顶的时钟/课表条，被其它窗口遮挡或屏幕关闭时
            // Chromium 会把定时器节流到约 1 次/分钟（甚至挂起），导致放学后
            // “次日课表”等跨时间点的界面长时间不刷新；关闭后台/遮挡节流。
            backgroundThrottling: false
        },
    };
    // 主窗口保持透明窗口 + 渲染层 CSS 液态玻璃：
    // 系统材质（Mica/亚克力）只能整窗铺满，会盖住窗口下方的内容、并让组件无法分开，
    // 因此这里不用系统材质。
    win = new BrowserWindow(mainWindowOptions);
    win.__positionMode = initialPositionMode;
    // 主窗口常驻托盘：Alt+F4 等用户发起的关闭不应销毁窗口（否则主界面消失且无法恢复）。
    // 仅在应用真正退出（before-quit 已触发，isAppQuitting=true）时才允许关闭。
    win.on('close', (e) => {
        if (!isAppQuitting) e.preventDefault();
    });
    win.setIgnoreMouseEvents(true, { forward: true });
    // win.webContents.openDevTools()
    win.loadFile('index.html')
    // 用 on 而不是 once：保存设置/配置后主界面会 win.reload()，
    // reload 是一次全新的页面加载，必须重新下发这三项状态，
    // 否则“课上计时”等开关在设置变更后会静默失效
    win.webContents.on('did-finish-load', () => {
        win.setIgnoreMouseEvents(true, { forward: true });
        win.webContents.send('ClassCountdown', store.get('isDuringClassCountdown', true))
        win.webContents.send('ClassHidden', computeClassHidden())
    })
    // 主进程心跳：主进程的 setInterval 不受渲染进程节流/挂起影响，
    // 且 IPC 消息即使在渲染进程定时器被节流时也会立即派发，
    // 保证课表每秒都会重新计算（如放学后切换到次日课表）。
    // 同时下发主进程（Node）的当前时间戳：渲染层将它与页面 Date 做双路
    // 跳变检测，任一路先跟随系统时间修改都能立即校准（见 js/index.js getSystemNow）。
    // Windows 上两个既有进程都可能暂时保留旧时间，因此收到 WM_TIMECHANGE 时
    // 另起系统进程读取权威时间；主进程时钟追平前，普通心跳也使用该校正基准。
    let externalClockBase = null
    let clockQueryGeneration = 0
    const heartbeat = () => {
        if (!win || win.isDestroyed()) return
        let wallNow = Date.now()
        if (externalClockBase) {
            const corrected = externalClockBase.wall + (performance.now() - externalClockBase.mono)
            if (Math.abs(wallNow - corrected) <= 1500) externalClockBase = null
            else wallNow = corrected
        }
        resetTempCourseChangesIfExpired(new Date(wallNow))
        win.webContents.send('app-heartbeat', wallNow)
    }
    const syncWindowsClock = () => {
        const generation = ++clockQueryGeneration
        execFile('powershell.exe', [
            '-NoProfile', '-NonInteractive', '-Command',
            '[DateTimeOffset]::Now.ToUnixTimeMilliseconds()'
        ], { windowsHide: true, timeout: 10000 }, (error, stdout) => {
            const text = String(stdout || '').trim()
            const wall = Number(text)
            if (generation !== clockQueryGeneration || error || !text || !Number.isFinite(wall)) return
            externalClockBase = { wall, mono: performance.now() }
            heartbeat()
        })
    }
    if (process.platform === 'win32') win.hookWindowMessage(0x001e, syncWindowsClock)
    if (mainHeartbeatTimer) { clearInterval(mainHeartbeatTimer); mainHeartbeatTimer = null; }
    mainHeartbeatTimer = setInterval(heartbeat, 1000)
    // 光标轮询驱动行级淡化：forward 穿透模式下转发的 mousemove 事件不可靠
    // （有概率长时间收不到，刚启动时尤其明显），渲染进程无法稳定感知光标。
    // 主进程每 50ms 上报光标相对窗口的位置。
    // hit-test 增加 30px margin：穿透模式下 GetCursorPos 可能因系统 hit-test
    // 延迟而返回窗口 rect 外的坐标，扩大检测区域确保滑动经过时也能命中。
    let lastCursorState = { inside: false, x: -1, y: -1 }
    if (mainCursorTimer) { clearInterval(mainCursorTimer); mainCursorTimer = null; }
    mainCursorTimer = setInterval(() => {
        if (!win || win.isDestroyed()) return
        const point = screen.getCursorScreenPoint()
        const bounds = win.getBounds()
        const margin = 30
        const inside = point.x >= bounds.x - margin && point.x < bounds.x + bounds.width + margin
            && point.y >= bounds.y - margin && point.y < bounds.y + bounds.height + margin
        const x = Math.round(point.x - bounds.x)
        const y = Math.round(point.y - bounds.y)
        // 仅在“进出窗口”或“窗口内坐标变化”时发送 IPC：
        // 光标静止悬停时不再每 50ms 空发，减少主进程→渲染进程消息量。
        const insideChanged = inside !== lastCursorState.inside
        const posChanged = inside && (x !== lastCursorState.x || y !== lastCursorState.y)
        if (insideChanged || posChanged) {
            lastCursorState = { inside, x, y }
            win.webContents.send('cursor-position', lastCursorState)
        }
    }, 50)
    // 系统休眠唤醒、解锁屏幕后立即重新校时并补一次刷新
    powerMonitor.on('resume', syncWindowsClock)
    powerMonitor.on('unlock-screen', syncWindowsClock)
    // 主窗口用 floating 级置顶：高于普通窗口，但低于 screen-saver 级。
    // 之前用 screen-saver 会压过 WPS 批注等创建的全屏覆盖层，导致 WPS 偶尔无法批注。
    if (store.get('isWindowAlwaysOnTop', true))
        win.setAlwaysOnTop(true, 'floating')
    guardRepaint(win)
}
// 构造快捷方式参数。
// 打包后 app.getPath('exe') 即 eSchedule.exe，可直接作为目标；
// 开发态它是 node_modules 里的 electron.exe，必须把应用目录作为参数传入，
// 否则双击快捷方式只会打开 Electron 默认欢迎页。
function buildShortcutOptions(iconPath) {
    const exePath = app.getPath('exe');
    const options = {
        target: exePath,
        workingDir: path.dirname(exePath),
    };
    if (!app.isPackaged) {
        options.args = `"${app.getAppPath()}"`;
        options.workingDir = app.getAppPath();
    }
    if (iconPath && fs.existsSync(iconPath)) {
        options.icon = iconPath;
    }
    return options;
}

function setAutoLaunch() {
    const shortcutName = '电子课表(请勿重命名).lnk'
    app.setLoginItemSettings({ // backward compatible
        openAtLogin: false,
        openAsHidden: false
    })
    if (store.get('isAutoLaunch', true)) {
        createShortcut.create(startupFolderPath + '/' + shortcutName,
            buildShortcutOptions(path.join(__dirname, 'image', 'icon.ico')),
            (e) => { e && console.log(e); })
    } else {
        fs.unlink(startupFolderPath + '/' + shortcutName, () => { })
    }

}

// ===== 高优先级启动 =====
// 用任务计划程序创建“登录时”任务（ONLOGON），在进入桌面（Explorer 加载完成）前就启动本程序，
// /RL HIGHEST 以最高权限运行；比“启动”文件夹快捷方式更早。
const HIGH_PRIORITY_TASK_NAME = 'eSchedule_HighPriority';

function highPriorityTaskCommand() {
    const options = buildShortcutOptions();
    const quotedTarget = `"${options.target}"`;
    return options.args ? `${quotedTarget} ${options.args}` : quotedTarget;
}

function runSchtasks(args, silent = false) {
    return new Promise((resolve) => {
        execFile('schtasks', args, { windowsHide: true }, (error, stdout, stderr) => {
            if (error) {
                if (!silent) console.log('schtasks 执行失败:', String(stderr || error.message || '').trim());
                resolve(false);
            } else {
                resolve(true);
            }
        });
    });
}

function setHighPriorityLaunch() {
    if (store.get('isHighPriorityLaunch', false) && store.get('isAutoLaunch', true)) {
        return runSchtasks([
            '/Create', '/TN', HIGH_PRIORITY_TASK_NAME,
            '/TR', highPriorityTaskCommand(),
            '/SC', 'ONLOGON', '/RL', 'HIGHEST', '/F'
        ]);
    }
    // 未启用（或开机启动已关闭）时删除任务；任务不存在属于正常情况，不打印错误
    return runSchtasks(['/Delete', '/TN', HIGH_PRIORITY_TASK_NAME, '/F'], true);
}

// 同步“开机启动 + 高优先级启动”两项设置（高优先级依赖开机启动）
function applyLaunchSettings() {
    setAutoLaunch();
    return setHighPriorityLaunch();
}

// 窗口尺寸记忆：打开时恢复上次关闭前的宽高，关闭时保存
function applyWindowSizeMemory(key, options) {
    const saved = store.get(`windowSizes.${key}`);
    const { width: maxW, height: maxH } = screen.getPrimaryDisplay().workAreaSize;
    if (saved && Number.isFinite(Number(saved.width)) && Number.isFinite(Number(saved.height))) {
        const savedW = Math.round(Number(saved.width));
        const savedH = Math.round(Number(saved.height));
        // 历史版本（亚克力窗口创建/销毁瞬间）可能把异常小尺寸写进了配置，
        // 更新后仍会读到它；明显小于设计默认尺寸的记录视为无效并清除，回退到默认大小。
        // 下限取“显式最小尺寸”与“默认尺寸 60%”中的较大者。
        const floorW = Math.max(options.minWidth || 0, Math.round((Number(options.width) || 0) * 0.6));
        const floorH = Math.max(options.minHeight || 0, Math.round((Number(options.height) || 0) * 0.6));
        if (savedW < floorW || savedH < floorH || savedW > maxW || savedH > maxH) {
            store.delete(`windowSizes.${key}`);
            return options;
        }
        options.width = Math.min(Math.max(savedW, options.minWidth || 0), maxW);
        options.height = Math.min(Math.max(savedH, options.minHeight || 0), maxH);
    }
    return options;
}

function saveWindowSizeOnClose(key, winObj) {
    winObj.on('close', () => {
        if (winObj.isDestroyed() || winObj.isMaximized()) return;
        const [width, height] = winObj.getSize();
        // 亚克力无边框窗口在创建/销毁的瞬间可能读到异常小尺寸，
        // 拒绝持久化明显不可用的尺寸，避免下次打开窗口缩成一团
        if (width < 200 || height < 150) return;
        store.set(`windowSizes.${key}`, { width, height });
    });
}

// 读取设置中的主题模式（auto/dark/light），用于决定 DWM 材质深浅色
function readThemeMode() {
    const loaded = readSettingsObject();
    return loaded.theme_mode === 'dark' || loaded.theme_mode === 'light' ? loaded.theme_mode : 'auto';
}

// ===== Theme 主题包 =====
// Theme 文件夹与 js/ 配置同级（打包后位于 resources/app/Theme）。
// 每个子文件夹是一个主题包，内含 index.json 索引、若干 css 文件与字体文件：
// { "name": "显示名", "css": ["a.css"], "fonts": [{ "file": "x.ttf", "family": "X", "weight": "normal", "style": "normal" }] }
// 载入主题时只读索引，字体经 FontFace 注册、css 经 <link> 注入。
const { pathToFileURL } = require('url');
const THEMES_DIR = path.join(__dirname, 'Theme');

function ensureThemeDir() {
    try { fs.mkdirSync(THEMES_DIR, { recursive: true }); } catch (error) { /* 忽略 */ }
}

function readSettingsObject() {
    try {
        const settingsPath = path.join(__dirname, 'js', 'settings.js');
        // 去除 BOM：个别编辑器保存的配置文件带 BOM 时，new Function 会直接抛语法错误
        const code = fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '');
        const reader = new Function(`${code}; return { _settings, settings };`);
        const result = reader();
        return (result && (result._settings || result.settings)) || {};
    } catch (error) {
        return {};
    }
}

// 扫描 Theme 目录，返回全部主题包（资源路径已转成 file:// URL）
function readThemePacks() {
    ensureThemeDir();
    const packs = [];
    let entries = [];
    try {
        entries = fs.readdirSync(THEMES_DIR, { withFileTypes: true });
    } catch (error) {
        return packs;
    }
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const dir = path.join(THEMES_DIR, entry.name);
        let manifest = null;
        try {
            manifest = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
        } catch (error) {
            // 没有合法 index.json 的子文件夹不是主题包，跳过
            continue;
        }
        if (!manifest || typeof manifest !== 'object') continue;
        const cssList = Array.isArray(manifest.css) ? manifest.css : [];
        const css = cssList
            .filter((f) => typeof f === 'string' && f.trim())
            // 禁止路径逃逸主题文件夹
            .filter((f) => !f.split(/[\\/]/).includes('..'))
            .map((f) => pathToFileURL(path.join(dir, f)).href);
        const fontList = Array.isArray(manifest.fonts) ? manifest.fonts : [];
        const fonts = fontList
            .filter((f) => f && typeof f.file === 'string' && typeof f.family === 'string' && f.family.trim())
            .filter((f) => !f.file.split(/[\\/]/).includes('..'))
            .map((f) => ({
                family: String(f.family),
                src: pathToFileURL(path.join(dir, f.file)).href,
                weight: f.weight ? String(f.weight) : 'normal',
                style: f.style ? String(f.style) : 'normal',
            }));
        packs.push({ id: entry.name, name: manifest.name ? String(manifest.name) : entry.name, css, fonts });
    }
    packs.sort((a, b) => a.id.localeCompare(b.id, 'zh-Hans-CN'));
    return packs;
}

function getActiveThemePack() {
    const activeId = readSettingsObject().active_theme;
    if (!activeId || typeof activeId !== 'string') return null;
    return readThemePacks().find((pack) => pack.id === activeId) || null;
}

// 设置变更后把当前启用的主题包广播给所有窗口（主窗口会 reload 自取，其余窗口靠事件热切换）
function broadcastActiveTheme() {
    const payload = getActiveThemePack();
    BrowserWindow.getAllWindows().forEach((winObj) => {
        if (!winObj.isDestroyed() && winObj.webContents && !winObj.webContents.isDestroyed()) {
            winObj.webContents.send('active-theme-changed', payload);
        }
    });
}

// ===== 插件系统 =====
// 每个插件是 plugins 文件夹中的一个子文件夹，含 index.json 清单：
// {
//   "name": "点名", "version": "1.0.0", "description": "...",
//   "main": "main.js",          // 主进程脚本：module.exports = (api) => ({ cleanup })
//   "renderer": "renderer.js",  // 主窗口脚本：用 window.pluginHost.registerComponent 注册组件/监听 tick
//   "settings": "settings.js",  // 设置界面脚本：window.__pluginSettingsMounts[插件id] = (container, api) => {}
//   "components": [{ "type": "rollcall", "name": "点名", "description": "...",
//                    "options": [{ "key": "x", "label": "X", "type": "text", "default": "" }] }]
// }
// 启用状态保存在 settings.js 的 plugins_enabled: { 插件id: true }。
// 插件可以新增主窗口组件、触发提醒（api.reminder.show）、扩展托盘菜单（api.addTrayAction）、
// 创建自己的窗口（api.createWindow）、读写自己的数据（api.storage）与设置（settings.plugins[id]）。
const PLUGINS_DIR = path.join(__dirname, 'plugins');

function ensurePluginsDir() {
    try { fs.mkdirSync(PLUGINS_DIR, { recursive: true }); } catch (error) { /* 忽略 */ }
}

function readEnabledPluginIds() {
    const settings = readSettingsObject();
    const map = settings && settings.plugins_enabled;
    if (!map || typeof map !== 'object') return [];
    return Object.keys(map).filter((id) => map[id] === true);
}

// 扫描 plugins 目录（资源路径已转成 file:// URL）；清单非法的子文件夹忽略
function readPlugins() {
    ensurePluginsDir();
    const plugins = [];
    let entries = [];
    try {
        entries = fs.readdirSync(PLUGINS_DIR, { withFileTypes: true });
    } catch (error) {
        return plugins;
    }
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const dir = path.join(PLUGINS_DIR, entry.name);
        let manifest = null;
        try {
            manifest = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
        } catch (error) {
            continue;
        }
        if (!manifest || typeof manifest !== 'object') continue;
        // 禁止路径逃逸插件文件夹
        const safeFile = (name) => {
            if (typeof name !== 'string' || !name.trim() || name.split(/[\\/]/).includes('..')) return null;
            const full = path.join(dir, name);
            return fs.existsSync(full) ? full : null;
        };
        const mainFile = safeFile(manifest.main);
        const rendererFile = safeFile(manifest.renderer);
        const settingsFile = safeFile(manifest.settings);
        const components = (Array.isArray(manifest.components) ? manifest.components : [])
            .filter((item) => item && typeof item.type === 'string' && item.type.trim())
            .map((item) => ({
                type: String(item.type).trim(),
                name: item.name ? String(item.name) : String(item.type),
                description: item.description ? String(item.description) : '',
                options: (Array.isArray(item.options) ? item.options : [])
                    .filter((option) => option && typeof option.key === 'string' && option.key.trim())
                    .map((option) => ({
                        key: String(option.key),
                        label: option.label ? String(option.label) : String(option.key),
                        type: ['text', 'number', 'switch'].includes(option.type) ? option.type : 'text',
                        default: option.default,
                    })),
            }));
        plugins.push({
            id: entry.name,
            name: manifest.name ? String(manifest.name) : entry.name,
            version: manifest.version ? String(manifest.version) : '',
            description: manifest.description ? String(manifest.description) : '',
            components,
            mainFile,
            renderer: rendererFile ? pathToFileURL(rendererFile).href : null,
            settings: settingsFile ? pathToFileURL(settingsFile).href : null,
            dir,
        });
    }
    plugins.sort((a, b) => a.id.localeCompare(b.id, 'zh-Hans-CN'));
    return plugins;
}

// 已激活的插件实例：pluginId → { plugin, trayActions, ipcChannels, ipcListeners, windows, cleanups, settingsListeners }
const activePlugins = new Map();

// 写入某个插件的专属设置（settings.plugins[插件id]），并同步启停状态
function writePluginSettings(pluginId, value) {
    const settingsPath = path.join(__dirname, 'js', 'settings.js');
    const settings = readSettingsObject();
    if (!settings.plugins || typeof settings.plugins !== 'object') settings.plugins = {};
    if (value && typeof value === 'object') settings.plugins[pluginId] = value;
    else delete settings.plugins[pluginId];
    const formatted = `const _settings = ${JSON.stringify(settings, null, 4)}\n\nvar settings = JSON.parse(JSON.stringify(_settings))\n`;
    fs.writeFileSync(settingsPath, formatted, 'utf8');
    loadActivePlugins();
}

function createPluginApi(plugin, instance) {
    return {
        pluginId: plugin.id,
        pluginName: plugin.name,
        dir: plugin.dir,
        resolve: (...parts) => path.join(plugin.dir, ...parts),
        app,
        path,
        shell,
        dialog,
        BrowserWindow,
        screen,
        store,
        // 插件在主进程设置里的专属配置：settings.plugins[插件id]
        getSettings: () => {
            const settings = readSettingsObject();
            const value = settings && settings.plugins && settings.plugins[plugin.id];
            return value && typeof value === 'object' ? value : {};
        },
        // 整个 settings.js 的内容（只读），用于读取主窗口位置等全局设置
        readAppSettings: () => readSettingsObject(),
        // 插件在主进程里保存自己的设置（不会 reload 主窗口，插件可自行响应 onSettingsChanged）
        saveSettings: (value) => {
            writePluginSettings(plugin.id, value);
            return true;
        },
        onSettingsChanged: (callback) => { instance.settingsListeners.push(callback); },
        // 插件自己的持久化数据（electron-store，按插件命名空间隔离）
        storage: {
            get: (key, fallback) => store.get(`plugin-data:${plugin.id}:${key}`, fallback),
            set: (key, value) => { store.set(`plugin-data:${plugin.id}:${key}`, value); },
        },
        // 供渲染层（设置界面 / 插件窗口）调用的请求-响应通道，自动加 plugin:<id>: 前缀并随卸载移除
        registerIpc: (channel, handler) => {
            const full = `plugin:${plugin.id}:${channel}`;
            ipcMain.removeHandler(full);
            ipcMain.handle(full, (event, payload) => handler(payload, event));
            instance.ipcChannels.push(full);
            return full;
        },
        registerIpcListener: (channel, handler) => {
            const full = `plugin:${plugin.id}:${channel}`;
            ipcMain.removeAllListeners(full);
            ipcMain.on(full, (event, payload) => handler(payload, event));
            instance.ipcListeners.push(full);
            return full;
        },
        // 托盘菜单项：点击后先收起菜单再执行 onClick（可弹自己的窗口/对话框）
        addTrayAction: (action) => {
            if (!action || !action.id || !action.label || typeof action.onClick !== 'function') return;
            instance.trayActions.push({
                id: String(action.id),
                label: String(action.label),
                svgText: action.svgText ? String(action.svgText) : (action.svg ? String(action.svg) : ''),
                icon: action.icon,
                onClick: action.onClick,
            });
        },
        createWindow: (options) => {
            const winObj = new BrowserWindow(options && options.transparent
                // 插件创建的透明窗口同样指定全透明预渲染底色，避免显示时闪白
                ? { backgroundColor: '#00000000', ...options }
                : options);
            instance.windows.push(winObj);
            guardRepaint(winObj);
            // 与软件设置窗口一致：把当前主题模式通过 URL 参数注入，
            // 让插件窗口（如点名人数选择窗）首帧就呈现正确的深浅色
            const originalLoadFile = winObj.loadFile.bind(winObj);
            winObj.loadFile = (filePath, loadOptions = {}) => {
                return originalLoadFile(filePath, {
                    ...loadOptions,
                    query: { ...(loadOptions.query || {}), themeMode: readThemeMode() },
                });
            };
            winObj.on('closed', () => {
                instance.windows = instance.windows.filter((item) => item !== winObj);
            });
            return winObj;
        },
        // 复用主界面的提醒展示（遮罩 + 光效 + 音效）
        reminder: {
            show: (payload) => {
                if (win && !win.isDestroyed()) {
                    win.webContents.send('reminder-trigger', payload || {});
                }
            },
        },
        broadcast: (channel, payload) => {
            BrowserWindow.getAllWindows().forEach((winObj) => {
                if (!winObj.isDestroyed() && winObj.webContents && !winObj.webContents.isDestroyed()) {
                    winObj.webContents.send(channel, payload);
                }
            });
        },
        getMainWindow: () => (win && !win.isDestroyed() ? win : null),
        // 打开软件设置（可指定初始页面，如 'plugins'）
        openSoftwareSettings: (page) => openSoftwareSettingsWindow(page),
        log: (...args) => console.log(`[plugin:${plugin.id}]`, ...args),
    };
}

function activatePlugin(plugin) {
    const instance = {
        plugin,
        trayActions: [],
        ipcChannels: [],
        ipcListeners: [],
        windows: [],
        cleanups: [],
        settingsListeners: [],
    };
    activePlugins.set(plugin.id, instance);
    if (!plugin.mainFile) return;
    try {
        // 支持热启停：重新启用时清掉 require 缓存，重新执行插件主脚本
        try { delete require.cache[require.resolve(plugin.mainFile)]; } catch (error) { /* 忽略 */ }
        const activator = require(plugin.mainFile);
        const result = typeof activator === 'function' ? activator(createPluginApi(plugin, instance)) : null;
        if (result && typeof result.cleanup === 'function') instance.cleanups.push(result.cleanup);
    } catch (error) {
        console.error(`[plugin] ${plugin.id} 主进程脚本加载失败:`, error);
    }
}

function unloadPlugin(pluginId) {
    const instance = activePlugins.get(pluginId);
    if (!instance) return;
    activePlugins.delete(pluginId);
    instance.cleanups.forEach((cleanup) => {
        try { cleanup(); } catch (error) { console.error(`[plugin] ${pluginId} cleanup 失败:`, error); }
    });
    instance.ipcChannels.forEach((channel) => ipcMain.removeHandler(channel));
    instance.ipcListeners.forEach((channel) => ipcMain.removeAllListeners(channel));
    instance.windows.forEach((winObj) => {
        try { if (!winObj.isDestroyed()) winObj.close(); } catch (error) { /* 忽略 */ }
    });
}

// 按 settings.plugins_enabled 同步启停（设置保存后调用；幂等）
function loadActivePlugins() {
    const enabled = new Set(readEnabledPluginIds());
    Array.from(activePlugins.keys()).forEach((pluginId) => {
        if (!enabled.has(pluginId)) unloadPlugin(pluginId);
    });
    readPlugins().forEach((plugin) => {
        if (!enabled.has(plugin.id) || activePlugins.has(plugin.id)) return;
        activatePlugin(plugin);
    });
    // 插件设置变化通知（已激活插件）
    activePlugins.forEach((instance) => {
        instance.settingsListeners.forEach((callback) => {
            try { callback(instance.plugin); } catch (error) { console.error('[plugin] 设置回调失败:', error); }
        });
    });
}

// 托盘菜单里的插件项（id 形如 plugin:<插件id>:<动作id>）
function getPluginTrayActions() {
    const items = [];
    activePlugins.forEach((instance, pluginId) => {
        instance.trayActions.forEach((action) => {
            items.push({
                id: `plugin:${pluginId}:${action.id}`,
                label: action.label,
                svgText: action.svgText,
                icon: action.icon,
            });
        });
    });
    return items;
}

function executePluginTrayAction(id) {
    const parts = String(id).split(':');
    if (parts.length < 3 || parts[0] !== 'plugin') return false;
    const instance = activePlugins.get(parts[1]);
    const action = instance && instance.trayActions.find((item) => item.id === parts.slice(2).join(':'));
    if (action) {
        // 托盘菜单收起后再执行，避免插件弹窗被菜单失焦逻辑干扰
        setTimeout(() => {
            try { action.onClick(); } catch (error) { console.error('[plugin] 托盘动作执行失败:', error); }
        }, 80);
    }
    return false;
}

// 主窗口渲染层需要的插件信息（渲染脚本 URL + 组件清单）
function getEnabledPluginRenderers() {
    const enabled = new Set(readEnabledPluginIds());
    return readPlugins()
        .filter((plugin) => enabled.has(plugin.id))
        .map((plugin) => ({
            id: plugin.id,
            name: plugin.name,
            renderer: plugin.renderer,
            components: plugin.components,
        }));
}

ipcMain.handle('list-plugins', async () => {
    const enabled = new Set(readEnabledPluginIds());
    const plugins = readPlugins().map((plugin) => ({
        id: plugin.id,
        name: plugin.name,
        version: plugin.version,
        description: plugin.description,
        components: plugin.components,
        hasMain: !!plugin.mainFile,
        settings: plugin.settings,
        renderer: plugin.renderer,
        dir: plugin.dir,
        enabled: enabled.has(plugin.id),
    }));
    return { plugins, dir: PLUGINS_DIR };
})

// ===== 字体枚举（软件设置 → 外观 → 字体） =====
// 内置字体沿用 css/style.css 里的四个别名（JETB/YouYuan/Ali/Sou），旧默认值与主题包
// 都不受影响；font 文件夹里额外放入的字体用文件自带的家族名注册，外观页可直接选用。
// 系统字体扫描只读字体文件的 name 表，不整文件读取，结果缓存在主进程里。
const BUNDLED_FONT_ALIASES = {
    'JETBRAINSMONO-BOLD.TTF': 'JETB',
    'SIMYOU.TTF': 'YouYuan',
    'AlimamaDongFangDaKai.TTF': 'Ali',
    'SourceHanSansCN-Bold.otf': 'Sou',
};
// 内置字体在设置页里显示的名字（字体文件自带的英文家族名太长或不好认）
const BUNDLED_FONT_LABELS = {
    'JETBRAINSMONO-BOLD.TTF': 'JetBrains Mono',
    'SIMYOU.TTF': '幼圆',
    'AlimamaDongFangDaKai.TTF': '阿里妈妈东方大楷',
    'SourceHanSansCN-Bold.otf': '思源黑体',
};
const FONT_FILE_RE = /\.(ttf|otf|ttc|woff2?)$/i;
let systemFontCache = null;

function decodeUtf16BE(buffer) {
    if (buffer.length % 2 !== 0) buffer = buffer.subarray(0, buffer.length - 1);
    return Buffer.from(buffer).swap16().toString('utf16le');
}

// 读取一个字体文件里声明的家族名；TTC（字体集合）取前几个子字体。
// 返回 { family, label }：family 用英文名（CSS 里最稳），label 优先用中文本地化名，
// 这样「微软雅黑」「幼圆」「宋体」这类字体在设置页显示的就是中文而不是英文名。
async function readFontFamilies(filePath) {
    let handle;
    try {
        handle = await fs.promises.open(filePath, 'r');
    } catch (error) {
        return [];
    }
    const readAt = async (length, position) => {
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await handle.read(buffer, 0, length, position);
        return bytesRead === length ? buffer : buffer.subarray(0, bytesRead);
    };
    try {
        const header = await readAt(16, 0);
        if (header.length < 12) return [];
        const offsets = [];
        if (header.toString('latin1', 0, 4) === 'ttcf') {
            const count = Math.min(header.readUInt32BE(8) || 1, 8);
            const list = await readAt(12 + count * 4, 0);
            for (let i = 0; i < count; i++) {
                if (12 + i * 4 + 4 <= list.length) offsets.push(list.readUInt32BE(12 + i * 4));
            }
        } else {
            offsets.push(0);
        }
        const families = [];
        for (const offset of offsets) {
            const names = await readFamilyAt(readAt, offset);
            if (!names) continue;
            if (!families.some((item) => item.family.toLowerCase() === names.family.toLowerCase())) {
                families.push(names);
            }
        }
        return families;
    } catch (error) {
        return [];
    } finally {
        await handle.close().catch(() => {});
    }
}

async function readFamilyAt(readAt, offset) {
    const header = await readAt(12, offset);
    if (header.length < 12) return null;
    const numTables = header.readUInt16BE(4);
    const dir = await readAt(numTables * 16, offset + 12);
    let nameOffset = 0;
    let nameLength = 0;
    for (let i = 0; i < numTables; i++) {
        const base = i * 16;
        if (base + 16 > dir.length) break;
        if (dir.toString('latin1', base, base + 4) === 'name') {
            nameOffset = dir.readUInt32BE(base + 8);
            nameLength = dir.readUInt32BE(base + 12);
            break;
        }
    }
    if (!nameOffset || !nameLength) return null;
    const table = await readAt(Math.min(nameLength, 1 << 20), nameOffset);
    if (table.length < 6) return null;
    const count = table.readUInt16BE(2);
    const stringOffset = table.readUInt16BE(4);
    const names = [];
    for (let i = 0; i < count; i++) {
        const base = 6 + i * 12;
        if (base + 12 > table.length) break;
        const platformID = table.readUInt16BE(base);
        const languageID = table.readUInt16BE(base + 4);
        const nameID = table.readUInt16BE(base + 6);
        const length = table.readUInt16BE(base + 8);
        const strOffset = table.readUInt16BE(base + 10);
        if (nameID !== 1 && nameID !== 4 && nameID !== 16) continue;
        const start = stringOffset + strOffset;
        if (!length || start + length > table.length) continue;
        const raw = table.subarray(start, start + length);
        const text = String(platformID === 3 || platformID === 0 ? decodeUtf16BE(raw) : raw.toString('latin1'))
            .replace(/\u0000/g, '').trim();
        if (text) names.push({ nameID, platformID, languageID, text });
    }
    // 语言 ID 的低字节为 0x04 即中文（0x0804 简中 / 0x0404 繁中 / 0x1004 新加坡等）
    const isChinese = (languageID) => (languageID & 0xff) === 0x04;
    const pick = (id, lang) => {
        const sameId = names.filter((item) => item.nameID === id);
        if (!sameId.length) return '';
        if (lang === 'zh') {
            const chinese = sameId.find((item) => (item.platformID === 3 || item.platformID === 0) && isChinese(item.languageID));
            return chinese ? chinese.text : '';
        }
        const latin = sameId.find((item) => item.platformID === 3 && item.languageID === 0x409)
            || sameId.find((item) => item.platformID === 3 || item.platformID === 0)
            || sameId[0];
        return latin ? latin.text : '';
    };
    // 英文名依次取排版家族名 16 / 家族名 1 / 全名 4；中文名同样优先排版家族名
    const family = pick(16, 'en') || pick(1, 'en') || pick(4, 'en');
    const chineseLabel = pick(16, 'zh') || pick(1, 'zh');
    if (!family && !chineseLabel) return null;
    return { family: family || chineseLabel, label: chineseLabel || family };
}

async function listBundledFonts() {
    const dir = path.join(__dirname, 'font');
    let files = [];
    try {
        files = await fs.promises.readdir(dir);
    } catch (error) {
        files = [];
    }
    const fonts = [];
    for (const file of files.sort((a, b) => a.localeCompare(b))) {
        if (!FONT_FILE_RE.test(file)) continue;
        const names = await readFontFamilies(path.join(dir, file));
        const first = names[0] || null;
        const fallbackName = file.replace(FONT_FILE_RE, '');
        fonts.push({
            file,
            // 四个内置字体用 CSS 里的别名，保证旧的默认值与主题包继续生效
            family: BUNDLED_FONT_ALIASES[file] || (first && first.family) || fallbackName,
            label: BUNDLED_FONT_LABELS[file] || (first && first.label) || fallbackName,
            builtin: true,
        });
    }
    return fonts;
}

async function listSystemFonts() {
    if (systemFontCache) return systemFontCache;
    const dir = path.join(process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows', 'Fonts');
    let files = [];
    try {
        files = await fs.promises.readdir(dir);
    } catch (error) {
        files = [];
    }
    const families = new Map();
    for (const file of files) {
        if (!/\.(ttf|otf|ttc)$/i.test(file)) continue;
        const names = await readFontFamilies(path.join(dir, file));
        names.forEach((item) => {
            const key = item.family.toLowerCase();
            if (!families.has(key)) families.set(key, item);
        });
    }
    // 按显示名（中文优先）排序，中文列表里不会再是清一色英文
    systemFontCache = [...families.values()]
        .sort((a, b) => String(a.label).localeCompare(String(b.label), 'zh-CN'));
    return systemFontCache;
}

// options.system === false 时只扫 font 文件夹：主窗口启动时只需要内置字体，不必等系统字体扫描
// 返回的 system 是 [{ family, label }]：family 用于 CSS 与保存，label 用于界面显示
ipcMain.handle('list-fonts', async (event, options) => {
    const withSystem = !options || options.system !== false;
    const [bundled, system] = await Promise.all([
        listBundledFonts(),
        withSystem ? listSystemFonts() : Promise.resolve([]),
    ]);
    return { bundled, system };
})

ipcMain.handle('get-enabled-plugins', async () => getEnabledPluginRenderers())

ipcMain.handle('plugin-settings-get', async (event, pluginId) => {
    const settings = readSettingsObject();
    const value = settings && settings.plugins && settings.plugins[pluginId];
    return value && typeof value === 'object' ? value : {};
})

// 保存某个插件的设置：写入 settings.plugins[插件id]，热同步给主窗口（不整页刷新）
ipcMain.handle('plugin-settings-save', async (event, pluginId, value) => {
    writePluginSettings(pluginId, value);
    if (win && !win.isDestroyed()) win.webContents.send('settings-updated', readSettingsObject());
    return true;
})

ipcMain.on('open-plugins-folder', async () => {
    ensurePluginsDir();
    shell.openPath(PLUGINS_DIR);
})

// （插件系统代码结束）

// ===== 安全设置：独立密码保护 =====
// 开启后：打开“软件设置 / 课表配置编辑器”需要验证密码；托盘菜单里的程序控制项
// （退出、重启、上课隐藏、窗口置顶、课上计时）也要先验证。
// 密码不写入 settings.js：加盐 scrypt 哈希后用系统级加密（Electron safeStorage，
// Windows 下即 DPAPI，绑定当前系统用户）整体加密，保存到用户数据目录下的密钥文件，
// 删除该文件即可重置为无密码状态（忘记密码时的兜底）。
// 可单独开关密码保护的模块（页面 + 托盘控制项）。
// 开关键值保存在 settings.js 的 security_protect（不是机密数据）；
// 密码哈希仍只存在于加密的密钥文件中。
const SECURITY_MODULES = [
    { id: 'settings', label: '打开“软件设置”', group: 'page' },
    { id: 'editor', label: '打开“课表配置编辑器”', group: 'page' },
    { id: 'security', label: '打开“安全设置”页', group: 'page' },
    { id: 'quit', label: '退出程序', group: 'tray' },
    { id: 'restart', label: '重启', group: 'tray' },
    { id: 'hidden', label: '上课隐藏', group: 'tray' },
    { id: 'windowHide', label: '窗口存在时隐藏', group: 'tray' },
    { id: 'ontop', label: '窗口置顶', group: 'tray' },
    { id: 'countdown', label: '课上计时', group: 'tray' },
];
const SECURITY_MODULE_IDS = new Set(SECURITY_MODULES.map((item) => item.id));

// 读取各模块的保护开关（缺省全部保护，保持与旧行为一致）
function readSecurityModules() {
    const settings = readSettingsObject();
    const saved = settings && settings.security_protect && typeof settings.security_protect === 'object'
        ? settings.security_protect
        : {};
    const result = {};
    SECURITY_MODULES.forEach((module) => {
        result[module.id] = saved[module.id] !== false;
    });
    return result;
}

// 某模块是否受保护：必须先启用密码保护，且该模块开关为开
function isModuleProtected(moduleId) {
    if (!SECURITY_MODULE_IDS.has(moduleId)) return false;
    if (!isSecurityEnabled()) return false;
    return readSecurityModules()[moduleId] === true;
}

function getSecurityFilePath() {
    return path.join(protectedDataDir(), '.eschedule-lock.dat');
}

function hashSecurityPassword(password, salt) {
    return crypto.scryptSync(String(password), salt, 32).toString('hex');
}

function readSecurityRecord() {
    try {
        const raw = fs.readFileSync(getSecurityFilePath());
        if (!raw || !raw.length) return null;
        if (!safeStorage.isEncryptionAvailable()) return null;
        const record = JSON.parse(safeStorage.decryptString(raw));
        return record && record.hash && record.salt ? record : null;
    } catch (error) {
        return null;
    }
}

function isSecurityEnabled() {
    return !!readSecurityRecord();
}

// 简易防爆破：连续 5 次错误后静置 10 秒
let securityFailures = 0;
let securityBlockedUntil = 0;

function verifySecurityPassword(password) {
    if (Date.now() < securityBlockedUntil) return { ok: false, error: '尝试次数过多，请稍后再试' };
    const record = readSecurityRecord();
    if (!record) return { ok: true };
    const candidate = Buffer.from(hashSecurityPassword(password, record.salt), 'hex');
    const expected = Buffer.from(record.hash, 'hex');
    const ok = candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
    if (ok) {
        securityFailures = 0;
        return { ok: true };
    }
    securityFailures += 1;
    if (securityFailures >= 5) {
        securityBlockedUntil = Date.now() + 10 * 1000;
        securityFailures = 0;
    }
    return { ok: false, error: '密码不正确' };
}

let securityPromptWin = null;
let securityPromptResolve = null;
// 验证通过后验证窗的退场方式：
// - close：立即关闭（默认，如托盘开关类动作）
// - fade：淡出后关闭（页面内验证，如打开“安全设置”页）
// - handoff：先保留，等目标窗口显示时再淡出关闭（打开软件设置/配置编辑器，形成视觉过渡）
let securityPromptExitMode = 'close';
let securityPromptHandoffWin = null;
let securityPromptHandoffTimer = 0;

// 淡出并关闭验证窗（约 180ms），让“密码窗 → 目标窗”之间有过渡而不是瞬间消失
function fadeOutAndClosePrompt(winObj) {
    if (!winObj || winObj.isDestroyed()) return;
    const totalSteps = 9;
    let step = 0;
    const timer = setInterval(() => {
        step += 1;
        if (winObj.isDestroyed()) { clearInterval(timer); return; }
        try { winObj.setOpacity(Math.max(0, 1 - step / totalSteps)); } catch (error) { /* 忽略 */ }
        if (step >= totalSteps) {
            clearInterval(timer);
            winObj.close();
        }
    }, 20);
}

// 目标窗口已经显示：释放被保留的验证窗
function releaseSecurityPromptHandoff() {
    const winObj = securityPromptHandoffWin;
    securityPromptHandoffWin = null;
    if (securityPromptHandoffTimer) {
        clearTimeout(securityPromptHandoffTimer);
        securityPromptHandoffTimer = 0;
    }
    fadeOutAndClosePrompt(winObj);
}

function finishSecurityPrompt(result) {
    const winObj = securityPromptWin;
    securityPromptWin = null;
    const resolve = securityPromptResolve;
    securityPromptResolve = null;
    const mode = result === true ? securityPromptExitMode : 'close';
    securityPromptExitMode = 'close';
    if (winObj && !winObj.isDestroyed()) {
        if (mode === 'handoff') {
            // 交给随后打开的窗口：它显示后调用 releaseSecurityPromptHandoff；
            // 兜底 2.5s（目标窗口未出现时也要淡出，避免验证窗滞留）
            securityPromptHandoffWin = winObj;
            if (securityPromptHandoffTimer) clearTimeout(securityPromptHandoffTimer);
            securityPromptHandoffTimer = setTimeout(releaseSecurityPromptHandoff, 2500);
        } else if (mode === 'fade') {
            fadeOutAndClosePrompt(winObj);
        } else {
            winObj.close();
        }
    }
    if (resolve) resolve(result);
}

// 弹出密码验证窗；返回 Promise<boolean>（验证通过 / 取消）。
// options.handoff：验证通过后由目标窗口释放（带过渡）；options.fade：通过后立即淡出
function promptSecurityPassword(reason, options) {
    return new Promise((resolve) => {
        if (securityPromptWin && !securityPromptWin.isDestroyed()) {
            securityPromptWin.focus();
            resolve(false);
            return;
        }
        securityPromptExitMode = options && options.handoff ? 'handoff' : (options && options.fade ? 'fade' : 'close');
        securityPromptResolve = resolve;
        const mainWin = (win && !win.isDestroyed()) ? win : null;
        const restoreTop = () => {
            if (mainWin && store.get('isWindowAlwaysOnTop', true)) {
                mainWin.setAlwaysOnTop(true, 'floating');
            }
        };
        if (mainWin) mainWin.setAlwaysOnTop(false);
        // 用局部变量持有本次验证窗：旧窗的 closed 回调不能清空新窗的引用，
        // 否则连续验证时新窗会失去引用、无法被关闭，停在“验证中…”并挡住后面的窗口
        // 材质底图：验证窗还没显示就先截图（不会拍到验证窗自己），显示后再裁切下发
        const promptDisplay = screen.getPrimaryDisplay();
        const promptBackdrop = { display: promptDisplay, source: capturePopupSource(promptDisplay) };
        const promptWin = new BrowserWindow({
            width: 380,
            height: 250,
            frame: false,
            transparent: true,
            backgroundColor: '#00000000',
            // 与托盘菜单一致：Win11 会给无边框窗口加 DWM 圆角与系统投影，
            // 透明窗口上表现为一圈灰色边框（且该边框无法点击穿透），关闭后由页面自绘
            roundedCorners: false,
            hasShadow: false,
            resizable: false,
            minimizable: false,
            maximizable: false,
            skipTaskbar: true,
            alwaysOnTop: true,
            show: false,
            center: true,
            webPreferences: {
                nodeIntegration: true,
                contextIsolation: false,
                backgroundThrottling: false,
            },
        });
        securityPromptWin = promptWin;
        promptWin.setAlwaysOnTop(true, 'screen-saver');
        guardRepaint(promptWin);
        promptWin.loadFile('security-prompt.html', {
            query: {
                reason: String(reason || ''),
                themeMode: readThemeMode(),
            },
        });
        promptWin.once('ready-to-show', () => {
            if (promptWin.isDestroyed()) return;
            promptWin.show();
            sendPopupBackdrop(promptWin, promptBackdrop, promptWin.getBounds());
        });
        promptWin.on('closed', () => {
            if (securityPromptWin === promptWin) securityPromptWin = null;
            if (securityPromptHandoffWin === promptWin) {
                securityPromptHandoffWin = null;
                if (securityPromptHandoffTimer) {
                    clearTimeout(securityPromptHandoffTimer);
                    securityPromptHandoffTimer = 0;
                }
            }
            restoreTop();
            if (securityPromptResolve === resolve) {
                securityPromptResolve = null;
                resolve(false);
            }
        });
    });
}

// 已启用密码保护时先验证；未启用直接放行（options 见 promptSecurityPassword）
function withSecurity(reason, options) {
    if (!isSecurityEnabled()) return Promise.resolve(true);
    return promptSecurityPassword(reason, options);
}

// ===== 进程保护：启用密码保护后，任务管理器可以正常打开，但无法“结束任务”退出课表 =====
// 原理：修改本程序每个进程对象的 DACL（自主访问控制列表），拒绝当前用户
// “结束/挂起进程”的权利。任务管理器（同用户权限运行）结束时会得到“拒绝访问”，
// 但查看进程、CPU/内存占用等功能完全不受影响。
// 注意：Electron 由主进程 + 渲染/GPU/工具等多个子进程组成，只保护主进程时
// 杀掉子进程仍会让窗口崩溃，因此对整棵进程树生效；运行中新拉起的子进程
// 由定时器补防。SYSTEM 与持有 SeDebugPrivilege 的管理员仍可结束进程，
// 因此不影响注销/关机与系统维护。权限只挂在运行中的进程对象上，进程退出即消失，
// 不写注册表、不做任何持久化改动。
let processGuardActive = false;
let processGuardBusy = false;
let processGuardTimer = null;
const PROCESS_GUARD_INTERVAL_MS = 5000;

function applyProcessGuard() {
    if (process.platform !== 'win32' || processGuardBusy) return;
    processGuardBusy = true;
    const mode = isSecurityEnabled() ? 'protect' : 'restore';
    execFile('powershell', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(__dirname, 'scripts', 'protect-process.ps1'),
        '-ProcessId', String(process.pid),
        '-Mode', mode,
        '-IncludeChildren',
    ], { windowsHide: true }, (error, stdout) => {
        processGuardBusy = false;
        const ok = !error && /OK/.test(String(stdout || ''));
        if (ok) {
            processGuardActive = mode === 'protect';
            // 保护期间持续巡检，给新创建的子进程（如崩溃后重启的渲染进程）补上保护
            if (processGuardActive && !processGuardTimer) {
                processGuardTimer = setInterval(applyProcessGuard, PROCESS_GUARD_INTERVAL_MS);
            } else if (!processGuardActive && processGuardTimer) {
                clearInterval(processGuardTimer);
                processGuardTimer = null;
            }
        } else {
            console.log('进程保护设置失败:', String(stdout || (error && error.message) || '').trim());
        }
    });
}

// ===== 文件删除保护：密码保护启用时，程序文件与关键数据无法被删除 =====
// 与进程防护同级别边界：拒绝资源管理器/普通命令行的删除与改名（提权管理员、
// 文件属主自行改 DACL 仍可绕过）。只拒绝 DELETE/DELETE_CHILD，不拒绝写入，
// 软件内部“原地覆盖”保存配置（scheduleConfig.js/settings.js）完全不受影响。
// 两个保护对象：①安装根目录（可继承 ACE 自动覆盖全部程序文件）；
// ②userData 下专用子目录 eschedule-secure（密码文件/临时调课数据）。
// 注意：electron-store 的 config.json 采用临时文件+改名保存且位于
// userData 根，不能纳入保护，否则其保存会失败。
let fileGuardBusy = false;
let fileGuardTimer = null;
const FILE_GUARD_INTERVAL_MS = 10000;

function applyFileGuard(mode) {
    return new Promise((resolve) => {
        if (process.platform !== 'win32' || !app.isPackaged) { resolve(false); return; }
        if (fileGuardBusy) { resolve(false); return; }
        fileGuardBusy = true;
        // 保护目录必须已存在（内含密码文件等关键数据）
        const dataDir = ensureProtectedDataLayout();
        const args = [
            '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', path.join(__dirname, 'scripts', 'protect-files.ps1'),
            '-Mode', mode,
            '-InstallRoot', path.dirname(process.execPath),
            '-ProtectedDir', dataDir,
        ];
        execFile('powershell', args, { windowsHide: true, timeout: 120000 }, (error, stdout) => {
            fileGuardBusy = false;
            const ok = !error && /OK/.test(String(stdout || ''));
            if (ok) {
                if (mode === 'protect') {
                    // 定时补防：幂等且廉价（只校验根目录与少量文件的 ACL），
                    // 主要给安装根目录下后续新建的文件确认继承状态
                    if (!fileGuardTimer) fileGuardTimer = setInterval(() => { applyFileGuard('protect'); }, FILE_GUARD_INTERVAL_MS);
                } else if (fileGuardTimer) {
                    clearInterval(fileGuardTimer);
                    fileGuardTimer = null;
                }
            } else {
                console.log('文件保护设置失败:', String(stdout || (error && error.message) || '').trim());
            }
            resolve(ok);
        });
    });
}

// ===== 双进程看门狗：主程序被任务管理器（含提权）结束后自动重启 =====
// 背景：DACL 只能挡住同权限结束；管理员账户的任务管理器会静默提权（持
// SeDebugPrivilege，可绕过 DACL）。因此密码保护启用时，主程序额外拉起一个
// 无窗口、无托盘的“守护进程”（同一 exe，带 --guardian 参数）：
//   - 守护进程发现主进程被强杀 -> 重新拉起主程序后交班退出；
//   - 主进程发现守护进程被杀 -> 重新拉起守护进程；
//   - 两者通过“瞬时 cmd 启动器”启动，启动器立即退出，使二者互无父子关系，
//     任务管理器对任何一方“结束进程树”都不会连带另一方，手动轮流点击无法
//     让程序保持退出状态；
//   - 托盘正常退出/重启/关闭密码保护/关机注销时不重启（停止标记文件 +
//     SM_SHUTTINGDOWN 检测）；TerminateProcess 强杀不触发任何退出事件，
//     守护进程据此判定“非正常结束”。
// 与进程保护一样只在打包后、且已设置密码时启用；状态全部放在 userData，
// 守护进程退出即无任何残留。
let guardianWatchTimer = null;
let guardianLastSpawn = 0;
let guardianReadyMarked = false;
const GUARDIAN_POLL_MS = 500;
const GUARDIAN_SPAWN_GAP_MS = 3000;

function guardianStateFile() { return path.join(app.getPath('userData'), 'guardian-state.json'); }
function guardianSentinelFile() { return path.join(app.getPath('userData'), 'guardian-stop'); }
function guardianLogFile() { return path.join(app.getPath('userData'), 'guardian.log'); }

// 两个角色共用一份滚动很小的诊断日志（便于排查拉起/交班异常）
function guardianLog(message) {
    try {
        const line = `[${new Date().toISOString()}] ${guardianMode ? 'GUARDIAN' : 'MAIN'} pid=${process.pid} ${message}\n`;
        fs.appendFileSync(guardianLogFile(), line);
    } catch { /* 日志失败不影响看护 */ }
}

function writeGuardianSentinel() {
    try { fs.writeFileSync(guardianSentinelFile(), String(Date.now())); } catch { /* 忽略 */ }
}
function clearGuardianSentinel() {
    try { fs.unlinkSync(guardianSentinelFile()); } catch { /* 不存在即可 */ }
}
function guardianSentinelExists() {
    try { fs.accessSync(guardianSentinelFile()); return true; } catch { return false; }
}
function readGuardianState() {
    try { return JSON.parse(fs.readFileSync(guardianStateFile(), 'utf8')); } catch { return null; }
}
function writeGuardianState(obj) {
    try { fs.writeFileSync(guardianStateFile(), JSON.stringify(obj)); } catch { /* 忽略 */ }
}

// EPERM 表示进程存在但无权发信号（DACL 保护下的预期结果），ESRCH 才是已退出
function isProcessAlive(pid) {
    if (!pid) return false;
    try { process.kill(pid, 0); return true; }
    catch (error) { return error && error.code === 'EPERM'; }
}

// 主程序可执行文件的真实路径（守护进程改名运行后，不能再用 process.execPath 拉起主程序）
function mainExePath() {
    const dir = path.dirname(process.execPath);
    const candidate = path.join(dir, MAIN_EXE_NAME);
    try { fs.accessSync(candidate); return candidate; } catch { return process.execPath; }
}

// 确保“异名守护可执行文件”存在：优先硬链接（零额外磁盘占用、瞬时完成），
// 失败则复制。改名后任务管理器不会把守护进程归入“电子课表”应用组批量结束。
// 已存在时直接复用（即使尺寸不同也不删除替换）：文件保护启用后删除会被
// DACL 拒绝；守护协议仅依赖 argv 与状态文件，跨版本兼容。
function ensureGuardianExe() {
    const guardPath = path.join(path.dirname(process.execPath), GUARDIAN_EXE_NAME);
    try {
        if (fs.existsSync(guardPath)) return guardPath;
        try { fs.linkSync(process.execPath, guardPath); }
        catch (linkError) {
            guardianLog(`guardian exe hardlink failed: ${linkError && linkError.message}; fallback copy`);
            fs.copyFileSync(process.execPath, guardPath);
        }
        return guardPath;
    } catch (error) {
        guardianLog(`ensureGuardianExe failed: ${error && error.message}`);
        return null;
    }
}

// 通过瞬时 cmd 拉起目标：cmd 立即退出后，新进程父 PID 指向已退出的 cmd，
// 与调用方不构成进程树，避免被“结束进程树”一锅端
function spawnOrphan(exePath, args) {
    try {
        execFile('cmd.exe', ['/c', 'start', '""', '/B', exePath, ...args],
            { windowsHide: true }, () => { /* 启动器退出即完成，结果无需处理 */ });
    } catch (error) { guardianLog(`spawnOrphan failed: ${error && error.message}`); }
}

function guardianEnabled() {
    return process.platform === 'win32' && app.isPackaged && isSecurityEnabled();
}

// ===== 用“退出等待进程”判活（不能用 process.kill(pid,0)）=====
// 被 DACL 拒绝 TERMINATE 的进程退出后，其残留对象仍会让 kill(0) 返回 EPERM，
// 造成“已死却误判存活”。这里长期挂一个只持 SYNCHRONIZE 的 wait-process.ps1，
// 目标一退出它就结束，事件即时且准确。
let guardianWaiter = null;
let guardianWaitedPid = 0;

function spawnExitWaiter(pid) {
    return execFile('powershell', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(__dirname, 'scripts', 'wait-process.ps1'),
        '-ProcessId', String(pid),
    ], { windowsHide: true });
}

function stopGuardianWaiter() {
    if (guardianWaiter) {
        guardianWaiter.removeAllListeners('exit');
        try { guardianWaiter.kill(); } catch { /* 忽略 */ }
        guardianWaiter = null;
        guardianWaitedPid = 0;
    }
}

function attachGuardianWaiter(pid) {
    if (!pid || (guardianWaitedPid === pid && guardianWaiter)) return;
    stopGuardianWaiter();
    guardianWaitedPid = pid;
    guardianWaiter = spawnExitWaiter(pid);
    guardianWaiter.on('exit', (code) => {
        guardianLog(`guardian pid=${pid} exited (waiter code=${code})`);
        if (guardianWaitedPid !== pid) return; // 已切到更新的守护进程
        guardianWaiter = null;
        guardianWaitedPid = 0;
        // 状态已不可信，清掉后由巡检定时器补拉新守护进程
        const state = readGuardianState();
        if (state && state.guardianPid === pid) {
            try { fs.unlinkSync(guardianStateFile()); } catch { /* 忽略 */ }
        }
    });
    guardianWaiter.on('error', () => {
        // 等待进程自身启动失败：清空引用，让 2 秒巡检重新挂载
        if (guardianWaitedPid === pid) { guardianWaiter = null; guardianWaitedPid = 0; }
    });
}

function ensureGuardian() {
    if (!guardianEnabled()) return;
    const state = readGuardianState();
    if (state && state.guardianPid) {
        attachGuardianWaiter(state.guardianPid); // 在岗则挂等待，死亡事件触发补拉
        return;
    }
    const now = Date.now();
    if (now - guardianLastSpawn < GUARDIAN_SPAWN_GAP_MS) return; // 防拉起风暴
    const guardExe = ensureGuardianExe();
    if (!guardExe) return;
    guardianLastSpawn = now;
    clearGuardianSentinel();
    guardianLog(`spawning guardian exe=${guardExe}`);
    spawnOrphan(guardExe, [GUARDIAN_ARG, String(process.pid)]);
}

function startGuardianWatch() {
    if (!guardianEnabled()) return;
    guardianLog('startGuardianWatch');
    // 新主实例启动时旧守护已交班退出，清掉陈旧状态避免误判“已有守护在岗”
    try { fs.unlinkSync(guardianStateFile()); } catch { /* 忽略 */ }
    stopGuardianWaiter();
    clearGuardianSentinel();
    ensureGuardian();
    if (!guardianWatchTimer) guardianWatchTimer = setInterval(ensureGuardian, 2000);
}

function stopGuardianWatch() {
    if (guardianWatchTimer) { clearInterval(guardianWatchTimer); guardianWatchTimer = null; }
    stopGuardianWaiter();
    // 通知守护进程自行退出，且不要再拉起主程序
    guardianLog('stopGuardianWatch (write sentinel)');
    writeGuardianSentinel();
}

// 所有“正常退出”（托盘退出/重启等）都留下停止标记；被强杀则不会触发本事件
app.on('before-quit', () => {
    isAppQuitting = true;
    stopForegroundWatcher();
    if (guardianReadyMarked) {
        guardianLog('before-quit (graceful) -> sentinel');
        writeGuardianSentinel();
    }
});

// app.exit() 等强制退出不会触发 before-quit，这里兜底结束前台窗口探测进程
app.on('quit', () => {
    stopForegroundWatcher();
});

// 检测系统是否正在关机/注销（SM_SHUTTINGDOWN），避免在会话销毁时重新拉起
function checkSessionEnding() {
    return new Promise((resolve) => {
        try {
            execFile('powershell', [
                '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
                '-File', path.join(__dirname, 'scripts', 'check-session-ending.ps1'),
            ], { windowsHide: true, timeout: 8000 }, (error, stdout) => {
                resolve(/^\s*1\s*$/.test(String(stdout || '')));
            });
        } catch { resolve(false); }
    });
}

// 守护进程主体：无窗口、无托盘，只负责盯住主进程
async function runGuardian() {
    if (!guardianMainPid || !isProcessAlive(guardianMainPid) || guardianSentinelExists()) {
        guardianLog(`cannot start: mainPid=${guardianMainPid} alive=${!!guardianMainPid && isProcessAlive(guardianMainPid)} sentinel=${guardianSentinelExists()}`);
        app.exit(0);
        return;
    }
    // 同一时刻只允许一个守护进程在岗（状态文件里有在岗者则自行退出）
    const existing = readGuardianState();
    if (existing && existing.guardianPid !== process.pid && isProcessAlive(existing.guardianPid)) {
        guardianLog('another guardian active, exit');
        app.exit(0);
        return;
    }
    writeGuardianState({ guardianPid: process.pid, mainPid: guardianMainPid, ts: Date.now() });
    guardianLog(`guardian online watching main=${guardianMainPid} exe=${process.execPath}`);
    // 守护进程自身也加 DACL 保护，未提权的任务管理器杀不掉它
    execFile('powershell', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', path.join(__dirname, 'scripts', 'protect-process.ps1'),
        '-ProcessId', String(process.pid), '-Mode', 'protect', '-IncludeChildren',
    ], { windowsHide: true }, () => { /* 结果不影响看护逻辑 */ });

    let relaunching = false;
    const onMainGone = async (code) => {
        if (relaunching) return;
        relaunching = true;
        guardianLog(`main exited (waiter code=${code}); checking session ending...`);
        if (guardianSentinelExists()) { guardianLog('sentinel seen, exit'); app.exit(0); return; }
        // 主进程消失：关机/注销中则放行；否则拉起新主程序并交班给新守护进程
        if (await checkSessionEnding()) { guardianLog('session ending, exit'); app.exit(0); return; }
        const target = mainExePath();
        guardianLog(`relaunching main: ${target}`);
        spawnOrphan(target, []);
        setTimeout(() => { guardianLog('handoff done, exit'); app.exit(0); }, 500);
    };

    // 主进程退出等待器：目标一退出进程即结束（对 DACL 僵尸对象也准确）
    let mainWaiter = null;
    const attachMainWaiter = () => {
        mainWaiter = spawnExitWaiter(guardianMainPid);
        mainWaiter.on('exit', (code) => { onMainGone(code); });
        mainWaiter.on('error', () => { setTimeout(attachMainWaiter, 2000); });
    };
    attachMainWaiter();
    // 哨兵巡检：托盘正常退出/关密码时立即放行（强杀不会写哨兵）
    setInterval(() => {
        if (guardianSentinelExists()) { guardianLog('sentinel seen, exit'); app.exit(0); }
    }, GUARDIAN_POLL_MS);
}

ipcMain.on('security-attempt', (event, payload) => {
    const result = verifySecurityPassword(String((payload && payload.password) || ''));
    if (result.ok) {
        finishSecurityPrompt(true);
        return;
    }
    const sender = event.sender;
    if (sender && !sender.isDestroyed()) sender.send('security-attempt-result', result);
})

ipcMain.on('security-prompt-cancel', (event) => {
    // 兜底：即使主进程引用已丢失，也能关掉发起取消的那扇验证窗，避免残留挡住界面
    const senderWin = BrowserWindow.fromWebContents(event.sender);
    if (senderWin && !senderWin.isDestroyed()) senderWin.close();
    finishSecurityPrompt(false);
})

// 打开受保护页面（如“安全设置”页）前的验证：未受保护直接放行。
// 页面在已打开的窗口内，验证通过后淡出验证窗即可
ipcMain.handle('security-verify-module', async (event, moduleId) => {
    const id = String(moduleId || '');
    if (!isModuleProtected(id)) return { ok: true, required: false };
    const ok = await promptSecurityPassword('打开该页面需要验证密码', { fade: true });
    return { ok, required: true };
})

ipcMain.handle('security-status', async () => ({
    enabled: isSecurityEnabled(),
    encryptionAvailable: safeStorage.isEncryptionAvailable(),
    processGuard: processGuardActive,
    file: getSecurityFilePath(),
}))

ipcMain.handle('security-set-password', async (event, payload) => {
    const current = String((payload && payload.currentPassword) || '');
    const next = String((payload && payload.password) || '');
    if (next.length < 4) return { ok: false, error: '密码至少 4 位' };
    if (isSecurityEnabled()) {
        const verified = verifySecurityPassword(current);
        if (!verified.ok) return verified;
    }
    if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, error: '当前系统不支持安全存储（safeStorage 不可用），无法启用密码保护' };
    }
    try {
        ensureProtectedDataLayout();
        const salt = crypto.randomBytes(16).toString('hex');
        const record = { v: 1, salt, hash: hashSecurityPassword(next, salt), updatedAt: Date.now() };
        fs.writeFileSync(getSecurityFilePath(), safeStorage.encryptString(JSON.stringify(record)));
    } catch (error) {
        return { ok: false, error: (error && error.message) || '写入密钥文件失败' };
    }
    securityFailures = 0;
    securityBlockedUntil = 0;
    // 启用密码保护后立即加上进程保护、看门狗与文件删除保护：
    // 任务管理器仍可打开但无法结束本程序（结束后也会被守护进程立即重新拉起），
    // 程序文件与密码/课表配置等关键文件也无法被删除或改名
    applyProcessGuard();
    startGuardianWatch();
    applyFileGuard('protect');
    return { ok: true };
})

ipcMain.handle('security-remove-password', async (event, payload) => {
    if (!isSecurityEnabled()) return { ok: true };
    const verified = verifySecurityPassword(String((payload && payload.currentPassword) || ''));
    if (!verified.ok) return verified;
    // 必须先解除文件删除保护，再删除密码文件（否则密码文件自身的 Deny ACE
    // 会让 unlink 失败）；随后停看门狗、解除进程保护
    await applyFileGuard('restore');
    try { fs.unlinkSync(getSecurityFilePath()); } catch (error) { /* 忽略 */ }
    stopGuardianWatch();
    applyProcessGuard();
    return { ok: true };
})

// 各模块的保护开关（安全设置页使用）
ipcMain.handle('security-modules-get', async () => ({
    modules: SECURITY_MODULES,
    values: readSecurityModules(),
}))

ipcMain.handle('security-modules-set', async (event, payload) => {
    const moduleId = String((payload && payload.module) || '');
    if (!SECURITY_MODULE_IDS.has(moduleId)) return { ok: false, error: '未知的模块' };
    const settingsPath = path.join(__dirname, 'js', 'settings.js');
    const settings = readSettingsObject();
    if (!settings.security_protect || typeof settings.security_protect !== 'object') settings.security_protect = {};
    settings.security_protect[moduleId] = payload.enabled !== false;
    const formatted = `const _settings = ${JSON.stringify(settings, null, 4)}\n\nvar settings = JSON.parse(JSON.stringify(_settings))\n`;
    fs.writeFileSync(settingsPath, formatted, 'utf8');
    return { ok: true, values: readSecurityModules() };
})

// 主窗口位置模式：top（顶部居中，默认）/ top-right（顶部靠右）/ right（右侧竖排）
// 窗口位置模式：顶部三档 / 底部三档（全宽）与左右两档（竖排贴边垂直居中）
const POSITION_MODES = ['top', 'top-left', 'top-right', 'bottom', 'bottom-left', 'bottom-right', 'left', 'right'];
function normalizePositionMode(mode) {
    return POSITION_MODES.includes(mode) ? mode : 'top';
}
function readWindowPositionMode() {
    try {
        const settingsPath = path.join(__dirname, 'js', 'settings.js');
        const code = fs.readFileSync(settingsPath, 'utf8').replace(/^﻿/, '');
        const reader = new Function(`${code}; return { _settings, settings };`);
        const result = reader();
        const loaded = result && (result._settings || result.settings);
        return normalizePositionMode(loaded && loaded.window_position);
    } catch (error) {
        return 'top';
    }
}

// 按位置模式计算主窗口 bounds。
// 顶部/底部六档：全宽，窗口贴屏幕顶或底（左右对齐由渲染层 CSS 实现）；
// 左/右：按内容尺寸贴屏幕左/右侧并垂直居中。
function getMainWindowBounds(mode, contentSize) {
    const workArea = screen.getPrimaryDisplay().workArea;
    const normalized = normalizePositionMode(mode);
    const height = Math.max(40, Math.min(Math.round(Number(contentSize?.height) || 200), workArea.height));
    if (normalized === 'left' || normalized === 'right') {
        const width = Math.max(80, Math.min(Math.round(Number(contentSize?.width) || 420), workArea.width));
        return {
            x: normalized === 'left' ? workArea.x : workArea.x + workArea.width - width,
            y: workArea.y + Math.round((workArea.height - height) / 2),
            width,
            height
        };
    }
    const atBottom = normalized.startsWith('bottom');
    return {
        x: workArea.x,
        y: atBottom ? workArea.y + workArea.height - height : workArea.y,
        width: workArea.width,
        height
    };
}

// 保存设置/配置后统一走这里 reload：reload 前从磁盘同步最新位置模式，
// 模式变化时立刻重定位，避免新页面异步测量期间窗口位置/尺寸错乱
function reloadMainWindow() {
    if (!win || win.isDestroyed()) return;
    const nextMode = readWindowPositionMode();
    if (nextMode !== win.__positionMode) {
        win.__positionMode = nextMode;
        win.setBounds(getMainWindowBounds(nextMode, null));
    }
    win.reload();
}

// 把 auto 解析为当前实际的深/浅色（user32 亚克力需要自行给 tint，系统不会自动配色）
function resolveConcreteTheme(mode) {
    if (mode === 'dark' || mode === 'light') return mode;
    return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

// 将主题模式应用到单个亚克力窗口：
//  - DWM 后端（Win11 22H2+）：交给系统材质自动呈现深浅色
//  - user32 后端（Win10 / Win11 21H2）：手动切换亚克力 tint，保证底色与可读性
function applyAcrylicTheme(winObj, mode) {
    if (!winObj || winObj.isDestroyed() || !winObj.__acrylic) return;
    const normalized = mode === 'dark' || mode === 'light' ? mode : 'auto';
    winObj.__themeMode = normalized;
    try {
        if (winObj.__acrylicBackend === 'user32') {
            const tint = USER32_ACRYLIC_TINT[resolveConcreteTheme(normalized)];
            // ACCENT_ENABLE_ACRYLICBLURBEHIND = 4
            winObj.setCustomEffect(4, tint.color, tint.alpha);
        } else if (normalized === 'dark') {
            winObj.setDarkTheme();
        } else if (normalized === 'light') {
            winObj.setLightTheme();
        } else {
            winObj.setAutoTheme();
        }
    } catch (error) {
        console.log('[acrylic] 主题应用失败:', error && error.message ? error.message : error);
    }
}

// 系统主题在“跟随系统”模式下变化时，user32 后端窗口需要重新着色
nativeTheme.on('updated', () => {
    acrylicWindows.forEach((winObj) => {
        if (winObj.__acrylicBackend === 'user32'
            && (!winObj.__themeMode || winObj.__themeMode === 'auto')) {
            applyAcrylicTheme(winObj, 'auto');
        }
    });
    // 把解析后的具体深浅色广播给所有窗口：渲染层据此同步 Fluent 主题与 data-theme，
    // 避免材质已跟随系统、界面仍停留在切换前取值的深浅色错配。
    const concrete = resolveConcreteTheme('auto');
    BrowserWindow.getAllWindows().forEach((winObj) => {
        if (!winObj.isDestroyed() && winObj.webContents && !winObj.webContents.isDestroyed()) {
            winObj.webContents.send('system-theme-resolved', concrete);
        }
    });
});

// 把主题模式广播到主课表条与所有亚克力设置窗口（保存同步与"选择即预览"共用）
function broadcastThemeMode(mode) {
    const normalized = mode === 'dark' || mode === 'light' ? mode : 'auto';
    acrylicWindows.forEach((winObj) => {
        applyAcrylicTheme(winObj, normalized);
        if (!winObj.isDestroyed() && winObj.webContents && !winObj.webContents.isDestroyed()) {
            winObj.webContents.send('settings-theme-changed', normalized);
        }
    });
    // 主界面课表条（非亚克力窗口）：携带模式参数，渲染层直接切换 data-theme
    if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
        win.webContents.send('theme-mode-changed', normalized);
    }
}

// 创建带 Win11 Mica 材质的设置窗口。
// 非 Windows 或 mica-electron 不可用时静默降级为普通 BrowserWindow（渲染层保持不透明外观）。
// 21H2 等环境下，透明/亚克力窗口在最小化还原或重新显示后可能整窗变白
// （DWM 表面丢失且不再重绘）。统一在 show / restore 时让渲染层失效重绘，
// 并给 user32 亚克力窗口补一次 tint，尽可能恢复到正常画面。
function guardRepaint(winObj) {
    if (!winObj || winObj.__repaintGuarded) return;
    winObj.__repaintGuarded = true;
    const repaint = () => {
        if (winObj.isDestroyed()) return;
        try {
            const contents = winObj.webContents;
            if (contents && !contents.isDestroyed()) contents.invalidate();
        } catch (error) { /* 忽略 */ }
        if (winObj.__acrylicBackend === 'user32') {
            try { applyAcrylicTheme(winObj, winObj.__themeMode || readThemeMode()); } catch (error) { /* 忽略 */ }
        }
    };
    winObj.on('restore', repaint);
    winObj.on('maximize', repaint);
    winObj.on('show', () => setTimeout(repaint, 60));
}

// 首帧渲染完成后再显示（ready-to-show），并保留 2.5s 兜底，
// 避免加载失败时窗口永不出现；透明/Mica 窗口在首帧前显示会闪一下白底
function scheduleFirstShow(winObj, deferShow) {
    if (!deferShow) return;
    let shown = false;
    const show = () => {
        if (shown || winObj.isDestroyed()) return;
        shown = true;
        winObj.show();
    };
    winObj.once('ready-to-show', show);
    setTimeout(show, 2500);
}

function createSettingsWindow(options) {
    const deferShow = options.show !== true;
    const windowOptions = deferShow ? { ...options, show: false } : options;
    if (!acrylicAvailable) {
        const winObj = new BrowserWindow(windowOptions);
        scheduleFirstShow(winObj, deferShow);
        guardRepaint(winObj);
        return winObj;
    }
    // MicaBrowserWindow 构造函数会强制 transparent=true（Electron 27-40）与透明 backgroundColor
    const winObj = new micaElectron.MicaBrowserWindow(windowOptions);
    winObj.__acrylic = true;
    try {
        if (dwmBackdropSupported) {
            // Win11 22H2+：DWM Mica 云母材质
            winObj.__acrylicBackend = 'dwm';
            winObj.setMicaEffect();
            winObj.setRoundedCorner();
        } else {
            // Win10 / Win11 21H2：user32 亚克力。
            // 21H2 不支持 DWMWA_SYSTEMBACKDROP_TYPE，若仍调用 DWM 材质接口，
            // 被强制全透明的窗口会因没有任何底色而“完全透明/看不见亚克力”。
            winObj.__acrylicBackend = 'user32';
            if (micaElectron.IS_WINDOWS_11) {
                // 圆角偏好属性 21H2(22000) 已支持
                winObj.setRoundedCorner();
            }
            applyAcrylicTheme(winObj, readThemeMode());
        }
        if (winObj.__acrylicBackend === 'dwm') {
            applyAcrylicTheme(winObj, readThemeMode());
        }
    } catch (error) {
        console.log('[acrylic] 材质应用失败，窗口仍以普通方式显示:', error && error.message ? error.message : error);
    }
    acrylicWindows.add(winObj);
    winObj.on('closed', () => acrylicWindows.delete(winObj));

    // 通过 URL 参数把已保存的主题模式告知渲染层，使窗口首帧就呈现正确的深浅色。
    // 否则渲染层先以 auto（可能为浅色）挂载、再异步读取设置文件切换，
    // 读取一旦失败或变慢，窗口就会停留在“浅色背景 + 深色标题栏”的错配状态。
    const originalLoadFile = winObj.loadFile.bind(winObj);
    winObj.loadFile = (filePath, options = {}) => {
        return originalLoadFile(filePath, {
            ...options,
            query: { ...(options.query || {}), themeMode: readThemeMode() },
        });
    };

    // mica-electron 在无边框窗口首次显示时会执行一次 hide()→修改 DWM 帧样式→show()。
    // 模态子窗口（临时调课、加载临时课表、退出确认）在这一过程中会被系统重新计算尺寸，
    // 实测会被压到最小约束（560x460 变成 420x240，无最小约束时缩成 140x115）。
    // 等它的样式处理（约 60ms）完成后，把窗口恢复为创建时预期的尺寸与居中位置；
    // 仅纠正一次，不影响用户随后手动拖拽调整（resizable 窗口的预期尺寸已含尺寸记忆）。
    let initialSizeRestored = false;
    const restoreInitialBounds = () => {
        const timer = setTimeout(() => {
            if (initialSizeRestored) return;
            initialSizeRestored = true;
            if (winObj.isDestroyed()) return;
            const expectedW = Number(options.width);
            const expectedH = Number(options.height);
            if (Number.isFinite(expectedW) && Number.isFinite(expectedH)) {
                const [currentW, currentH] = winObj.getSize();
                if (currentW !== expectedW || currentH !== expectedH) {
                    winObj.setSize(expectedW, expectedH);
                    if (options.center) winObj.center();
                }
            }
            // user32 亚克力可能在 mica 的 hide()→show() 序列后被系统重置，再补一次
            if (winObj.__acrylicBackend === 'user32') {
                applyAcrylicTheme(winObj, winObj.__themeMode || readThemeMode());
            }
        }, 160);
        winObj.on('closed', () => clearTimeout(timer));
    };
    winObj.on('show', restoreInitialBounds);

    scheduleFirstShow(winObj, deferShow);
    guardRepaint(winObj);

    return winObj;
}

function openConfigEditorWindow(unlocked) {
    // 启用密码保护且“课表配置编辑器”模块受保护时：打开前需验证
    if (isModuleProtected('editor') && unlocked !== true) {
        // handoff：验证窗保留到目标窗口显示，形成“密码窗 → 编辑器”的过渡
        withSecurity('打开课表配置编辑器需要验证密码', { handoff: true }).then((ok) => { if (ok) openConfigEditorWindow(true); });
        return;
    }
    if (configEditorWin && !configEditorWin.isDestroyed()) {
        configEditorWin.show();
        configEditorWin.focus();
        releaseSecurityPromptHandoff();
        return;
    }

    configEditorWin = createSettingsWindow(applyWindowSizeMemory('configEditor', {
        width: 1200,
        height: 820,
        center: true,
        frame: false,
        minWidth: 980,
        minHeight: 620,
        title: '课表配置编辑器',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true
        }
    }))
    configEditorWin.loadFile(path.join(__dirname, 'dist', 'config-editor.html'))
    saveWindowSizeOnClose('configEditor', configEditorWin)
    // 目标窗口显示后聚焦并淡出验证窗（等 mica 首次 hide→show 序列走完再淡出，避免中间空一帧）
    configEditorWin.once('show', () => {
        configEditorWin.focus();
        setTimeout(releaseSecurityPromptHandoff, 150);
    })
    configEditorWin.on('closed', () => {
        configEditorWin = undefined;
    })
}

function openSoftwareSettingsWindow(page, unlocked) {
    // 启用密码保护且“软件设置”模块受保护时：打开前需验证
    if (isModuleProtected('settings') && unlocked !== true) {
        // handoff：验证窗保留到目标窗口显示，形成“密码窗 → 软件设置”的过渡
        withSecurity('打开软件设置需要验证密码', { handoff: true }).then((ok) => { if (ok) openSoftwareSettingsWindow(page, true); });
        return;
    }
    const targetPage = typeof page === 'string' && page ? page : null;
    if (softwareSettingsWin && !softwareSettingsWin.isDestroyed()) {
        softwareSettingsWin.show();
        softwareSettingsWin.focus();
        // 已打开时通知它切换到指定页面（如插件的“常用应用”浮窗齿轮 -> 插件页）
        if (targetPage) {
            softwareSettingsWin.webContents.send('settings-navigate', targetPage);
        }
        releaseSecurityPromptHandoff();
        return;
    }

    softwareSettingsWin = createSettingsWindow(applyWindowSizeMemory('softwareSettings', {
        width: 1200,
        height: 820,
        center: true,
        frame: false,
        resizable: true,
        minWidth: 980,
        minHeight: 620,
        title: '软件设置',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true
        }
    }));
    softwareSettingsWin.loadFile(path.join(__dirname, 'dist', 'software-settings.html'), {
        query: targetPage ? { page: targetPage } : undefined
    });
    saveWindowSizeOnClose('softwareSettings', softwareSettingsWin);
    // 目标窗口显示后聚焦并淡出验证窗（等 mica 首次 hide→show 序列走完再淡出，避免中间空一帧）
    softwareSettingsWin.once('show', () => {
        softwareSettingsWin.focus();
        setTimeout(releaseSecurityPromptHandoff, 150);
    });
    softwareSettingsWin.on('closed', () => {
        softwareSettingsWin = undefined;
    });
}

// 任意窗口请求打开软件设置（可指定初始页面，如插件浮窗的“设置”按钮）
ipcMain.on('open-software-settings', (event, page) => {
    openSoftwareSettingsWindow(typeof page === 'string' ? page : undefined);
})

// “临时调课”专用窗口：由主窗口生成七天有效课表快照，避免在独立窗口
// 重复实现 daily_schedule、课表内/多课表轮换及当天手动日程等规则。
async function openTempAdjustWindow() {
    if (tempAdjustWin && !tempAdjustWin.isDestroyed()) {
        tempAdjustWin.show();
        tempAdjustWin.focus();
        return;
    }
    if (tempAdjustOpening) return;
    tempAdjustOpening = true;
    try {
        resetTempCourseChangesIfExpired();
        let context = {};
        if (win && !win.isDestroyed()) {
            try {
                const changes = JSON.stringify(runtimeTempCourseChanges || null);
                const snapshot = await win.webContents.executeJavaScript(
                    `JSON.stringify(getTempAdjustContext(${changes}))`,
                    true
                );
                context = JSON.parse(snapshot);
            } catch (error) {
                console.log('[tempAdjust] failed to read week schedule:', error);
            }
        }

        tempAdjustWin = createSettingsWindow(applyWindowSizeMemory('tempAdjust', {
            width: 1180,
            height: 800,
            center: true,
            frame: false,
            resizable: true,
            minWidth: 960,
            minHeight: 640,
            title: '临时调课',
            webPreferences: {
                nodeIntegration: true,
                contextIsolation: false,
                enableRemoteModule: true
            }
        }));
        const targetWindow = tempAdjustWin;
        targetWindow.loadFile(path.join(__dirname, 'dist', 'temp-adjust.html'), {
            query: { data: encodeURIComponent(JSON.stringify(context)) }
        });
        saveWindowSizeOnClose('tempAdjust', targetWindow);
        targetWindow.on('closed', () => {
            if (tempAdjustWin === targetWindow) tempAdjustWin = undefined;
        });
    } finally {
        tempAdjustOpening = false;
    }
}

async function openCourseFusionWindow() {
    if (courseFusionWin && !courseFusionWin.isDestroyed()) {
        courseFusionWin.focus();
        return;
    }

    // 融合窗只加载主窗当前正在显示的课表（使用“加载临时课表”时即为临时日程）
    let fusionContext = { dayIndex: 0, temp: 0 };
    if (win && !win.isDestroyed()) {
        try {
            fusionContext = await win.webContents.executeJavaScript(
                'JSON.stringify({dayIndex: getCurrentDayScheduleIndex(), temp: (function(){var d=new Date();return getCurrentEditedDay(d)!==d.getDay();})()})',
                true
            );
            fusionContext = JSON.parse(fusionContext);
        } catch (error) {
            console.log('[courseFusion] failed to read current day index:', error);
        }
    }

    courseFusionWin = createSettingsWindow(applyWindowSizeMemory('courseFusion', {
        width: 760,
        height: 680,
        center: true,
        frame: false,
        resizable: true,
        minWidth: 620,
        minHeight: 560,
        title: '课程融合',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true
        }
    }));
    courseFusionWin.loadFile(path.join(__dirname, 'dist', 'course-fusion.html'), {
        query: {
            dayIndex: String(Number.isInteger(fusionContext.dayIndex) ? fusionContext.dayIndex : 0),
            temp: fusionContext.temp ? '1' : '0'
        }
    });
    saveWindowSizeOnClose('courseFusion', courseFusionWin);
    courseFusionWin.on('closed', () => {
        courseFusionWin = undefined;
    });
}

// “提前放学”临时设置窗口：输入当天的放学时间（深浅色由 createSettingsWindow
// 经 URL 参数注入，跟随软件状态）。内容只保存在主进程内存：重启后不恢复，
// 当天结束后自动恢复默认课表
function openEarlyDismissalWindow() {
    if (earlyDismissalWin && !earlyDismissalWin.isDestroyed()) {
        earlyDismissalWin.focus();
        return;
    }
    earlyDismissalWin = createSettingsWindow(applyWindowSizeMemory('earlyDismissal', {
        width: 480,
        height: 380,
        center: true,
        frame: false,
        resizable: true,
        minWidth: 420,
        minHeight: 320,
        title: '提前放学',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true
        }
    }));
    earlyDismissalWin.loadFile(path.join(__dirname, 'dist', 'early-dismissal.html'));
    saveWindowSizeOnClose('earlyDismissal', earlyDismissalWin);
    earlyDismissalWin.on('closed', () => {
        earlyDismissalWin = undefined;
    });
}

// 启动主界面（主课表窗口 + 托盘菜单）。首次启动时会在欢迎向导完成后再调用
function startMainWindow() {
    if (win && !win.isDestroyed()) return;
    // 兜底：课表目录为空时先落一份默认课表，避免主界面读到空配置显示乱码
    try {
        if (listScheduleConfigFiles().length === 0) ensureFirstRunScheduleConfig();
    } catch (error) {
        console.error('[startup] 检查课表文件失败:', error);
    }
    createWindow()
    createTrayMenu()
    const handle = win.getNativeWindowHandle();
    DisableMinimize(handle); // Thank to peter's project https://github.com/tbvjaos510/electron-disable-minimize
    startForegroundWatcher()
}

// 显示 / 恢复主界面：供托盘菜单“显示主界面”调用。
// 主界面仍在则显示并聚焦；若主窗口已被销毁（罕见，如渲染进程崩溃后窗口被回收），则重建。
function showMainWindow() {
    if (win && !win.isDestroyed()) {
        if (!win.isVisible()) win.show();
        win.focus();
        if (store.get('isWindowAlwaysOnTop', true)) win.setAlwaysOnTop(true, 'floating');
        return;
    }
    // 清理旧窗口残留的定时器后重建（createWindow 内部也会先清，这里双保险）
    if (mainHeartbeatTimer) { clearInterval(mainHeartbeatTimer); mainHeartbeatTimer = null; }
    if (mainCursorTimer) { clearInterval(mainCursorTimer); mainCursorTimer = null; }
    createWindow();
    try { DisableMinimize(win.getNativeWindowHandle()); } catch (error) { /* 忽略 */ }
    startForegroundWatcher();
}

app.whenReady().then(() => {
    // 守护进程模式：不创建任何窗口/托盘，仅运行看护逻辑
    if (guardianMode) {
        runGuardian();
        return;
    }
    // 最先执行：建立受保护数据目录并迁移旧版关键文件，后续所有
    // 密码/调课数据读写都依赖该路径
    ensureProtectedDataLayout()
    ensureThemeDir()
    ensurePluginsDir()
    loadActivePlugins()
    // 启动时恢复本周临时调课（weekStart 不匹配或旧格式则清空）
    loadTempCourseChanges()
    // 天气设置：开启“自动获取位置”且未指定城市时，启动后后台刷新一次坐标
    const weatherStartup = readWeatherSettings();
    if (weatherStartup.autoLocate && !weatherStartup.city) {
        setTimeout(() => {
            resolveGeoByIp(weatherStartup.allowInsecureHttp).then((geo) => {
                writeWeatherSettings({ latitude: geo.latitude, longitude: geo.longitude, city_name: geo.cityName || '' });
            }).catch(() => { /* 启动定位失败时沿用原坐标 */ });
        }, 4000);
    }
    Menu.setApplicationMenu(null)
    setAutoLaunch()
    setHighPriorityLaunch()
    // 已启用密码保护：恢复进程保护与看门狗；未启用：确保上一会话的看门狗已停止
    applyProcessGuard()
    if (guardianEnabled()) {
        startGuardianWatch()
    } else {
        stopGuardianWatch()
    }
    // 文件删除保护同样需要在启动时恢复；未启用密码时做一次 restore，
    // 清掉可能残留的 Deny ACE（保证可逆性）
    applyFileGuard(guardianEnabled() ? 'protect' : 'restore')
    guardianReadyMarked = true
    guardianLog(`main ready, guardianEnabled=${guardianEnabled()}`)

    // 首次启动（js/settings.js 不存在且 scheduleConfig 为空）先显示欢迎向导，
    // 完成（或直接关闭）后再创建主界面；后续启动直接进入主界面
    if (isFirstRun()) {
        openWelcomeWindow()
    } else {
        startMainWindow()
    }
})

// ===== 窗口存在时隐藏 =====
// 开启“窗口置顶”后可在右键菜单中启用本项：当有其它软件的窗口处于前台
// （即焦点不在桌面）时，主界面自动进入“上课隐藏”外观，只保留倒计时。
// 前台窗口由常驻 PowerShell 进程轮询（GetForegroundWindow），桌面/任务栏/
// 本程序自身的窗口不计入。
const FOREGROUND_IGNORED_CLASSES = new Set([
    // 桌面与任务栏
    'Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd',
    // 开始菜单 / 任务视图等系统 Shell 界面
    'Windows.UI.Core.CoreWindow', 'XamlExplorerHostIslandWindow', 'MultitaskingViewFrame',
]);
let foregroundWatcher = null;
let foregroundWatcherStopping = false;
let foregroundHasOtherWindow = false;

function windowHideEnabled() {
    return store.get('isWindowAlwaysOnTop', true) && store.get('isHideWhenWindowExists', false);
}

// “上课隐藏”与“窗口存在时隐藏”任一条件成立即隐藏课表、只显示倒计时
function computeClassHidden() {
    return store.get('isDuringClassHidden', false)
        || (windowHideEnabled() && foregroundHasOtherWindow);
}

function pushClassHiddenState() {
    if (win && !win.isDestroyed()) {
        win.webContents.send('ClassHidden', computeClassHidden());
    }
}

function applyForegroundWindow(className, pid) {
    const ignored = !className
        || !Number.isFinite(pid) || pid <= 0
        || pid === process.pid
        || FOREGROUND_IGNORED_CLASSES.has(className);
    const hasOther = !ignored;
    if (hasOther === foregroundHasOtherWindow) return;
    foregroundHasOtherWindow = hasOther;
    pushClassHiddenState();
}

function startForegroundWatcher() {
    if (foregroundWatcher || !windowHideEnabled()) return;
    try {
        foregroundWatcherStopping = false;
        foregroundWatcher = spawn('powershell.exe', [
            '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', path.join(__dirname, 'scripts', 'foreground-window.ps1'),
            '-ParentPid', String(process.pid),
        ], { windowsHide: true });
    } catch (error) {
        foregroundWatcher = null;
        return;
    }
    const watcher = foregroundWatcher;
    let buffer = '';
    watcher.stdout.on('data', (chunk) => {
        buffer += chunk.toString();
        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, index).trim();
            buffer = buffer.slice(index + 1);
            if (!line) continue;
            const [className = '', pidText = ''] = line.split('\t');
            applyForegroundWindow(className.trim(), Number(pidText));
        }
    });
    watcher.stderr.on('data', () => { /* PowerShell 偶发警告不影响功能 */ });
    watcher.on('error', () => {
        if (foregroundWatcher === watcher) foregroundWatcher = null;
    });
    watcher.on('exit', () => {
        if (foregroundWatcher === watcher) foregroundWatcher = null;
        if (foregroundHasOtherWindow) {
            foregroundHasOtherWindow = false;
            pushClassHiddenState();
        }
        // 非主动停止（进程意外退出）且仍需要检测时稍后重启
        if (!foregroundWatcherStopping && windowHideEnabled()) {
            setTimeout(startForegroundWatcher, 3000);
        }
    });
}

function stopForegroundWatcher() {
    foregroundWatcherStopping = true;
    if (foregroundWatcher) {
        try { foregroundWatcher.kill(); } catch (error) { /* 忽略 */ }
        foregroundWatcher = null;
    }
    if (foregroundHasOtherWindow) {
        foregroundHasOtherWindow = false;
        pushClassHiddenState();
    }
}

// ===== 首次启动欢迎向导 =====
// 触发条件：js/settings.js 不存在，且 scheduleConfig 目录为空（全新安装或配置被清空）。
// 向导按“外观 → 组件 → 偏好 → 完成”的顺序收集设置，写入 settings.js 与本地存储后
// 才真正创建主界面；之后启动直接进入主界面。
let welcomeWin = undefined;
// 标记首次启动流程已结束，避免“完成”后窗口 closed 事件重复写入默认设置
let firstRunFinished = false;

// 与 js/settings.js 中的默认值保持一致：首次启动时该文件不存在，
// 向导需要据此生成完整的配置文件，避免主界面因缺少字段而异常。
const DEFAULT_SETTINGS_TEMPLATE = {
    rotation_offset: { 2: 0, 3: 0, 4: 0 },
    semester_start_date: '2024-09-01',
    semester_start_week: 1,
    rotation_mode: 'timetable',
    multi_rotation_entries: [],
    custom_text: '请输入文本',
    reminder_color: '#114514',
    reminder_class: {
        upcoming_enabled: false,
        start_enabled: true,
        end_enabled: false,
        upcoming_seconds: 300,
        upcoming_text: '即将上课',
        start_text: '上课',
        end_text: '下课',
    },
    reminder_custom: [],
    reminder_enabled: true,
    reminder_weather: { enabled: false, time: '07:00', city: '', extreme_enabled: false, quake_enabled: false },
    reminder_advanced: { sound_enabled: true, sound_source: 'builtin', sound_file: '', ontop_enabled: false, fullscreen_enabled: true },
    theme_mode: 'dark',
    component_layout: [[
        { id: 'date-1789104872317-9mnvj', type: 'date', options: {} },
        { id: 'schedule-1794724329429-bxvaf', type: 'schedule', options: { nextDay: 'afterSchool' } },
        {
            id: 'countdown-1789104879309-ypmj9',
            type: 'countdown',
            options: { mode: 'date', target: '2027-06-07', start: '2026-09-01', showProgress: true },
        },
    ]],
    css_style: {
        '--center-font-size': '40px',
        '--corner-font-size': '14px',
        '--countdown-font-size': '25px',
        '--global-border-radius': '7px',
        '--global-bg-opacity': '0.5',
        '--container-bg-padding': '8px 14px',
        '--countdown-bg-padding': '5px 12px',
        '--container-space': '10px',
        '--top-space': '15px',
        '--main-horizontal-space': '8px',
        '--divider-width': '2px',
        '--divider-margin': '6px',
        '--triangle-size': '16px',
        '--sub-font-size': '15px',
    },
    window_position: 'top',
    weather: { latitude: 37.8694, longitude: 112.5603, city_name: '太原' },
    countdown_style: 'floating',
};

function isFirstRun() {
    // 课表目录为空时，无论 settings.js 是否存在都必须走欢迎向导：
    // 没有课表文件主界面无法渲染（会显示空课表/乱码），只能靠向导创建默认课表
    try {
        if (listScheduleConfigFiles().length === 0) return true;
    } catch (error) {
        // 目录不可读时按“非首次”处理，避免卡在向导里
    }
    const settingsPath = path.join(__dirname, 'js', 'settings.js');
    return !fs.existsSync(settingsPath);
}

// 首次启动的默认课表文件：欢迎向导一打开就创建并设为当前生效，
// 避免主界面启动时因课表目录为空而读取配置失败。
// 文件名沿用本次需求指定的 Deafult.js（拼写如此）。
const FIRST_RUN_SCHEDULE_CONFIG_FILE = 'Deafult.js';

function buildDefaultScheduleConfig() {
    const names = [
        { Chinese: '周日', English: 'SUN' },
        { Chinese: '周一', English: 'MON' },
        { Chinese: '周二', English: 'TUE' },
        { Chinese: '周三', English: 'WED' },
        { Chinese: '周四', English: 'THR' },
        { Chinese: '周五', English: 'FRI' },
        { Chinese: '周六', English: 'SAT' },
    ];
    return {
        countdown_target: 'hidden',
        time_source: 'offset',
        week_display: true,
        subject_name: {},
        timetable: { workday: {} },
        divider: { workday: [] },
        // 空白课表：所有日期均无课程，主界面显示“暂无课程”占位
        daily_class: names.map((day) => ({
            Chinese: day.Chinese,
            English: day.English,
            classList: [],
            timetable: 'workday',
        })),
        daily_schedule: [0, 1, 2, 3, 4, 5, 6],
        daily_rotation_mode: {},
        daily_rotation: {},
    };
}

function ensureFirstRunScheduleConfig() {
    ensureScheduleConfigDir();
    const target = path.join(SCHEDULE_CONFIG_DIR, FIRST_RUN_SCHEDULE_CONFIG_FILE);
    if (!fs.existsSync(target)) {
        const config = buildDefaultScheduleConfig();
        // 与现有课表文件保持相同结构（头声明 + 导出变量），供课表编辑器直接读取
        const content = `// 电子课表默认课表配置（首次启动向导自动创建）\n// 可在“软件设置 → 课表编辑”中修改，也可直接编辑本文件\nconst _scheduleConfig = ${JSON.stringify(config, null, 4)}\n\nvar scheduleConfig = JSON.parse(JSON.stringify(_scheduleConfig))\n`;
        try {
            fs.writeFileSync(target, content, 'utf8');
        } catch (error) {
            console.error('[welcome] 创建默认课表文件失败:', error);
            return;
        }
    }
    // 默认启用该课表文件
    store.set('activeScheduleConfigFile', FIRST_RUN_SCHEDULE_CONFIG_FILE);
}

function readWelcomeSettings() {
    const defaults = JSON.parse(JSON.stringify(DEFAULT_SETTINGS_TEMPLATE));
    const current = readSettingsObject();
    const merged = { ...defaults, ...current };
    merged.css_style = { ...defaults.css_style, ...(current && current.css_style ? current.css_style : {}) };
    return merged;
}

// 写入首次启动收集到的设置：合并默认值后落盘，并同步本地存储中的偏好开关
function applyFirstRunSettings(payload) {
    const settingsPath = path.join(__dirname, 'js', 'settings.js');
    const next = readWelcomeSettings();
    if (payload && typeof payload === 'object') {
        if (payload.theme_mode === 'dark' || payload.theme_mode === 'light' || payload.theme_mode === 'auto') {
            next.theme_mode = payload.theme_mode;
        }
        if (typeof payload.active_theme === 'string') {
            next.active_theme = payload.active_theme;
        }
        if (payload.css_style && typeof payload.css_style === 'object') {
            next.css_style = { ...next.css_style, ...payload.css_style };
        }
        const preferences = payload.preferences;
        if (preferences && typeof preferences === 'object') {
            ['isDuringClassCountdown', 'isDuringClassHidden', 'isWindowAlwaysOnTop', 'isHideWhenWindowExists'].forEach((key) => {
                if (typeof preferences[key] === 'boolean') store.set(key, preferences[key]);
            });
            // “窗口存在时隐藏”依赖“窗口置顶”，未置顶时强制关闭，保持菜单状态一致
            if (!store.get('isWindowAlwaysOnTop', true)) store.set('isHideWhenWindowExists', false);
        }
    }
    const formatted = `const _settings = ${JSON.stringify(next, null, 4)}\n\nvar settings = JSON.parse(JSON.stringify(_settings))\n`;
    try {
        fs.writeFileSync(settingsPath, formatted, 'utf8');
    } catch (error) {
        console.error('[welcome] 写入默认设置失败:', error);
    }
    broadcastThemeMode(next.theme_mode);
    broadcastActiveTheme();
}

function finishFirstRunSetup(payload) {
    if (firstRunFinished) return;
    firstRunFinished = true;
    applyFirstRunSettings(payload);
    // 先创建主窗口再关闭向导：避免出现“最后一个窗口已关闭”导致 app 直接退出的空档
    startMainWindow();
    if (welcomeWin && !welcomeWin.isDestroyed()) {
        welcomeWin.close();
    }
}

function openWelcomeWindow() {
    if (welcomeWin && !welcomeWin.isDestroyed()) {
        welcomeWin.show();
        welcomeWin.focus();
        return;
    }
    // 向导开始即创建默认课表并设为当前生效，保证完成后主界面能正常加载配置
    ensureFirstRunScheduleConfig();
    welcomeWin = createSettingsWindow({
        width: 880,
        height: 660,
        center: true,
        frame: false,
        resizable: false,
        minimizable: true,
        maximizable: false,
        title: '欢迎使用电子课表',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true,
        },
    });
    welcomeWin.loadFile(path.join(__dirname, 'dist', 'welcome.html'));
    welcomeWin.on('closed', () => {
        welcomeWin = undefined;
        // 未点击完成直接关闭向导：视为采用默认设置，保证主界面能正常启动
        if (!firstRunFinished) finishFirstRunSetup(null);
    });
}

ipcMain.handle('welcome-get-state', async () => ({
    settings: readWelcomeSettings(),
    themePacks: readThemePacks().map((pack) => ({ id: pack.id, name: pack.name })),
    preferences: {
        isDuringClassCountdown: store.get('isDuringClassCountdown', true),
        isDuringClassHidden: store.get('isDuringClassHidden', false),
        isWindowAlwaysOnTop: store.get('isWindowAlwaysOnTop', true),
        isHideWhenWindowExists: store.get('isHideWhenWindowExists', false),
    },
}))

ipcMain.handle('welcome-complete', async (event, payload) => {
    finishFirstRunSetup(payload);
    return true;
})

function createTrayMenu() {
    if (tray && !tray.isDestroyed()) {
        tray.destroy();
    }
    // 菜单窗口无论托盘是否创建成功都预热，避免角标点击弹出时才加载；
    // 托盘创建失败也不能中断后续启动流程（天气/自启/进程保护等）
    try {
        const image = nativeImage.createFromPath(trayIconPath);
        if (image.isEmpty()) {
            throw new Error('托盘图标为空或无效: ' + trayIconPath);
        }
        tray = new Tray(image)
        tray.setToolTip('电子课表 - by lsl and TEG6129BEV15')
        // 左键/右键均弹出自绘菜单（按钮、字体、图标整体放大）
        tray.on('click', openTrayMenu)
        tray.on('right-click', openTrayMenu)
    } catch (error) {
        tray = undefined;
        console.error('创建托盘失败（菜单仍可通过主界面角标打开）:', error);
    }
    // 启动即预创建并加载菜单窗口，避免首次点击时才加载导致“页面缺失/延迟”
    ensureTrayMenuWindow()
}

// ===== 自绘托盘菜单（独立的透明无边框窗口） =====
const TRAY_MENU_WIDTH = 248;
// 窗口与菜单等大（不再为投影预留透明边距）：透明边距同属窗口，会吞掉边框位置的点击，
// 表现为菜单四周一圈点不穿的灰边。圆角由 CSS 自绘，配合 roundedCorners:false 消除 Win11 的 DWM 方角残影
const TRAY_MENU_SHADOW_MARGIN = 0;
const TRAY_MENU_WINDOW_WIDTH = TRAY_MENU_WIDTH + TRAY_MENU_SHADOW_MARGIN * 2;
let trayMenuWin = undefined;
let trayMenuReady = false;
// true 表示本次收到尺寸后需要定位并弹出窗口；勾选状态刷新时只更新尺寸
let trayMenuPendingShow = false;
// 组件角标点击时的弹出锚点：{ x, top, bottom, preferBelow }
let trayMenuAnchor = null;
// 最近一次实际弹出的时间戳，用于屏蔽 showInactive 瞬间的失焦抖动
let trayMenuShownAt = 0;
// 本次弹出的材质底图（截图 Promise + 所在显示器），弹出后按最终位置裁切下发
let trayMenuBackdrop = null;

const iconUrl = (name) => require('url').pathToFileURL(path.join(__dirname, 'image', name)).href;

// “显示主界面”托盘项的内联图标（显示器），沿用菜单 svg 描边样式
const SHOW_MAIN_SVG = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>';

function buildTrayMenuModel() {
    const items = [
        { id: 'showMain', label: '显示主界面', svgText: SHOW_MAIN_SVG },
        { id: 'adjust', label: '临时调课', icon: iconUrl('adjust.png') },
        { id: 'fusion', label: '课程融合', icon: iconUrl('fusion.png') },
        { id: 'dismissal', label: '提前放学', icon: iconUrl('clock.png') },
        { id: 'temp', label: '加载临时课表', icon: iconUrl('toggle.png') },
        { type: 'separator' },
        { id: 'countdown', label: '课上计时', type: 'checkbox', checked: store.get('isDuringClassCountdown', true) },
        { id: 'ontop', label: '窗口置顶', type: 'checkbox', checked: store.get('isWindowAlwaysOnTop', true) },
        { id: 'hidden', label: '上课隐藏', type: 'checkbox', checked: store.get('isDuringClassHidden', false) },
        {
            id: 'windowHide',
            label: '窗口存在时隐藏',
            type: 'checkbox',
            checked: store.get('isHideWhenWindowExists', false),
            // 仅在“窗口置顶”开启时可更改：未置顶时其它窗口本就会遮挡课表，无需该模式
            disabled: !store.get('isWindowAlwaysOnTop', true),
            hint: store.get('isWindowAlwaysOnTop', true) ? '' : '需先开启“窗口置顶”',
        },
        { type: 'separator' },
        { id: 'editor', label: '课表配置编辑器', icon: iconUrl('editor.png') },
        { id: 'settings', label: '软件设置', icon: iconUrl('setting.png') },
        { type: 'separator' }
    ];
    // 插件扩展的托盘菜单项（如“点名”）：跟随在固定项之后
    const pluginActions = getPluginTrayActions();
    pluginActions.forEach((action) => items.push(action));
    if (pluginActions.length) items.push({ type: 'separator' });
    items.push(
        { id: 'restart', label: '重启', svg: 'restart', danger: true },
        { id: 'quit', label: '退出程序', icon: iconUrl('quit.png'), danger: true }
    );
    return items;
}

function sendTrayMenuData() {
    if (!trayMenuWin || trayMenuWin.isDestroyed() || !trayMenuReady) return;
    trayMenuPendingShow = true;
    pushTrayMenuData();
}

// 仅下发菜单数据（预热刷新），不把窗口标记为“待弹出”
function pushTrayMenuData() {
    if (!trayMenuWin || trayMenuWin.isDestroyed() || !trayMenuReady) return;
    // 每次弹出都先清掉上一次的材质底图，等本次截图到了再淡入，免得复用上一屏的画面
    trayMenuWin.webContents.send('popup-backdrop', null);
    trayMenuWin.webContents.send('tray-menu-data', {
        dark: nativeTheme.shouldUseDarkColors,
        items: buildTrayMenuModel()
    });
}

// 创建并预加载隐藏的菜单窗口；已存在则直接复用
function ensureTrayMenuWindow() {
    if (trayMenuWin && !trayMenuWin.isDestroyed()) return trayMenuWin;
    trayMenuReady = false;
    trayMenuPendingShow = false;
    trayMenuWin = new BrowserWindow({
        width: TRAY_MENU_WINDOW_WIDTH,
        height: 120 + TRAY_MENU_SHADOW_MARGIN * 2,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        // Win11 会给无边框窗口强制加 DWM 圆角，透明窗口四角因此出现方角/黑角残影；
        // 关闭后由页面内 CSS 圆角自绘边角
        roundedCorners: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        show: false,
        hasShadow: false,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true,
            backgroundThrottling: false
        }
    });
    trayMenuWin.loadFile('tray-menu.html');
    guardRepaint(trayMenuWin);
    // 点击菜单外任意区域触发失焦，自动收起
    trayMenuWin.on('blur', () => {
        closeTrayMenu();
    });
    trayMenuWin.on('closed', () => {
        trayMenuWin = undefined;
        trayMenuReady = false;
    });
    return trayMenuWin;
}

function openTrayMenu() {
    if (trayMenuWin && !trayMenuWin.isDestroyed() && trayMenuWin.isVisible()) {
        closeTrayMenu();
        return;
    }
    // 窗口通常在启动时已预热完成，这里只做数据刷新与弹出
    ensureTrayMenuWindow();
    // 材质底图：此刻菜单还没显示，先截图（不会把菜单自己拍进去），
    // 拿到最终位置后再裁切下发，页面收到后淡入模糊底
    const shotDisplay = tray && !tray.isDestroyed()
        ? screen.getDisplayMatching(tray.getBounds())
        : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    trayMenuBackdrop = { display: shotDisplay, source: capturePopupSource(shotDisplay) };
    if (trayMenuReady) {
        sendTrayMenuData();
    }
    // 未就绪时：tray-menu-ready 到达后仅下发数据；预热阶段不应自动弹出，
    // 因此在 ready 处理器中按 pendingShow 决定
    trayMenuPendingShow = true;
}

function closeTrayMenu() {
    if (trayMenuWin && !trayMenuWin.isDestroyed() && trayMenuWin.isVisible()) {
        trayMenuWin.hide();
    }
    // 恢复主窗口置顶状态
    if (win && !win.isDestroyed() && store.get('isWindowAlwaysOnTop', true)) {
        win.setAlwaysOnTop(true, 'floating');
    }
}

// 执行菜单项动作；返回 true 表示菜单保持打开（勾选类）。
// unlocked=true 表示已通过密码验证（内部重入时使用）
function executeTrayAction(id, unlocked = false) {
    // 插件扩展项：plugin:<插件id>:<动作id>
    if (typeof id === 'string' && id.startsWith('plugin:')) {
        return executePluginTrayAction(id);
    }
    // 启用密码保护后，程序控制类开关需要先验证密码（按模块开关逐项判断）。
    // 打开“软件设置 / 课表配置编辑器”由各自的打开函数内部校验，这里跳过，
    // 避免同一个动作连续弹出两次验证窗（第二次窗会被旧窗的关闭事件影响而无法关闭）
    const pageOpenAction = id === 'settings' || id === 'editor';
    if (!unlocked && !pageOpenAction && SECURITY_MODULE_IDS.has(id) && isModuleProtected(id)) {
        withSecurity('执行该操作需要验证密码').then((ok) => { if (ok) executeTrayAction(id, true); });
        return false;
    }
    switch (id) {
        case 'showMain':
            // 恢复 / 聚焦主界面（主窗口被销毁时会重建），不依赖 win 当前是否存在
            showMainWindow();
            return false;
        case 'adjust':
            openTempAdjustWindow();
            return false;
        case 'fusion':
            openCourseFusionWindow();
            return false;
        case 'dismissal':
            openEarlyDismissalWindow();
            return false;
        case 'temp':
            win.webContents.send('setDayOffset');
            return false;
        case 'countdown': {
            const checked = !store.get('isDuringClassCountdown', true);
            store.set('isDuringClassCountdown', checked);
            win.webContents.send('ClassCountdown', checked);
            return true;
        }
        case 'ontop': {
            const checked = !store.get('isWindowAlwaysOnTop', true);
            store.set('isWindowAlwaysOnTop', checked);
            if (checked)
                win.setAlwaysOnTop(true, 'floating');
            else
                win.setAlwaysOnTop(false);
            // 置顶关闭后“窗口存在时隐藏”不再生效（菜单项同时变为不可更改）
            if (checked) startForegroundWatcher();
            else stopForegroundWatcher();
            pushClassHiddenState();
            return true;
        }
        case 'hidden': {
            const checked = !store.get('isDuringClassHidden', false);
            store.set('isDuringClassHidden', checked);
            pushClassHiddenState();
            return true;
        }
        case 'windowHide': {
            // 未开启“窗口置顶”时本项不可更改
            if (!store.get('isWindowAlwaysOnTop', true)) return true;
            const checked = !store.get('isHideWhenWindowExists', false);
            store.set('isHideWhenWindowExists', checked);
            if (checked) startForegroundWatcher();
            else stopForegroundWatcher();
            pushClassHiddenState();
            return true;
        }
        case 'editor':
            openConfigEditorWindow();
            return false;
        case 'settings':
            openSoftwareSettingsWindow();
            return false;
        case 'restart':
            // 立即退出并重新启动本程序（app.exit 不触发 before-quit，需显式停止看门狗）
            stopGuardianWatch();
            stopForegroundWatcher();
            app.relaunch();
            app.exit(0);
            return false;
        case 'quit':
            // 右键菜单退出无需二次确认，直接退出
            app.quit();
            return false;
        default:
            return false;
    }
}

ipcMain.on('tray-menu-ready', () => {
    trayMenuReady = true;
    // 预热启动（无弹出意图）时只下发数据，收到尺寸也不显示窗口
    if (trayMenuPendingShow) sendTrayMenuData();
    else pushTrayMenuData();
})

ipcMain.on('tray-menu-size', (event, size) => {
    if (!trayMenuWin || trayMenuWin.isDestroyed() || !size) return;
    const height = Math.max(1, Math.round(size.height || 120));

    // 勾选刷新导致的重渲染：菜单已可见时只跟随更新高度，不重复弹出
    if (trayMenuWin.isVisible()) {
        const bounds = trayMenuWin.getBounds();
        if (bounds.height !== height) {
            trayMenuWin.setBounds({
                x: bounds.x,
                y: bounds.y + bounds.height - height,
                width: TRAY_MENU_WINDOW_WIDTH,
                height
            });
        }
        return;
    }
    if (!trayMenuPendingShow) return;
    trayMenuPendingShow = false;

    // 弹出锚点：组件角标点击（向下弹）优先；否则用托盘图标（优先向上弹）。
    // 托盘创建失败/已被系统回收时退化为鼠标当前位置，避免对 undefined 调用 getBounds 崩溃
    const anchor = trayMenuAnchor;
    trayMenuAnchor = null;
    let anchorX;
    let anchorTop;
    let anchorBottom;
    if (anchor) {
        anchorX = anchor.x;
        anchorTop = anchor.top;
        anchorBottom = anchor.bottom;
    } else if (tray && !tray.isDestroyed()) {
        const tb = tray.getBounds();
        anchorX = Math.round(tb.x + tb.width / 2);
        anchorTop = tb.y;
        anchorBottom = tb.y + tb.height;
    } else {
        const point = screen.getCursorScreenPoint();
        anchorX = point.x;
        anchorTop = point.y;
        anchorBottom = point.y;
    }
    const display = screen.getDisplayNearestPoint({ x: anchorX, y: anchorTop });
    const wa = display.workArea;
    const m = TRAY_MENU_SHADOW_MARGIN;
    let x = Math.round(anchorX - TRAY_MENU_WINDOW_WIDTH / 2);
    x = Math.max(wa.x + 4 - m, Math.min(x, wa.x + wa.width - TRAY_MENU_WINDOW_WIDTH - 4 + m));
    // 方向选择：足够空间时按偏好方向（角标=向下、托盘图标=向上）；
    // 不足时换向；两侧都不足时选空间更大的一侧，最后统一钳制在工作区内，
    // 避免出现“明明上方有空间却向下弹出”或菜单跑出屏幕的情况。
    // 窗口比菜单大一圈阴影边距 m，定位时减去 m 保证菜单与锚点间的可视间距仍为 gap
    const gap = 8;
    const spaceAbove = anchorTop - (wa.y + 4);
    const spaceBelow = (wa.y + wa.height - 4) - anchorBottom;
    const preferBelow = !!anchor && anchor.preferBelow === true;
    const below = preferBelow
        ? (spaceBelow >= height + gap || spaceBelow >= spaceAbove)
        : !(spaceAbove >= height + gap || spaceAbove >= spaceBelow);
    let y = below ? anchorBottom + gap - m : anchorTop - height - gap + m;
    y = Math.max(wa.y + 4 - m, Math.min(y, wa.y + wa.height - height - 4 + m));
    trayMenuWin.setBounds({ x, y, width: TRAY_MENU_WINDOW_WIDTH, height });
    trayMenuShownAt = Date.now();
    trayMenuWin.show();
    trayMenuWin.focus();
    // 按最终位置裁切材质底图并下发（截图早在 openTrayMenu 就开始了，不阻塞弹出）
    if (trayMenuBackdrop) {
        sendPopupBackdrop(trayMenuWin, trayMenuBackdrop, { x, y, width: TRAY_MENU_WINDOW_WIDTH, height });
        trayMenuBackdrop = null;
    }
    // 临时取消主窗口置顶，让菜单窗口能正常获取焦点
    if (win && !win.isDestroyed()) {
        win.setAlwaysOnTop(false);
    }
})

ipcMain.on('tray-menu-action', (event, id) => {
    const keepOpen = executeTrayAction(id);
    if (keepOpen) {
        // 勾选类：保持菜单打开并刷新勾选状态
        sendTrayMenuData();
    } else {
        closeTrayMenu();
    }
})

ipcMain.on('tray-menu-close', () => {
    closeTrayMenu();
})

// ===== 天气组件：主进程代理网络请求（绕开 CORS），结果缓存 10 分钟 =====
const weatherCache = new Map(); // cityKey -> { at, data }
const WEATHER_TTL = 10 * 60 * 1000;

// WMO 天气代码 -> [中文描述, emoji]
const WEATHER_CODE_MAP = {
    0: ['晴', '☀️'],
    1: ['大致晴朗', '🌤️'], 2: ['局部多云', '⛅'], 3: ['阴', '☁️'],
    45: ['雾', '🌫️'], 48: ['雾凇', '🌫️'],
    51: ['小毛毛雨', '🌦️'], 53: ['毛毛雨', '🌦️'], 55: ['大毛毛雨', '🌧️'],
    56: ['冻毛毛雨', '🌧️'], 57: ['冻毛毛雨', '🌧️'],
    61: ['小雨', '🌦️'], 63: ['中雨', '🌧️'], 65: ['大雨', '🌧️'],
    66: ['冻雨', '🌧️'], 67: ['冻雨', '🌧️'],
    71: ['小雪', '🌨️'], 73: ['中雪', '🌨️'], 75: ['大雪', '❄️'], 77: ['雪粒', '🌨️'],
    80: ['小阵雨', '🌦️'], 81: ['阵雨', '🌧️'], 82: ['强阵雨', '⛈️'],
    85: ['阵雪', '🌨️'], 86: ['强阵雪', '❄️'],
    95: ['雷阵雨', '⛈️'], 96: ['雷阵雨伴冰雹', '⛈️'], 99: ['强雷阵雨伴冰雹', '⛈️'],
};

async function fetchWeatherJson(url, timeoutMs = 8000) {
    // 显式超时：net.fetch 默认可能长时间挂起，导致组件一直停留在占位状态
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await net.fetch(url, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
    } finally {
        clearTimeout(timer);
    }
}

// 上次成功结果落盘，网络全失败时兜底，避免直接显示“天气不可用”
function getWeatherDiskCachePath() {
    return path.join(app.getPath('userData'), 'weather-cache.json');
}
function readWeatherDiskCache() {
    try { return JSON.parse(fs.readFileSync(getWeatherDiskCachePath(), 'utf8')) || {}; }
    catch { return {}; }
}
function writeWeatherDiskCache(cache) {
    try { fs.writeFileSync(getWeatherDiskCachePath(), JSON.stringify(cache), 'utf8'); }
    catch { /* 磁盘不可写时忽略 */ }
}

// 兜底供应商返回的城市名多为英文，用 open-meteo geocoding 反查中文名；
// 失败或本就是中文则原样返回
async function localizeCityName(cityName) {
    if (!cityName || /[\u4e00-\u9fa5]/.test(cityName)) return cityName;
    try {
        const found = await fetchWeatherJson(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=1&language=zh&format=json`
        );
        const place = found?.results?.[0];
        if (place && place.name) return place.name;
    } catch { /* 保留原名 */ }
    return cityName;
}

// 自动定位：多供应商兜底，默认全部使用 HTTPS（TLS）。
// 天气设置页提供“不使用 TLS 协议获取天气”开关（默认关）：开启后才追加明文 HTTP 的
// ip-api 作为最后兜底，兼容无法访问 HTTPS 定位接口的网络环境。
async function resolveGeoByIp(allowInsecure = false) {
    try {
        const geo = await fetchWeatherJson('https://ipinfo.io/json');
        if (typeof geo.loc === 'string') {
            const pair = geo.loc.split(',').map(Number);
            if (pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])) {
                return { latitude: pair[0], longitude: pair[1], cityName: await localizeCityName(geo.city || '') };
            }
        }
    } catch (error) {
        console.log('[weather] ipinfo.io 定位失败:', error && error.message ? error.message : error);
    }
    try {
        const geo = await fetchWeatherJson('https://ipwho.is/');
        const lat = Number(geo.latitude);
        const lon = Number(geo.longitude);
        if (geo.success !== false && Number.isFinite(lat) && Number.isFinite(lon)) {
            return { latitude: lat, longitude: lon, cityName: await localizeCityName(geo.city || '') };
        }
    } catch (error) {
        console.log('[weather] ipwho.is 定位失败:', error && error.message ? error.message : error);
    }
    try {
        const geo = await fetchWeatherJson('https://get.geojs.io/v1/ip/geo.json');
        const lat = Number(geo.latitude);
        const lon = Number(geo.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
            return { latitude: lat, longitude: lon, cityName: await localizeCityName(geo.city || '') };
        }
    } catch (error) {
        console.log('[weather] geojs.io 定位失败:', error && error.message ? error.message : error);
    }
    // 仅在用户明确允许时使用明文 HTTP 供应商
    if (allowInsecure) {
        try {
            const geo = await fetchWeatherJson('http://ip-api.com/json/?lang=zh-CN');
            if (geo.status === 'success' && typeof geo.lat === 'number') {
                return { latitude: geo.lat, longitude: geo.lon, cityName: geo.city || geo.regionName || '' };
            }
        } catch (error) {
            console.log('[weather] ip-api（明文 HTTP）定位失败:', error && error.message ? error.message : error);
        }
    }
    throw new Error('all geo providers failed');
}

// ===== 天气设置（settings.weather）=====
// 城市、坐标、自动定位、图标包、排除的气象预警、是否允许明文 HTTP。
// 组件与提醒的天气都使用这里的城市：优先组件自身的城市设置，其次全局城市，最后自动定位。
function readWeatherSettings() {
    const settings = readSettingsObject();
    const value = settings && settings.weather && typeof settings.weather === 'object' ? settings.weather : {};
    const latitude = Number(value.latitude);
    const longitude = Number(value.longitude);
    return {
        city: typeof value.city === 'string' ? value.city : '',
        cityName: typeof value.city_name === 'string' ? value.city_name : '',
        latitude: Number.isFinite(latitude) ? latitude : null,
        longitude: Number.isFinite(longitude) ? longitude : null,
        autoLocate: value.auto_locate !== false,
        iconPack: value.icon_pack === 'text' ? 'text' : 'emoji',
        excludedAlerts: Array.isArray(value.excluded_alerts)
            ? value.excluded_alerts.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
            : [],
        allowInsecureHttp: value.allow_insecure_http === true,
    };
}

function writeWeatherSettings(patch) {
    const settingsPath = path.join(__dirname, 'js', 'settings.js');
    const settings = readSettingsObject();
    const current = settings && settings.weather && typeof settings.weather === 'object' ? settings.weather : {};
    settings.weather = { ...current, ...(patch || {}) };
    const formatted = `const _settings = ${JSON.stringify(settings, null, 4)}\n\nvar settings = JSON.parse(JSON.stringify(_settings))\n`;
    fs.writeFileSync(settingsPath, formatted, 'utf8');
    return readWeatherSettings();
}

ipcMain.handle('get-weather', async (event, cityInput) => {
    const weatherSettings = readWeatherSettings();
    const key = String(cityInput || '').trim() || String(weatherSettings.city || '').trim() || 'auto';
    const cached = weatherCache.get(key);
    if (cached && Date.now() - cached.at < WEATHER_TTL) return cached.data;
    try {
        let latitude;
        let longitude;
        let cityName;
        if (key === 'auto') {
            // 已保存过坐标时直接复用（避免每次刷新都请求定位接口）
            if (weatherSettings.latitude !== null && weatherSettings.longitude !== null) {
                latitude = weatherSettings.latitude;
                longitude = weatherSettings.longitude;
                cityName = weatherSettings.cityName;
            } else {
                ({ latitude, longitude, cityName } = await resolveGeoByIp(weatherSettings.allowInsecureHttp));
                writeWeatherSettings({ latitude, longitude, city_name: cityName || '' });
            }
        } else {
            const found = await fetchWeatherJson(
                `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(key)}&count=1&language=zh&format=json`
            );
            const place = found?.results?.[0];
            if (!place) throw new Error('city not found');
            latitude = place.latitude;
            longitude = place.longitude;
            cityName = place.name || key;
        }
        // 预报接口偶发抖动，失败重试一次
        let weather;
        for (let attempt = 0; ; attempt++) {
            try {
                weather = await fetchWeatherJson(
                    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}`
                    + '&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&timezone=auto'
                );
                break;
            } catch (error) {
                if (attempt >= 1) throw error;
            }
        }
        // 空气质量单独接口，失败不影响天气主体
        let aqi = null;
        try {
            const air = await fetchWeatherJson(
                `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=us_aqi`
            );
            const value = Number(air?.current?.us_aqi);
            if (Number.isFinite(value)) aqi = Math.round(value);
        } catch (error) { /* 忽略空气质量失败 */ }
        const code = weather?.current?.weather_code;
        const temp = Number(weather?.current?.temperature_2m);
        const humidity = Number(weather?.current?.relative_humidity_2m);
        const wind = Number(weather?.current?.wind_speed_10m);
        const [text, emoji] = WEATHER_CODE_MAP[code] || ['未知', '🌡️'];
        const data = {
            city: cityName,
            temp: Number.isFinite(temp) ? Math.round(temp) : null,
            text,
            emoji,
            code: Number.isFinite(Number(code)) ? Number(code) : null,
            humidity: Number.isFinite(humidity) ? Math.round(humidity) : null,
            wind: Number.isFinite(wind) ? Math.round(wind * 10) / 10 : null,
            aqi,
            updatedAt: Date.now(),
        };
        weatherCache.set(key, { at: Date.now(), data });
        const diskCache = readWeatherDiskCache();
        diskCache[key] = { at: Date.now(), data };
        writeWeatherDiskCache(diskCache);
        return data;
    } catch (error) {
        console.log('[weather] 获取天气失败:', error && error.message ? error.message : error);
        // 优先回落到上次成功数据；只有从未成功过才显示不可用
        const stale = readWeatherDiskCache()[key];
        if (stale && stale.data) return Object.assign({ stale: true }, stale.data);
        return { error: true };
    }
})

// 立即重新定位（天气设置页的“坐标定位”），并把坐标写回 settings.weather
ipcMain.handle('weather-locate', async () => {
    const weatherSettings = readWeatherSettings();
    try {
        const geo = await resolveGeoByIp(weatherSettings.allowInsecureHttp);
        writeWeatherSettings({
            latitude: geo.latitude,
            longitude: geo.longitude,
            city_name: geo.cityName || '',
        });
        weatherCache.clear();
        return { ok: true, latitude: geo.latitude, longitude: geo.longitude, cityName: geo.cityName || '' };
    } catch (error) {
        return { ok: false, error: (error && error.message) || '定位失败' };
    }
})

// 城市搜索（天气设置页的“选择城市”）
ipcMain.handle('weather-search-city', async (event, keyword) => {
    const query = String(keyword || '').trim();
    if (!query) return { results: [] };
    try {
        const found = await fetchWeatherJson(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=6&language=zh&format=json`
        );
        return {
            results: (found?.results || []).map((place) => ({
                name: place.name,
                admin1: place.admin1 || '',
                country: place.country || '',
                latitude: place.latitude,
                longitude: place.longitude,
            })),
        };
    } catch (error) {
        return { error: (error && error.message) || '搜索失败' };
    }
})

ipcMain.handle('weather-settings-get', async () => readWeatherSettings())

ipcMain.handle('weather-settings-save', async (event, patch) => {
    const next = writeWeatherSettings(patch || {});
    weatherCache.clear();
    // 只让主界面重新拉一次天气，不需要整页 reload
    if (win && !win.isDestroyed()) win.webContents.send('weather-settings-updated');
    return { ok: true, settings: next };
})

// ===== 地震速报：聚合中国地震台网正式测定（wolfx 镜像），渲染进程每分钟轮询，
//       由渲染层按震级/时间/已通知 ID 自行过滤去重 =====
let quakeCache = null; // { at, list }
const QUAKE_TTL = 60 * 1000;

function parseBeijingEpoch(text) {
    const m = String(text || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
    if (!m) return null;
    // 源数据为北京时间（UTC+8），减 8 小时得到 UTC，Date.UTC 自动处理跨日
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5], +m[6]);
}

ipcMain.handle('get-earthquakes', async () => {
    if (quakeCache && Date.now() - quakeCache.at < QUAKE_TTL) return quakeCache.list;
    try {
        const json = await fetchWeatherJson('https://api.wolfx.jp/cenc_eqlist.json');
        const list = Object.keys(json)
            .filter((k) => /^No\d+$/.test(k))
            .map((k) => {
                const ev = json[k] || {};
                const magnitude = parseFloat(ev.magnitude);
                const depth = parseFloat(ev.depth);
                return {
                    id: String(ev.EventID || ''),
                    type: String(ev.type || ''),           // reviewed=正式测定 automatic=自动测定
                    location: String(ev.location || ''),
                    magnitude: Number.isFinite(magnitude) ? magnitude : null,
                    depth: Number.isFinite(depth) ? depth : null,
                    time: String(ev.time || ''),
                    epochMs: parseBeijingEpoch(ev.time),
                };
            })
            .filter((ev) => ev.id && ev.epochMs !== null && ev.magnitude !== null);
        quakeCache = { at: Date.now(), list };
        return list;
    } catch (error) {
        console.log('[quake] 获取地震速报失败:', error && error.message ? error.message : error);
        // 失败时允许渲染层继续使用不超过 5 分钟的陈旧缓存，再旧则报错
        if (quakeCache && Date.now() - quakeCache.at < 5 * 60 * 1000) return quakeCache.list;
        return { error: true };
    }
})

ipcMain.on('log', (e, arg) => {
    console.log(arg);
})

// 仅在实际变化时才调用原生 API：滑动过程中渲染进程会按悬停元素频繁
// 发送 setIgnore，重复设置会触发 Windows 重新 hit-test、打断转发事件流
// 并产生合成 mouseleave，是低速滑动闪烁/高速滑动不淡化的根源之一。
let lastIgnoreState = null
ipcMain.on('setIgnore', (e, arg) => {
    const next = !!arg
    if (next === lastIgnoreState) return
    lastIgnoreState = next
    if (next)
        win.setIgnoreMouseEvents(true, { forward: true });
    else
        win.setIgnoreMouseEvents(false);
})

// 主界面尺寸自适应：渲染进程测量内容（组件行 + 课程下方倒计时框等）后上报。
// top / top-right 只用高度（窗口全宽置顶）；right 同时使用宽度（贴右垂直居中）。
ipcMain.on('main-window-height', (e, arg) => {
    if (!win || win.isDestroyed()) return;
    const mode = win.__positionMode || 'top';
    // 兼容旧调用（纯数字高度）与新调用（{width, height}）
    const size = (arg && typeof arg === 'object')
        ? { width: Number(arg.width) || 0, height: Number(arg.height) || 0 }
        : { width: 0, height: Number(arg) || 0 };
    const current = win.getBounds();
    const next = getMainWindowBounds(mode, {
        width: size.width || current.width,
        height: size.height || current.height
    });
    if (current.x !== next.x || current.y !== next.y
        || current.width !== next.width || current.height !== next.height) {
        animateMainWindowBounds(next);
    }
})

// 增减组件导致的行数变化会让窗口高度突变，整条课表像被“拽”了一下；
// 这里把高度/宽度/位置变化插值成一段缓入缓出的动画，窗口与内容一起长出来。
// 缓入缓出（而不是原来的 ease-out）：ease-out 起步速度最快，一帧就吃掉大半变化，
// 观感是“先暴冲一下再停下”，和 FLIP 动画的旧曲线是同一个毛病。
let mainBoundsAnimTimer = null;
let mainBoundsPending = null;
let mainBoundsResolvers = [];
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function flushMainBoundsResolvers() {
    const resolvers = mainBoundsResolvers;
    mainBoundsResolvers = [];
    resolvers.forEach((resolve) => resolve(true));
}
// options.duration：动画时长；options.allowLarge：允许大幅位移/缩放（位置模式切换用）；
// 返回 Promise：本次动画（以及期间攒下的 pending 段）结束时 resolve
function animateMainWindowBounds(next, options = {}) {
    const duration = Math.max(80, Number(options.duration) || 200);
    const allowLarge = options.allowLarge === true;
    return new Promise((resolve) => {
        if (!win || win.isDestroyed()) { resolve(false); return; }
        // 动画进行中收到的上报先挂着：窗口变高变矮本身会触发渲染层 ResizeObserver
        // 回传尺寸，若逐次重启缓动，高度会一帧一帧“爬”到目标，看起来又慢又顿
        if (mainBoundsAnimTimer) {
            mainBoundsPending = { ...next };
            mainBoundsResolvers.push(resolve);
            return;
        }
        const from = win.getBounds();
        const dx = next.x - from.x;
        const dy = next.y - from.y;
        const dw = next.width - from.width;
        const dh = next.height - from.height;
        // 位移与尺寸都没实质变化时不做动画，避免无意义的定时器
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(dw) < 2 && Math.abs(dh) < 2) {
            win.setBounds(next);
            resolve(true);
            flushMainBoundsResolvers();
            return;
        }
        // 变化过大（如分辨率变化）时直接落位，避免窗口“飞”过去；
        // 位置模式切换的跨度本来就大，由调用方用 allowLarge 放行
        if (!allowLarge && (Math.abs(dh) > 400 || Math.abs(dw) > 400)) {
            win.setBounds(next);
            resolve(true);
            flushMainBoundsResolvers();
            return;
        }
        const startAt = Date.now();
        mainBoundsAnimTimer = setInterval(() => {
            if (!win || win.isDestroyed()) {
                clearInterval(mainBoundsAnimTimer);
                mainBoundsAnimTimer = null;
                mainBoundsPending = null;
                resolve(false);
                flushMainBoundsResolvers();
                return;
            }
            const t = Math.min(1, (Date.now() - startAt) / duration);
            const ease = easeInOutCubic(t);
            win.setBounds({
                x: Math.round(from.x + dx * ease),
                y: Math.round(from.y + dy * ease),
                width: Math.round(from.width + dw * ease),
                height: Math.round(from.height + dh * ease),
            });
            if (t >= 1) {
                clearInterval(mainBoundsAnimTimer);
                mainBoundsAnimTimer = null;
                if (win && !win.isDestroyed()) win.setBounds(next);
                resolve(true);
                // 动画期间攒下的最新目标，落地后再补一段，保证最终尺寸准确
                if (mainBoundsPending) {
                    const pending = mainBoundsPending;
                    mainBoundsPending = null;
                    animateMainWindowBounds(pending);
                } else {
                    flushMainBoundsResolvers();
                }
            }
        }, 16);
    });
}

ipcMain.on('reminder-trigger', (e, payload) => {
    if (win && !win.isDestroyed()) {
        win.webContents.send('reminder-trigger', payload || {});
    }
})

// ===== 全屏提醒：独立的透明无边框置顶窗口（主窗口在 top 模式下只有顶部一条，
//       无法承载全屏遮罩） =====
let reminderWin = undefined;
let reminderWinReady = false;
let reminderCloseTimer = null;

function ensureReminderWindow() {
    if (reminderWin && !reminderWin.isDestroyed()) return reminderWin;
    reminderWinReady = false;
    const display = screen.getPrimaryDisplay();
    const bounds = display.bounds;
    reminderWin = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        skipTaskbar: true,
        show: false,
        hasShadow: false,
        alwaysOnTop: true,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            backgroundThrottling: false
        }
    });
    reminderWin.setAlwaysOnTop(true, 'screen-saver', 9999999999999);
    guardRepaint(reminderWin);
    reminderWin.loadFile('reminder.html');
    reminderWin.once('ready-to-show', () => reminderWinReady = true);
    reminderWin.webContents.on('did-finish-load', () => {
        reminderWinReady = true;
        // 光效层只看不可点：整窗鼠标穿透，不阻挡用户正常操作
        if (reminderWin && !reminderWin.isDestroyed()) reminderWin.setIgnoreMouseEvents(true);
    });
    reminderWin.on('closed', () => {
        reminderWin = undefined;
        reminderWinReady = false;
    });
    return reminderWin;
}

// 遮罩被提前关闭时：通知光效从当前状态快速淡出，随后隐藏窗口
function hideFullscreenReminder() {
    clearTimeout(reminderCloseTimer);
    if (!reminderWin || reminderWin.isDestroyed()) return;
    try { reminderWin.webContents.send('reminder-glow-hide'); } catch { /* 窗口尚未加载完成 */ }
    reminderCloseTimer = setTimeout(() => {
        if (reminderWin && !reminderWin.isDestroyed()) reminderWin.hide();
    }, 300);
}

// 光效固定播放时长：1 秒扩散+渐隐动画，与提醒时长无关
const REMINDER_GLOW_MS = 1000;

function showFullscreenReminder(payload) {
    const data = payload || {};
    const rw = ensureReminderWindow();
    clearTimeout(reminderCloseTimer);
    // 扩散原点：渲染层给出的课表条中心（主窗口客户区 DIP）换算成光效窗坐标
    const dispBounds = screen.getPrimaryDisplay().bounds;
    const winBounds = (win && !win.isDestroyed()) ? win.getBounds() : { x: dispBounds.x, y: dispBounds.y };
    const originX = Number(data.originX);
    const originY = Number(data.originY);
    const glowData = Object.assign({}, data);
    if (Number.isFinite(originX) && Number.isFinite(originY)) {
        glowData.originX = winBounds.x - dispBounds.x + originX;
        glowData.originY = winBounds.y - dispBounds.y + originY;
    }
    const push = () => rw.webContents.send('reminder-data', glowData);
    if (reminderWinReady) push();
    else rw.webContents.once('did-finish-load', push);
    if (!rw.isVisible()) rw.showInactive();
    rw.setAlwaysOnTop(true, 'screen-saver', 9999999999999);
    // show 后部分系统会重置穿透状态，重新断言一次
    rw.setIgnoreMouseEvents(true);
    // 1 秒动画播完（终点即全透明）后直接隐藏，不再绑定提醒时长
    reminderCloseTimer = setTimeout(() => {
        if (reminderWin && !reminderWin.isDestroyed()) reminderWin.hide();
    }, REMINDER_GLOW_MS + 60);
}

ipcMain.on('reminder-fullscreen', (e, payload) => showFullscreenReminder(payload));
ipcMain.on('reminder-fullscreen-close', hideFullscreenReminder);

// ===== 提醒期间临时置顶主窗口，结束后按原设置恢复 =====
let reminderPinTimer = null;
ipcMain.on('reminder-pin', (e, arg) => {
    if (!win || win.isDestroyed()) return;
    win.setAlwaysOnTop(true, 'floating');
    clearTimeout(reminderPinTimer);
    const duration = Number(arg && arg.duration);
    const ms = Number.isFinite(duration) && duration > 0 ? duration : 5000;
    reminderPinTimer = setTimeout(() => {
        if (win && !win.isDestroyed() && store.get('isWindowAlwaysOnTop', true)) {
            win.setAlwaysOnTop(true, 'floating');
        } else if (win && !win.isDestroyed()) {
            win.setAlwaysOnTop(false);
        }
    }, ms + 1200);
});

// 自定义提醒音效文件选择
ipcMain.handle('select-reminder-sound', async () => {
    const result = await dialog.showOpenDialog({
        title: '选择提醒音效',
        properties: ['openFile'],
        filters: [{ name: '音频文件', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'] }]
    });
    if (result.canceled || !result.filePaths || !result.filePaths.length) return '';
    return result.filePaths[0];
});

// ===== 系统强调色：提醒"默认颜色"跟随 Windows 设置 → 个性化 → 颜色 =====
ipcMain.handle('get-system-accent', () => {
    try {
        // 实测 Windows 下返回 8 位 ARGB 十六进制（如 '006fc4e3'，可能带 # 前缀），取低 24 位 RGB
        const hex = String(systemPreferences.getAccentColor() || '').replace(/^#/, '');
        if (/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(hex)) return '#' + hex.slice(-6).toUpperCase();
    } catch (error) { /* 平台不支持时返回空，渲染进程走兜底色 */ }
    return '';
});

// ===== 自动化动作：打开应用 / 执行命令 / 自动关机 =====
ipcMain.handle('automation-open-app', async (event, target) => {
    const p = String(target || '').trim();
    if (!p) return { ok: false, error: '路径为空' };
    try {
        const err = await shell.openPath(p);
        return { ok: !err, error: err || '' };
    } catch (error) {
        return { ok: false, error: String(error) };
    }
});

ipcMain.handle('automation-exec', async (event, command) => {
    const cmd = String(command || '').trim();
    if (!cmd) return { ok: false, error: '命令为空' };
    return new Promise((resolve) => {
        exec(cmd, { windowsHide: true, timeout: 30000 }, (error) => {
            resolve({ ok: !error, error: error ? String(error.message || error) : '' });
        });
    });
});

ipcMain.handle('automation-shutdown', async (event, seconds) => {
    const delay = Math.max(0, Math.min(86400, Math.round(Number(seconds) || 60)));
    return new Promise((resolve) => {
        exec(`shutdown /s /t ${delay}`, { windowsHide: true }, (error) => {
            resolve({ ok: !error, error: error ? String(error.message || error) : '' });
        });
    });
});

// ===== 自动化触发：监视指定外部程序启动（渲染进程下发监视名单，出现沿触发） =====
let watchedProcesses = [];
let watchTimer = null;
const lastWatchState = new Map(); // 小写进程名 -> 上一轮是否在运行
function pollWatchedProcesses() {
    if (!watchedProcesses.length) return;
    // 一次性枚举全部进程（CSV 首列形如 "qq.exe"），避免逐个进程名各起一个子进程
    execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
        if (error || !stdout) return;
        const lower = String(stdout).toLowerCase();
        watchedProcesses.forEach((name) => {
            const key = name.toLowerCase().replace(/"/g, '');
            if (!key) return;
            const running = lower.includes(`"${key}"`);
            const prev = lastWatchState.get(key) || false;
            if (running && !prev && win && !win.isDestroyed()) {
                win.webContents.send('automation-app-launch', { name: key, at: Date.now() });
            }
            lastWatchState.set(key, running);
        });
    });
}
ipcMain.on('automation-watch-processes', (event, names) => {
    watchedProcesses = Array.isArray(names) ? names.map((n) => String(n).trim()).filter(Boolean) : [];
    lastWatchState.clear();
    if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
    if (watchedProcesses.length) {
        pollWatchedProcesses();
        watchTimer = setInterval(pollWatchedProcesses, 3000);
    }
});

ipcMain.on('window-control', (event, action) => {
    const targetWindow = BrowserWindow.fromWebContents(event.sender);
    if (!targetWindow || targetWindow.isDestroyed()) return;

    if (action === 'close') {
        targetWindow.close();
    } else if (action === 'minimize') {
        targetWindow.minimize();
    } else if (action === 'toggle-maximize' && targetWindow.isMaximizable()) {
        if (targetWindow.isMaximized()) targetWindow.unmaximize();
        else targetWindow.maximize();
    }
})

// 渲染进程挂载时查询当前窗口是否启用了亚克力材质，据此切换半透明 CSS
ipcMain.handle('window-acrylic-state', (event) => {
    const targetWindow = BrowserWindow.fromWebContents(event.sender);
    return {
        enabled: !!(targetWindow && targetWindow.__acrylic),
        mode: readThemeMode()
    };
})

// 渲染进程切换主题模式（自动/深色/浅色）时，同步所有亚克力窗口的 DWM 材质深浅色；
// 返回解析后的具体深浅色（dark/light），渲染层用它决定 Fluent 主题与 data-theme。
ipcMain.handle('acrylic-theme-changed', (event, mode) => {
    const normalized = mode === 'dark' || mode === 'light' ? mode : 'auto';
    acrylicWindows.forEach((winObj) => applyAcrylicTheme(winObj, normalized));
    return resolveConcreteTheme(normalized);
})

// 基础设置中选择深/浅色后立即预览（尚未保存到文件）：主界面与所有窗口即刻切换
ipcMain.on('theme-mode-preview', (event, mode) => {
    broadcastThemeMode(mode);
});

// 基础设置中选择窗口位置后立即预览（尚未保存到文件）：主窗口即刻重排
ipcMain.on('window-position-preview', (event, mode) => {
    const normalized = normalizePositionMode(mode);
    if (!win || win.isDestroyed()) return;
    win.__positionMode = normalized;
    // 渲染端完成新模式布局后经 apply-position-bounds 把窗口矩形插值到终态
    win.webContents.send('position-mode-changed', normalized);
})

// 外观页滑动条拖动期间实时预览（尚未保存到文件）：主窗口热应用 CSS 变量，不 reload
ipcMain.on('css-style-preview', (event, cssStyle) => {
    if (!win || win.isDestroyed() || !cssStyle || typeof cssStyle !== 'object') return;
    win.webContents.send('css-style-preview', cssStyle);
})

// 位置切换：渲染端完成新模式布局后调用，主窗口把矩形逐帧插值到终态。
// 每一帧的尺寸变化都会让内容连续重排，动画就是窗口本身的移动与变形，
// 避免“一次性 setBounds + 渲染层 FLIP”造成的揭幕跳变。
ipcMain.handle('apply-position-bounds', async (event, contentSize) => {
    if (!win || win.isDestroyed()) return false;
    const mode = win.__positionMode || 'top';
    const target = getMainWindowBounds(mode, contentSize);
    const current = win.getBounds();
    // top 系列在旧（窄）窗口里量到的高度会偏大，这一步只移动/改宽，
    // 高度等新宽度下布局稳定后由渲染端常规上报补齐；right 的内容宽度
    // 由列宽决定、与窗口宽度无关，高度可以一次到位
    const animateHeight = !contentSize || contentSize.animateHeight !== false;
    const next = animateHeight ? target : { ...target, height: current.height };
    // 位置模式切换的跨度大、且每次 setBounds 都要系统重排窗口，
    // 用长一点的时长，丢帧时单帧的位移也更小，观感更顺
    await animateMainWindowBounds(next, { duration: 460, allowLarge: true });
    return target;
})

let scheduleDialog = null;

ipcMain.on('dialog', (e, arg) => {
    if (scheduleDialog && !scheduleDialog.isDestroyed()) {
        scheduleDialog.focus();
        return;
    }

    const safePayload = {
        title: arg?.options?.title || '配置课表',
        message: arg?.options?.message || '请选择操作',
        buttons: Array.isArray(arg?.options?.buttons) ? arg.options.buttons : [],
        defaultIndex: Number.isInteger(arg?.options?.defaultId) ? arg.options.defaultId : 0,
    };

    const dialogWindow = createSettingsWindow(applyWindowSizeMemory('scheduleDialog', {
        width: 560,
        height: 460,
        center: true,
        frame: false,
        resizable: true,
        minimizable: true,
        maximizable: true,
        show: false,
        title: safePayload.title,
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            enableRemoteModule: true
        }
    }));

    scheduleDialog = dialogWindow;
    saveWindowSizeOnClose('scheduleDialog', dialogWindow);

    dialogWindow.loadFile(path.join(__dirname, 'dist', 'schedule-dialog.html'), {
        query: {
            data: encodeURIComponent(JSON.stringify(safePayload))
        }
    });

    dialogWindow.once('ready-to-show', () => {
        dialogWindow.show();
    });

    const resultHandler = (event, index) => {
        if (event.sender !== dialogWindow.webContents) return;
        ipcMain.removeListener('schedule-dialog-result', resultHandler);
        const result = index === null || index === undefined ? -1 : Number(index);
        // 立即释放单例：渲染进程收到回复后可能立刻请求下一个对话框（如临时调课的第二步），
        // 此时旧窗口尚未触发 closed，若不置空会导致第二个对话框无法创建。
        scheduleDialog = null;
        e.reply(arg.reply, { 'arg': arg, 'index': result });
    };
    ipcMain.on('schedule-dialog-result', resultHandler);

    dialogWindow.on('closed', () => {
        ipcMain.removeListener('schedule-dialog-result', resultHandler);
        if (scheduleDialog === dialogWindow) {
            scheduleDialog = null;
        }
    });

})

// ===== 课表配置文件夹 =====
// 课表配置统一放在 js/scheduleConfig/ 下，可放多个 .js 课表文件；
// 当前生效的文件名记录在 electron-store（activeScheduleConfigFile），
// 由课表配置编辑器切换与重命名。
const SCHEDULE_CONFIG_DIR = path.join(__dirname, 'js', 'scheduleConfig');
const DEFAULT_SCHEDULE_CONFIG_FILE = 'scheduleConfig.js';

function ensureScheduleConfigDir() {
    if (!fs.existsSync(SCHEDULE_CONFIG_DIR)) fs.mkdirSync(SCHEDULE_CONFIG_DIR, { recursive: true });
}

// 目录内的课表文件列表（仅 .js，按名称排序）
function listScheduleConfigFiles() {
    ensureScheduleConfigDir();
    return fs.readdirSync(SCHEDULE_CONFIG_DIR)
        .filter((name) => /\.js$/i.test(name))
        .filter((name) => {
            try { return fs.statSync(path.join(SCHEDULE_CONFIG_DIR, name)).isFile(); }
            catch (error) { return false; }
        })
        .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
}

// 当前生效的课表文件：指针失效（文件被手动删除/改名）时回退到默认文件名或目录中第一个
function getActiveScheduleConfigFile() {
    const files = listScheduleConfigFiles();
    const saved = String(store.get('activeScheduleConfigFile', '') || '');
    if (saved && files.includes(saved)) return saved;
    const fallback = files.includes(DEFAULT_SCHEDULE_CONFIG_FILE)
        ? DEFAULT_SCHEDULE_CONFIG_FILE
        : (files[0] || DEFAULT_SCHEDULE_CONFIG_FILE);
    if (saved !== fallback) store.set('activeScheduleConfigFile', fallback);
    return fallback;
}

function scheduleConfigFilePath(file) {
    return path.join(SCHEDULE_CONFIG_DIR, file || getActiveScheduleConfigFile());
}

// 读取并解析课表 js 文件；去除 BOM：个别编辑器保存的配置文件带 BOM 时，new Function 会直接抛语法错误
function readScheduleConfigObject(file) {
    const code = fs.readFileSync(scheduleConfigFilePath(file), 'utf8').replace(/^\uFEFF/, '');
    const reader = new Function(`${code}; return { _scheduleConfig, scheduleConfig };`);
    const result = reader();
    return result && result._scheduleConfig ? result._scheduleConfig : result && result.scheduleConfig ? result.scheduleConfig : {};
}

ipcMain.handle('read-config-file', async () => readScheduleConfigObject())

// 课表文件列表 + 当前生效文件（配置编辑器顶部选择器使用）
ipcMain.handle('list-schedule-config-files', async () => ({
    active: getActiveScheduleConfigFile(),
    files: listScheduleConfigFiles(),
}))

// 切换当前生效的课表文件：先校验文件可解析，落盘指针后重载主窗口
ipcMain.handle('set-active-schedule-config-file', async (event, file) => {
    const name = String(file || '');
    if (!listScheduleConfigFiles().includes(name)) throw new Error('课表文件不存在');
    let config = null;
    try {
        config = readScheduleConfigObject(name);
    } catch (error) {
        throw new Error(`该课表文件无法解析：${error.message || '语法错误'}`);
    }
    if (!config || !Array.isArray(config.daily_class)) {
        throw new Error('该课表文件无法解析：缺少 daily_class');
    }
    store.set('activeScheduleConfigFile', name);
    reloadMainWindow();
    return name;
})

// 重命名课表文件（自动补 .js；重命名的是当前生效文件时同步更新指针并重载主窗口）
ipcMain.handle('rename-schedule-config-file', async (event, from, to) => {
    const source = String(from || '');
    const files = listScheduleConfigFiles();
    if (!files.includes(source)) throw new Error('课表文件不存在');
    // 扩展名固定由程序补全：忽略传入的 .js，避免出现 xxx.js.js
    let next = String(to || '').trim().replace(/\.js$/i, '').trim();
    if (!next) throw new Error('文件名不能为空');
    next += '.js';
    if (/[\\/:*?"<>|]/.test(next)) throw new Error('文件名不能包含 \\ / : * ? " < > |');
    if (next === source) return next;
    if (files.includes(next)) throw new Error('同名课表文件已存在');
    const wasActive = getActiveScheduleConfigFile() === source;
    try {
        fs.renameSync(scheduleConfigFilePath(source), scheduleConfigFilePath(next));
    } catch (error) {
        // 开启文件保护后安装目录带 Deny DELETE ACE，改名会被系统拦截
        if (error.code === 'EPERM' || error.code === 'EACCES') {
            throw new Error('重命名被文件保护拦截，请先在“软件设置 → 安全”中关闭文件保护');
        }
        throw error;
    }
    if (wasActive) {
        store.set('activeScheduleConfigFile', next);
        reloadMainWindow();
    }
    return next;
})

// 新建课表文件：把给定配置写成 js/scheduleConfig/ 下的独立文件并设为当前课表，
// 原课表文件保持不变。默认（导入“作为新课表”）文件名冲突时自动追加 (1)(2)…；
// options.exact 为 true 时（配置编辑器顶部的“新建”）使用用户输入的名字，重名直接报错。
ipcMain.handle('create-schedule-config-file', async (event, config, baseName, options) => {
    if (!config || typeof config !== 'object' || !Array.isArray(config.daily_class)) {
        throw new Error('导入结果缺少有效的课表数据');
    }
    ensureScheduleConfigDir();
    const exact = !!(options && options.exact);
    const existing = new Set(listScheduleConfigFiles().map((name) => name.replace(/\.js$/i, '')));
    const rawBase = String(baseName || '').trim().replace(/\.js$/i, '').trim();
    let safeBase = rawBase;
    if (exact) {
        if (!safeBase) throw new Error('文件名不能为空');
        if (/[\\/:*?"<>]/.test(safeBase) || /[\u0000-\u001f]/.test(safeBase)) {
            throw new Error('文件名不能包含 \\ / : * ? " < > |');
        }
        if (existing.has(safeBase)) throw new Error('同名课表文件已存在');
    } else {
        safeBase = (rawBase || '导入课表').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim() || '导入课表';
    }
    let name = safeBase;
    let suffix = 1;
    while (!exact && existing.has(name)) {
        name = `${safeBase}(${suffix})`;
        suffix += 1;
    }
    const fileName = `${name}.js`;
    const formatted = `const _scheduleConfig = ${JSON.stringify(config, null, 4)}\n\nvar scheduleConfig = JSON.parse(JSON.stringify(_scheduleConfig))\n`;
    try {
        fs.writeFileSync(path.join(SCHEDULE_CONFIG_DIR, fileName), formatted, 'utf8');
    } catch (error) {
        if (error.code === 'EPERM' || error.code === 'EACCES') {
            throw new Error('新建课表文件被文件保护拦截，请先在“软件设置 → 安全”中关闭文件保护');
        }
        throw error;
    }
    store.set('activeScheduleConfigFile', fileName);
    const sourceWindow = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) {
        if (sourceWindow && !sourceWindow.isDestroyed()) {
            win.webContents.once('did-finish-load', () => {
                if (!sourceWindow.isDestroyed()) sourceWindow.focus();
            });
        }
        reloadMainWindow();
    }
    if (sourceWindow && !sourceWindow.isDestroyed()) sourceWindow.focus();
    return fileName;
})

ipcMain.handle('read-settings-file', async () => {
    const settingsPath = path.join(__dirname, 'js', 'settings.js');
    const code = fs.readFileSync(settingsPath, 'utf8').replace(/^\uFEFF/, '');
    const reader = new Function(`${code}; return { _settings, settings };`);
    const result = reader();
    return result && result._settings ? result._settings : result && result.settings ? result.settings : {};
})

ipcMain.handle('import-config-file', async () => {
    const result = await dialog.showOpenDialog(configEditorWin, {
        title: '导入课表配置',
        properties: ['openFile'],
        filters: [
            { name: '课表配置文件', extensions: ['js'] },
            { name: 'JavaScript 文件', extensions: ['js'] }
        ]
    });

    if (result.canceled || !result.filePaths.length) return null;

    const code = fs.readFileSync(result.filePaths[0], 'utf8').replace(/^\uFEFF/, '');
    const reader = new Function(`${code}; return { _scheduleConfig, scheduleConfig };`);
    const imported = reader();
    const config = imported && (imported._scheduleConfig || imported.scheduleConfig);
    if (!config || !Array.isArray(config.daily_class)) {
        throw new Error('导入文件缺少有效的 daily_class 配置');
    }
    return config;
})

// 解析 CSES 文件文本：官方格式为 YAML，也接受 JSON 变体（在线编辑器支持导出 JSON）
function parseCsesText(text) {
    let data;
    try {
        data = yaml.load(text);
    } catch (yamlError) {
        try {
            data = JSON.parse(text);
        } catch (jsonError) {
            throw new Error('CSES 文件解析失败：既不是有效的 YAML，也不是有效的 JSON');
        }
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.schedules)) {
        throw new Error('不是有效的 CSES 文件：缺少 schedules 课程表列表');
    }
    return data;
}

ipcMain.handle('import-cses-file', async () => {
    const result = await dialog.showOpenDialog(configEditorWin, {
        title: '从 CSES 导入课表',
        properties: ['openFile'],
        filters: [
            { name: 'CSES 课表文件', extensions: ['yml', 'yaml', 'json'] },
            { name: '所有文件', extensions: ['*'] }
        ]
    });
    if (result.canceled || !result.filePaths.length) return null;
    const text = fs.readFileSync(result.filePaths[0], 'utf8').replace(/^\uFEFF/, '');
    return parseCsesText(text);
})

// 从表格（Excel / CSV）或图片（Windows OCR）导入课表。
// 只做解析：主进程返回结构化结果，编辑器负责合并进草稿并由用户确认保存。
// options：无分钟级时间的节次表按“上午/下午开始时间、每节课时长、放学时间”推导时间段
ipcMain.handle('import-schedule-table', async (event, options) => {
    const result = await dialog.showOpenDialog(configEditorWin, {
        title: '从表格或图片导入课表',
        properties: ['openFile'],
        filters: [
            { name: '表格或图片', extensions: ['xlsx', 'xls', 'csv', 'png', 'jpg', 'jpeg', 'bmp', 'webp', 'tif', 'tiff'] },
            { name: '表格文件', extensions: ['xlsx', 'xls', 'csv'] },
            { name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'tif', 'tiff'] },
            { name: '所有文件', extensions: ['*'] }
        ]
    });
    if (result.canceled || !result.filePaths.length) return null;
    const filePath = result.filePaths[0];
    const ext = path.extname(filePath).toLowerCase();
    try {
        if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
            return { kind: 'table', parsed: parseTableFile(filePath, options) };
        }
        return { kind: 'image', parsed: await parseImageFile(filePath, options) };
    } catch (error) {
        return { error: (error && error.message) || '导入解析失败' };
    }
})

// 从 ClassIsland 档案（1.x / 2.x）导入课表；version 由用户在导入菜单中手动选择
ipcMain.handle('import-classisland-profile', async (event, version) => {
    const label = version === '2' ? 'ClassIsland 2.x（CI2）' : 'ClassIsland 1.x（CI1）';
    const result = await dialog.showOpenDialog(configEditorWin, {
        title: `从 ${label} 导入课表`,
        properties: ['openFile'],
        filters: [
            { name: 'ClassIsland 档案', extensions: ['json'] },
            { name: '所有文件', extensions: ['*'] }
        ]
    });
    if (result.canceled || !result.filePaths.length) return null;
    try {
        return { kind: 'classisland', parsed: parseClassIslandProfile(result.filePaths[0]) };
    } catch (error) {
        return { error: (error && error.message) || '导入解析失败' };
    }
})

// 从 Class Widgets 课表文件（1.x / 2.x）导入课表
ipcMain.handle('import-classwidgets-profile', async (event, version) => {
    const label = version === '2' ? 'Class Widgets 2（CW2）' : 'Class Widgets 1（CW1）';
    const result = await dialog.showOpenDialog(configEditorWin, {
        title: `从 ${label} 导入课表`,
        properties: ['openFile'],
        filters: [
            { name: 'Class Widgets 课表文件', extensions: ['json'] },
            { name: '所有文件', extensions: ['*'] }
        ]
    });
    if (result.canceled || !result.filePaths.length) return null;
    try {
        return { kind: 'classwidgets', parsed: parseClassWidgetsProfile(result.filePaths[0]) };
    } catch (error) {
        return { error: (error && error.message) || '导入解析失败' };
    }
})

ipcMain.handle('export-cses-file', async (event, cses) => {
    const result = await dialog.showSaveDialog(configEditorWin, {
        title: '导出为 CSES 课表文件',
        defaultPath: 'class-schedule.cses.yml',
        filters: [
            { name: 'CSES YAML 文件', extensions: ['yml'] }
        ]
    });
    if (result.canceled || !result.filePath) return null;
    // noRefs 避免共享引用被序列化成 YAML 锚点；lineWidth:-1 不折行。
    // 07:50:00 这类时间会被 js-yaml 自动加引号，避免 PyYAML 等 YAML 1.1
    // 解析器按六十进制整数误读
    const output = yaml.dump(cses, { lineWidth: -1, noRefs: true });
    fs.writeFileSync(result.filePath, output, 'utf8');
    return result.filePath;
})

ipcMain.handle('save-config-file', async (event, config) => {
    const configPath = scheduleConfigFilePath();
    const formatted = `const _scheduleConfig = ${JSON.stringify(config, null, 4)}\n\nvar scheduleConfig = JSON.parse(JSON.stringify(_scheduleConfig))\n`;
    fs.writeFileSync(configPath, formatted, 'utf8');
    const sourceWindow = BrowserWindow.fromWebContents(event.sender);
    // 热推送给主界面重读配置，不再整页 reload：
    // 组件设置保存时会顺带写 config，reload 会把正在播放的增删动画直接掐断
    if (win && !win.isDestroyed()) {
        win.webContents.send('schedule-config-updated');
    }
    if (sourceWindow && !sourceWindow.isDestroyed()) {
        sourceWindow.focus();
    }
    return true;
})

ipcMain.handle('save-settings-file', async (event, settings, options) => {
    const settingsPath = path.join(__dirname, 'js', 'settings.js');
    // security_protect（逐模块密码保护开关）由 security-modules-set 单独写入磁盘，
    // 渲染层的 settingsRef 可能仍是旧值；这里以磁盘上的最新值为准，
    // 避免用户改完模块开关后再改其它设置时，被旧的 security_protect 覆盖丢失。
    const onDisk = readSettingsObject();
    if (onDisk && onDisk.security_protect && typeof onDisk.security_protect === 'object') {
        if (!settings || typeof settings !== 'object') settings = {};
        settings.security_protect = onDisk.security_protect;
    }
    const formatted = `const _settings = ${JSON.stringify(settings, null, 4)}\n\nvar settings = JSON.parse(JSON.stringify(_settings))\n`;
    fs.writeFileSync(settingsPath, formatted, 'utf8');
    // 主题模式可能随设置一起改变，立即同步主界面与所有 Mica 窗口的深浅色
    if (settings && (settings.theme_mode === 'dark' || settings.theme_mode === 'light' || settings.theme_mode === 'auto')) {
        broadcastThemeMode(settings.theme_mode);
    }
    // 启用的主题包可能改变，热广播到所有窗口
    broadcastActiveTheme();
    // 插件启用状态可能改变：同步启停插件（新增托盘项/窗口，或卸载清理）
    loadActivePlugins();
    // 窗口位置切换已由 window-position-preview 热应用并播放动画；其余设置也不再整页 reload，
    // 改为把最新设置推给主界面就地热应用（布局变化由渲染层的 FLIP 动画完成过渡）
    if (win && !win.isDestroyed()) {
        // 少数入口（如直接改文件后用 IPC 保存）没走预览通道，这里补一次位置模式同步
        const nextMode = readWindowPositionMode();
        if (nextMode !== win.__positionMode) {
            win.__positionMode = nextMode;
            win.setBounds(getMainWindowBounds(nextMode, null));
        }
        win.webContents.send('settings-updated', settings);
    }
    const sourceWindow = BrowserWindow.fromWebContents(event.sender);
    if (sourceWindow && !sourceWindow.isDestroyed()) {
        sourceWindow.focus();
    }
    return true;
})

ipcMain.handle('save-main-css-file', async (event, css) => {
    const cssPath = path.join(__dirname, 'css', 'style.css');
    fs.writeFileSync(cssPath, String(css ?? ''), 'utf8');
    if (win && !win.isDestroyed()) {
        reloadMainWindow();
    }
    return true;
})

ipcMain.handle('list-theme-packs', async () => readThemePacks())

ipcMain.handle('get-active-theme-pack', async () => getActiveThemePack())

// ===== 软件更新 / 关于 =====
// 应用版本号（四段式，与发布 tag 一致）。统一在此维护，供“关于”页与“软件更新”页读取，
// 不依赖 package.json / electron-packager 的版本字段，保证开发版与打包版显示一致。
const APP_VERSION = '3.0.0.1';
const UPDATE_REPO = 'TEG6129BEV15/ElectronClassSchedule3';
const UPDATE_PAGE_URL = `https://github.com/${UPDATE_REPO}/releases/latest`;
const UPDATE_API_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/tags/latest`;
// 与 README 中一致：镜像源通过 ghproxy 转发 GitHub 请求
const UPDATE_MIRROR_PREFIX = 'https://mirror.ghproxy.com/?q=';

function updateResourceUrl(url) {
    return store.get('updateUseMirror', false) ? UPDATE_MIRROR_PREFIX + encodeURIComponent(url) : url;
}

// 从更新日志（本仓库 main.yml 或 GitHub Release 正文）中取出最新一条日期
function extractLatestUpdateDate(text) {
    const matches = String(text || '').match(/(20\d{2})\/(\d{1,2})\/(\d{1,2})\s*:/g);
    if (!matches || !matches.length) return null;
    let latest = null;
    matches.forEach((entry) => {
        const parts = entry.match(/(20\d{2})\/(\d{1,2})\/(\d{1,2})/);
        if (!parts) return;
        const value = Number(parts[1]) * 10000 + Number(parts[2]) * 100 + Number(parts[3]);
        if (latest === null || value > latest) latest = value;
    });
    return latest;
}

function readLocalUpdateDate() {
    try {
        const log = fs.readFileSync(path.join(__dirname, '.github', 'workflows', 'main.yml'), 'utf8');
        return extractLatestUpdateDate(log);
    } catch (error) {
        return null;
    }
}

ipcMain.handle('update-check', async () => {
    try {
        const response = await net.fetch(updateResourceUrl(UPDATE_API_URL), {
            headers: {
                'User-Agent': 'eSchedule',
                'Accept': 'application/vnd.github+json',
            },
            cache: 'no-store',
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        const buffer = Buffer.isBuffer(data) ? JSON.parse(data.toString('utf8')) : data;
        const assets = Array.isArray(buffer.assets) ? buffer.assets : [];
        const remoteDate = extractLatestUpdateDate(buffer.body);
        const localDate = readLocalUpdateDate();
        const downloads = assets
            .filter((asset) => asset && typeof asset.browser_download_url === 'string')
            .filter((asset) => /\.zip$/i.test(asset.name || ''))
            .map((asset) => ({
                name: /win7/i.test(asset.name) ? 'Win7 / Win8' : 'Win10 / Win11',
                url: updateResourceUrl(asset.browser_download_url),
            }));
        return {
            ok: true,
            version: APP_VERSION,
            source: store.get('updateUseMirror', false) ? 'mirror' : 'github',
            hasUpdate: remoteDate !== null && localDate !== null ? remoteDate > localDate : null,
            latest: {
                name: buffer.name || buffer.tag_name || '最新版本',
                publishedAt: buffer.published_at || '',
                notes: String(buffer.body || ''),
                releasePage: buffer.html_url || UPDATE_PAGE_URL,
                downloads,
            },
        };
    } catch (error) {
        return { ok: false, error: String(error && error.message ? error.message : error) };
    }
})

ipcMain.handle('update-source-get', async () => ({
    mirror: store.get('updateUseMirror', false),
}))

ipcMain.handle('update-source-set', async (event, mirror) => {
    store.set('updateUseMirror', mirror === true);
    return { mirror: store.get('updateUseMirror', false) };
})

ipcMain.handle('get-app-info', async () => ({
    version: APP_VERSION,
    repoUrl: `https://github.com/${UPDATE_REPO}`,
    issuesUrl: `https://github.com/${UPDATE_REPO}/issues`,
    releasesUrl: UPDATE_PAGE_URL,
    license: 'GPLv3',
}))

ipcMain.handle('open-external-url', async (event, url) => {
    const target = String(url || '');
    if (!/^https?:\/\//i.test(target)) return false;
    await shell.openExternal(target);
    return true;
})


ipcMain.on('open-theme-folder', async () => {
    ensureThemeDir();
    shell.openPath(THEMES_DIR);
})

ipcMain.on('pop', (e, arg) => {
    // 组件角标（星期/日期的小字）点击：按点击位置向下弹出；无参时按托盘图标定位
    trayMenuAnchor = (arg && Number.isFinite(arg.x) && Number.isFinite(arg.bottom))
        ? { x: arg.x, top: Number(arg.top) || arg.bottom, bottom: arg.bottom, preferBelow: true }
        : null;
    openTrayMenu()
})

// 创建桌面快捷方式
ipcMain.handle('create-desktop-shortcut', async () => {
    const desktopPath = app.getPath('desktop');
    const shortcutPath = path.join(desktopPath, 'eSchedule.lnk');
    const iconPath = path.join(__dirname, 'image', 'icon.ico');
    return new Promise((resolve) => {
        createShortcut.create(shortcutPath, buildShortcutOptions(iconPath), (err) => {
            if (err) {
                console.error('创建桌面快捷方式失败:', err);
                resolve(false);
            } else {
                resolve(true);
            }
        });
    });
});

// 启动设置（开机启动 / 高优先级启动）：高优先级启动依赖开机启动
ipcMain.handle('launch-settings-get', async () => ({
    autoLaunch: store.get('isAutoLaunch', true),
    highPriority: store.get('isHighPriorityLaunch', false)
}))

ipcMain.handle('launch-settings-set', async (event, payload) => {
    if (payload && typeof payload.autoLaunch === 'boolean') {
        store.set('isAutoLaunch', payload.autoLaunch);
        // 关闭开机启动时，高优先级启动一并关闭
        if (!payload.autoLaunch) store.set('isHighPriorityLaunch', false);
    }
    if (payload && typeof payload.highPriority === 'boolean') {
        // 高优先级启动必须在开机启动开启后才能设置
        store.set('isHighPriorityLaunch', payload.highPriority && store.get('isAutoLaunch', true));
    }
    const applied = await applyLaunchSettings();
    return {
        autoLaunch: store.get('isAutoLaunch', true),
        highPriority: store.get('isHighPriorityLaunch', false),
        // 高优先级任务创建失败（如系统策略限制）时为 false，供设置页提示
        applied: applied !== false
    };
})

ipcMain.on('course-fusion-result', (event, fusion) => {
    if (win && !win.isDestroyed()) win.webContents.send('courseFusion', fusion || null);
})

// 时间偏移：由“软件设置 - 基础设置”直接下发，主窗实时生效并写入 localStorage
ipcMain.on('set-time-offset', (event, value) => {
    if (value === null || value === undefined || value === '') return;
    const seconds = Number(value);
    if (!Number.isFinite(seconds)) return;
    if (win && !win.isDestroyed()) {
        win.webContents.send('setTimeOffset', Math.trunc(seconds) % 10000000000000);
    }
});