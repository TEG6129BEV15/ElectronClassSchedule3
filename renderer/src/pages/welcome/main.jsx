import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { mergeClasses } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import { CheckmarkRegular, CheckmarkCircleRegular } from '@fluentui/react-icons';
import Select from '../../common/WinSelect.jsx';
import { AppTheme, initialThemeFromQuery } from '../../common/theme.jsx';
import TitleBar from '../../common/TitleBar.jsx';
import { ipcRenderer } from '../../common/electron.js';
import { useStyles } from './styles.js';

const { Button, Field, Slider, Spinner, Switch } = fluentComponents;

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
  const styles = useStyles();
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
    <div className={styles.app}>
      <TitleBar title="欢迎使用电子课表" maximize={false} />
      <div className={styles.body}>
        <aside className={styles.steps}>
          <div className={styles.brand}>
            <div className={styles.logo}>课</div>
            <div>
              <strong className={styles.brandName}>电子课表</strong>
              <p className={styles.brandDesc}>首次使用设置向导</p>
            </div>
          </div>
          {STEPS.map((item, index) => (
            <div
              key={item.key}
              className={mergeClasses(
                styles.step,
                index === step && styles.stepActive,
                index < step && styles.stepDone,
              )}
            >
              <span className={mergeClasses(
                styles.stepIndex,
                index <= step && styles.stepIndexMarked,
              )}
              >
                {index < step ? <CheckmarkRegular /> : index + 1}
              </span>
              <div className={styles.stepText}>
                <div className={styles.stepLabel}>{item.label}</div>
                <div className={styles.stepDesc}>{item.desc}</div>
              </div>
            </div>
          ))}
        </aside>

        <section className={styles.main}>
          {!ready ? (
            <div className={styles.loading}><Spinner label="正在读取默认设置…" /></div>
          ) : (
            <div className={styles.content}>
              {step === 0 && (
                <div>
                  <h2 className={styles.panelTitle}>外观</h2>
                  <p className={styles.hint}>选择界面深浅色和喜欢的主题包，之后可在“软件设置 → 外观 / 主题”中修改。</p>
                  <Field className={styles.fieldControl} label="深浅色">
                    <Select value={themeMode} onChange={(_event, data) => setThemeMode(data.value)}>
                      {THEME_MODE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field className={styles.fieldControl} label="主题">
                    <Select value={activeTheme} onChange={(_event, data) => setActiveTheme(data.value)}>
                      <option value="">默认主题</option>
                      {themePacks.map((pack) => (
                        <option key={pack.id} value={pack.id}>{pack.name}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
              )}

              {step === 1 && (
                <div>
                  <h2 className={styles.panelTitle}>组件设置</h2>
                  <p className={styles.hint}>拖动滑块调整主界面的字号、圆角与背景透明度，效果可在进入主界面后继续微调。</p>
                  <Field className={styles.sliderBlock} label="中心字号">
                    <div className={styles.sliderRow}>
                      <Slider
                        className={styles.slider}
                        min={20}
                        max={80}
                        step={1}
                        value={centerFontSize}
                        onChange={(_event, data) => setCenterFontSize(data.value)}
                      />
                      <span className={styles.sliderValue}>{centerFontSize}px</span>
                    </div>
                  </Field>
                  <Field className={styles.sliderBlock} label="全局圆角">
                    <div className={styles.sliderRow}>
                      <Slider
                        className={styles.slider}
                        min={0}
                        max={25}
                        step={1}
                        value={radius}
                        onChange={(_event, data) => setRadius(data.value)}
                      />
                      <span className={styles.sliderValue}>{radius}px</span>
                    </div>
                  </Field>
                  <Field className={styles.sliderBlock} label="背景透明度">
                    <div className={styles.sliderRow}>
                      <Slider
                        className={styles.slider}
                        min={0}
                        max={1}
                        step={0.05}
                        value={opacity}
                        onChange={(_event, data) => setOpacity(data.value)}
                      />
                      <span className={styles.sliderValue}>{Number(opacity.toFixed(2))}</span>
                    </div>
                  </Field>
                </div>
              )}

              {step === 2 && (
                <div>
                  <h2 className={styles.panelTitle}>偏好设置</h2>
                  <p className={styles.hint}>这些开关也会出现在托盘右键菜单中，之后可随时调整。</p>
                  <div className={styles.switchList}>
                    <div className={styles.switchItem}>
                      <Switch
                        checked={preferences.isDuringClassCountdown}
                        onChange={(_event, data) => updatePreference('isDuringClassCountdown', data.checked === true)}
                        label="课上计时"
                      />
                      <p className={styles.switchDesc}>上课时显示本节课程倒计时。</p>
                    </div>
                    <div className={styles.switchItem}>
                      <Switch
                        checked={preferences.isDuringClassHidden}
                        onChange={(_event, data) => updatePreference('isDuringClassHidden', data.checked === true)}
                        label="上课隐藏"
                      />
                      <p className={styles.switchDesc}>上课期间隐藏课表内容，只保留倒计时组件。</p>
                    </div>
                    <div className={styles.switchItem}>
                      <Switch
                        checked={preferences.isWindowAlwaysOnTop}
                        onChange={(_event, data) => updatePreference('isWindowAlwaysOnTop', data.checked === true)}
                        label="窗口置顶"
                      />
                      <p className={styles.switchDesc}>让课表条始终显示在其它窗口之上。</p>
                    </div>
                    <div className={styles.switchItem}>
                      <Switch
                        checked={preferences.isHideWhenWindowExists}
                        disabled={!preferences.isWindowAlwaysOnTop}
                        onChange={(_event, data) => updatePreference('isHideWhenWindowExists', data.checked === true)}
                        label="窗口存在时隐藏"
                      />
                      <p className={styles.switchDesc}>开启窗口置顶后可用：当其它软件窗口处于前台时，只显示倒计时组件。</p>
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className={styles.done}>
                  <div className={styles.doneIcon}><CheckmarkCircleRegular /></div>
                  <h2 className={styles.panelTitle}>一切就绪</h2>
                  <p className={mergeClasses(styles.hint, styles.doneHint)}>
                    设置完成后即可显示主界面。之后可以在托盘右键菜单或“软件设置”中随时调整。
                  </p>
                </div>
              )}
            </div>
          )}

          <footer className={styles.footer}>
            <Button appearance="subtle" onClick={close}>跳过</Button>
            <div className={styles.footerRight}>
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
