import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Select, Slider, Spinner, Switch } from '@fluentui/react-components';
import { AppTheme, initialThemeFromQuery } from '../../common/theme.jsx';
import TitleBar from '../../common/TitleBar.jsx';
import { ipcRenderer } from '../../common/electron.js';
import '../../common/tokens.css';
import '../../common/chrome.css';
import './welcome.css';

const STEPS = [
  { key: 'appearance', label: '外观', desc: '深浅色与主题' },
  { key: 'components', label: '组件设置', desc: '字号、圆角与透明度' },
  { key: 'preference', label: '偏好设置', desc: '课表条行为' },
  { key: 'done', label: '完成', desc: '进入主界面' },
];

const THEME_MODE_OPTIONS = [
  { value: 'auto', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

function parseNumber(value, fallback) {
  const parsed = parseFloat(String(value ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function WelcomeApp({ themeMode, setThemeMode }) {
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);
  const [activeTheme, setActiveTheme] = useState('');
  const [themePacks, setThemePacks] = useState([]);
  const [centerFontSize, setCenterFontSize] = useState(40);
  const [radius, setRadius] = useState(7);
  const [opacity, setOpacity] = useState(0.5);
  const [preferences, setPreferences] = useState({
    isDuringClassCountdown: true,
    isDuringClassHidden: false,
    isWindowAlwaysOnTop: true,
    isHideWhenWindowExists: false,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    ipcRenderer.invoke('welcome-get-state').then((state) => {
      if (!state) return;
      const settings = state.settings || {};
      const css = settings.css_style || {};
      setThemeMode(settings.theme_mode === 'dark' || settings.theme_mode === 'light' ? settings.theme_mode : 'auto');
      setActiveTheme(typeof settings.active_theme === 'string' ? settings.active_theme : '');
      setCenterFontSize(parseNumber(css['--center-font-size'], 40));
      setRadius(parseNumber(css['--global-border-radius'], 7));
      setOpacity(Math.min(1, Math.max(0, parseNumber(css['--global-bg-opacity'], 0.5))));
      if (state.preferences) {
        setPreferences((prev) => ({ ...prev, ...state.preferences }));
      }
      setThemePacks(Array.isArray(state.themePacks) ? state.themePacks : []);
    }).catch(() => {}).finally(() => setReady(true));
  }, []);

  const close = () => ipcRenderer.send('window-control', 'close');

  const finish = () => {
    if (saving) return;
    setSaving(true);
    ipcRenderer.invoke('welcome-complete', {
      theme_mode: themeMode,
      active_theme: activeTheme,
      css_style: {
        '--center-font-size': `${centerFontSize}px`,
        '--global-border-radius': `${radius}px`,
        '--global-bg-opacity': String(Number(opacity.toFixed(2))),
      },
      preferences,
    }).catch(() => setSaving(false));
  };

  const updatePreference = (key, checked) => {
    setPreferences((prev) => {
      const next = { ...prev, [key]: checked };
      // “窗口存在时隐藏”依赖“窗口置顶”
      if (key === 'isWindowAlwaysOnTop' && !checked) next.isHideWhenWindowExists = false;
      return next;
    });
  };

  return (
    <div className="wk-app">
      <TitleBar title="欢迎使用电子课表" maximize={false} />
      <div className="wk-body">
        <aside className="wk-steps">
          <div className="wk-brand">
            <div className="wk-logo">课</div>
            <div>
              <strong>电子课表</strong>
              <p>首次使用设置向导</p>
            </div>
          </div>
          {STEPS.map((item, index) => (
            <div
              key={item.key}
              className={`wk-step${index === step ? ' active' : ''}${index < step ? ' done' : ''}`}
            >
              <span className="wk-step-index">{index < step ? '✓' : index + 1}</span>
              <div>
                <div className="wk-step-label">{item.label}</div>
                <div className="wk-step-desc">{item.desc}</div>
              </div>
            </div>
          ))}
        </aside>

        <section className="wk-main">
          {!ready ? (
            <div className="wk-loading"><Spinner label="正在读取默认设置…" /></div>
          ) : (
            <div className="wk-content">
              {step === 0 && (
                <div className="wk-panel">
                  <h2>外观</h2>
                  <p className="wk-hint">选择界面深浅色和喜欢的主题包，之后可在“软件设置 → 外观 / 主题”中修改。</p>
                  <div className="wk-field">
                    <label>深浅色</label>
                    <Select value={themeMode} onChange={(_event, data) => setThemeMode(data.value)}>
                      {THEME_MODE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="wk-field">
                    <label>主题</label>
                    <Select value={activeTheme} onChange={(_event, data) => setActiveTheme(data.value)}>
                      <option value="">默认主题</option>
                      {themePacks.map((pack) => (
                        <option key={pack.id} value={pack.id}>{pack.name}</option>
                      ))}
                    </Select>
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="wk-panel">
                  <h2>组件设置</h2>
                  <p className="wk-hint">拖动滑块调整主界面的字号、圆角与背景透明度，效果可在进入主界面后继续微调。</p>
                  <div className="wk-slider">
                    <div className="wk-slider-head"><span>中心字号</span><span>{centerFontSize}px</span></div>
                    <Slider min={20} max={80} step={1} value={centerFontSize} onChange={(_event, data) => setCenterFontSize(data.value)} />
                  </div>
                  <div className="wk-slider">
                    <div className="wk-slider-head"><span>全局圆角</span><span>{radius}px</span></div>
                    <Slider min={0} max={25} step={1} value={radius} onChange={(_event, data) => setRadius(data.value)} />
                  </div>
                  <div className="wk-slider">
                    <div className="wk-slider-head"><span>背景透明度</span><span>{Number(opacity.toFixed(2))}</span></div>
                    <Slider min={0} max={1} step={0.05} value={opacity} onChange={(_event, data) => setOpacity(data.value)} />
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="wk-panel">
                  <h2>偏好设置</h2>
                  <p className="wk-hint">这些开关也会出现在托盘右键菜单中，之后可随时调整。</p>
                  <div className="wk-switch-list">
                    <div className="wk-switch-item">
                      <Switch
                        checked={preferences.isDuringClassCountdown}
                        onChange={(_event, data) => updatePreference('isDuringClassCountdown', data.checked === true)}
                        label="课上计时"
                      />
                      <p>上课时显示本节课程倒计时。</p>
                    </div>
                    <div className="wk-switch-item">
                      <Switch
                        checked={preferences.isDuringClassHidden}
                        onChange={(_event, data) => updatePreference('isDuringClassHidden', data.checked === true)}
                        label="上课隐藏"
                      />
                      <p>上课期间隐藏课表内容，只保留倒计时组件。</p>
                    </div>
                    <div className="wk-switch-item">
                      <Switch
                        checked={preferences.isWindowAlwaysOnTop}
                        onChange={(_event, data) => updatePreference('isWindowAlwaysOnTop', data.checked === true)}
                        label="窗口置顶"
                      />
                      <p>让课表条始终显示在其它窗口之上。</p>
                    </div>
                    <div className="wk-switch-item">
                      <Switch
                        checked={preferences.isHideWhenWindowExists}
                        disabled={!preferences.isWindowAlwaysOnTop}
                        onChange={(_event, data) => updatePreference('isHideWhenWindowExists', data.checked === true)}
                        label="窗口存在时隐藏"
                      />
                      <p>开启窗口置顶后可用：当其它软件窗口处于前台时，只显示倒计时组件。</p>
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="wk-panel wk-done">
                  <div className="wk-done-icon">✓</div>
                  <h2>一切就绪</h2>
                  <p className="wk-hint">
                    设置完成后即可显示主界面。之后可以在托盘右键菜单或“软件设置”中随时调整。
                  </p>
                </div>
              )}
            </div>
          )}

          <footer className="wk-footer">
            <Button appearance="subtle" onClick={close}>跳过</Button>
            <div className="wk-footer-right">
              {step > 0 && <Button onClick={() => setStep(step - 1)}>上一步</Button>}
              {step < STEPS.length - 1 ? (
                <Button appearance="primary" onClick={() => setStep(step + 1)}>下一步</Button>
              ) : (
                <Button appearance="primary" onClick={finish} disabled={saving}>
                  {saving ? '正在应用…' : '进入主界面'}
                </Button>
              )}
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}

function WelcomeRoot() {
  // 首帧优先使用主进程注入的主题模式；向导内切换深浅色时即时预览
  const [mode, setMode] = useState(() => initialThemeFromQuery() || 'auto');
  return (
    <AppTheme mode={mode}>
      <WelcomeApp themeMode={mode} setThemeMode={setMode} />
    </AppTheme>
  );
}

createRoot(document.getElementById('root')).render(<WelcomeRoot />);
