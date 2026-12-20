import { useCallback, useEffect, useState } from 'react';
import { mergeClasses } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import { ipcRenderer } from '../../common/electron.js';
import { useStyles } from './styles.js';

const { Button, Spinner, Switch } = fluentComponents;

// “软件更新”页：从 GitHub Release 获取最新版本信息，
// 可在 GitHub 源与镜像源（ghproxy）之间切换，便于网络受限时检查更新。
export default function UpdatePage({ onStatus }) {
  const styles = useStyles();
  const [info, setInfo] = useState(null);
  const [mirror, setMirror] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [sourceLoaded, setSourceLoaded] = useState(false);

  useEffect(() => {
    ipcRenderer.invoke('get-app-info').then((data) => setInfo(data || null)).catch(() => {});
    ipcRenderer.invoke('update-source-get').then((data) => {
      setMirror(data?.mirror === true);
      setSourceLoaded(true);
    }).catch(() => setSourceLoaded(true));
  }, []);

  const changeMirror = (checked) => {
    setMirror(checked);
    ipcRenderer.invoke('update-source-set', checked).then((data) => {
      const next = data?.mirror === true;
      setMirror(next);
      onStatus?.(next ? '已切换到镜像源' : '已切换到 GitHub 官方源');
      // 更新源变化后清空上次结果，避免信息与当前源不一致
      setResult(null);
      setError('');
    }).catch(() => onStatus?.('切换更新源失败'));
  };

  const check = useCallback(() => {
    setChecking(true);
    setError('');
    setResult(null);
    ipcRenderer.invoke('update-check').then((data) => {
      setChecking(false);
      if (!data || data.ok !== true) {
        setError(data?.error ? `检查更新失败：${data.error}` : '检查更新失败，请检查网络或切换镜像源');
        return;
      }
      setResult(data);
      if (data.hasUpdate === true) onStatus?.('发现新版本');
      else if (data.hasUpdate === false) onStatus?.('已是最新版本');
      else onStatus?.('已获取最新发布信息');
    }).catch(() => {
      setChecking(false);
      setError('检查更新失败，请检查网络或切换镜像源');
    });
  }, [onStatus]);

  const openUrl = (url) => {
    if (!url) return;
    ipcRenderer.invoke('open-external-url', url).catch(() => {});
  };

  const latest = result?.latest;
  const updateState = result
    ? (result.hasUpdate === true
      ? '发现新版本，可下载并覆盖到原安装目录'
      : (result.hasUpdate === false ? '已是最新版本' : '已获取最新发布信息'))
    : '';

  return (
    <>
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>软件更新</h1>
        <p className={styles.pageIntro}>检查 GitHub 上的最新发布版本，网络受限时可启用镜像源。</p>
      </div>

      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>更新源</h3>
        <div className={styles.settingsGrid}>
          <div className={styles.field}>
            <Switch
              checked={mirror}
              disabled={!sourceLoaded}
              onChange={(_event, data) => changeMirror(data.checked === true)}
              label="使用镜像源"
            />
            <p className={styles.fieldHelp}>
              关闭时直接访问 GitHub；开启后通过 ghproxy 镜像转发，适合无法直连 GitHub 的网络环境。
            </p>
          </div>
          <div className={styles.field}>
            <p className={styles.fieldHelp}>当前源：{mirror ? '镜像源（ghproxy）' : 'GitHub 官方源'}</p>
          </div>
        </div>
      </div>

      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>版本信息</h3>
        <div className={styles.versionRow}>
          <span>当前版本</span>
          <strong className={styles.versionValue}>v{info?.version || '—'}</strong>
        </div>
        <div className={styles.updateActions}>
          <Button appearance="primary" onClick={check} disabled={checking}>
            {checking ? '检查中…' : '检查更新'}
          </Button>
          {checking && <Spinner size="tiny" />}
          {updateState && <span className={styles.fieldHelp}>{updateState}</span>}
        </div>
        {error && <p className={mergeClasses(styles.fieldHelp, styles.updateError)}>{error}</p>}
      </div>

      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>更新说明</h3>
        <p className={styles.fieldHelp}>
          下载新版本后，请解压并覆盖到原安装目录，不要先删除原目录。更新包不包含
          {' '}js/settings.js 与 js/scheduleConfig/ 目录，因此原有的设置和全部课表文件都会被保留。
        </p>
      </div>

      {latest && (
        <div className={styles.panel}>
          <h3 className={styles.panelTitle}>{latest.name}</h3>
          <div className={styles.versionRow}>
            <span>发布时间</span>
            <span>{latest.publishedAt ? new Date(latest.publishedAt).toLocaleString('zh-CN') : '未知'}</span>
          </div>
          {latest.notes && (
            <pre className={styles.updateNotes}>{latest.notes}</pre>
          )}
          <div className={styles.updateActions}>
            {Array.isArray(latest.downloads) && latest.downloads.map((item) => (
              <Button key={item.url} appearance="secondary" onClick={() => openUrl(item.url)}>
                下载 {item.name}
              </Button>
            ))}
            <Button onClick={() => openUrl(latest.releasePage)}>打开 Releases 页面</Button>
          </div>
        </div>
      )}
    </>
  );
}
