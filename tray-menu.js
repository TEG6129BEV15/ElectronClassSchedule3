// 自绘托盘右键菜单（替代系统原生菜单，便于放大按钮/字体/图标）
const { ipcRenderer } = require('electron');

const RESTART_SVG = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 3v4h-4" /></svg>';

const menuEl = document.getElementById('menu');

function render(items) {
    menuEl.innerHTML = '';
    items.forEach((item) => {
        if (item.type === 'separator') {
            const sep = document.createElement('div');
            sep.className = 'separator';
            menuEl.appendChild(sep);
            return;
        }
        const row = document.createElement('div');
        row.className = 'item';
        row.dataset.id = item.id;
        // 危险项（重启 / 退出）：默认与普通项一致，只在其悬停时变红
        if (item.danger) row.classList.add('danger');
        if (item.disabled) {
            row.classList.add('disabled');
            row.setAttribute('aria-disabled', 'true');
            if (item.hint) row.title = item.hint;
        }

        const iconBox = document.createElement('span');
        iconBox.className = 'icon';
        if (item.svg === 'restart') {
            iconBox.innerHTML = RESTART_SVG;
        } else if (item.svgText) {
            // 插件自带的内联 SVG 图标
            iconBox.innerHTML = item.svgText;
        } else if (item.icon) {
            const img = document.createElement('img');
            img.src = item.icon;
            img.draggable = false;
            iconBox.appendChild(img);
        }
        row.appendChild(iconBox);

        const label = document.createElement('span');
        label.className = 'label';
        label.textContent = item.label;
        row.appendChild(label);

        if (item.type === 'checkbox') {
            const check = document.createElement('span');
            check.className = 'check';
            check.textContent = item.checked ? '\u2713' : '';
            row.appendChild(check);
        }

        row.addEventListener('click', () => {
            if (item.disabled) return;
            ipcRenderer.send('tray-menu-action', item.id);
        });
        menuEl.appendChild(row);
    });

    requestAnimationFrame(() => {
        // 上报菜单本体的实际尺寸（窗口与菜单等大，不再含透明阴影边距）。
        // 必须用 offsetWidth/offsetHeight：菜单有 scale 入场动画，getBoundingClientRect 会取到缩放后的尺寸
        ipcRenderer.send('tray-menu-size', { width: menuEl.offsetWidth, height: menuEl.offsetHeight });
    });
}

ipcRenderer.on('tray-menu-data', (event, data) => {
    document.body.classList.toggle('dark', !!data.dark);
    render(data.items);
});

// 材质底图：主进程截取菜单背后的屏幕内容并裁好，这里只负责挂上去淡入
ipcRenderer.on('popup-backdrop', (event, dataUrl) => {
    if (!dataUrl) {
        // 新一次弹出前先复位，避免闪一下上一次的背景
        document.body.classList.remove('has-backdrop');
        document.documentElement.style.removeProperty('--popup-backdrop');
        return;
    }
    document.documentElement.style.setProperty('--popup-backdrop', `url("${dataUrl}")`);
    document.body.classList.add('has-backdrop');
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ipcRenderer.send('tray-menu-close');
});

// 首次加载完成后通知主进程可以下发数据
ipcRenderer.send('tray-menu-ready');
