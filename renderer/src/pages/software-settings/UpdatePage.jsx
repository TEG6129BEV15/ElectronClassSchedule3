import { useCallback, useEffect, useState } from 'react';
import { Button, Spinner, Switch } from '@fluentui/react-components';
import { ipcRenderer } from '../../common/electron.js';

// “软件更新”页：从 GitHub Release 获取最新版本信息，
// 可在 GitHub 源与镜像源（ghproxy）之间切换，便于网络受限时检查更新。
export default function UpdatePage({ onStatus }) {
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
      <div className="page-header">
        <h1 className="page-title">软件更新</h1>
        <p className="page-intro">检查 GitHub 上的最新发布版本，网络受限时可启用镜像源。</p>
      </div>

      <div className="panel">
        <h3>更新源</h3>
        <div className="settings-grid">
          <div className="field">
            <Switch
              checked={mirror}
              disabled={!sourceLoaded}
              onChange={(_event, data) => changeMirror(data.checked === true)}
              label="使用镜像源"
            />
            <p className="field-help">
              关闭时直接访问 GitHub；开启后通过 ghproxy 镜像转发，适合无法直连 GitHub 的网络环境。
            </p>
          </div>
          <div className="field">
            <p className="field-help">当前源：{mirror ? '镜像源（ghproxy）' : 'GitHub 官方源'}</p>
          </div>
        </div>
      </div>

      <div className="panel">
        <h3>版本信息</h3>
        <div className="update-version-row">
          <span>当前版本</span>
          <strong>v{info?.version || '—'}</strong>
        </div>
        <div className="update-actions">
          <Button appearance="primary" onClick={check} disabled={checking}>
            {checking ? '检查中…' : '检查更新'}
          </Button>
          {checking && <Spinner size="tiny" />}
          {updateState && <span className="field-help">{updateState}</span>}
        </div>
        {error && <p className="field-help update-error">{error}</p>}
      </div>

      <div className="panel">
        <h3>更新说明</h3>
        <p className="field-help">
          下载新版本后，请解压并覆盖到原安装目录，不要先删除原目录。更新包不包含
          {' '}js/settings.js 与 js/scheduleConfig/ 目录，因此原有的设置和全部课表文件都会被保留。
        </p>
      </div>

      {latest && (
        <div className="panel">
          <h3>{latest.name}</h3>
          <div className="update-version-row">
            <span>发布时间</span>
            <span>{latest.publishedAt ? new Date(latest.publishedAt).toLocaleString('zh-CN') : '未知'}</span>
          </div>
          {latest.notes && (
            <pre className="update-notes">{latest.notes}</pre>
          )}
          <div className="update-actions">
            {Array.isArray(latest.downloads) && latest.downloads.map((item) => (
              <Button key={item.url} appearance="primary" onClick={() => openUrl(item.url)}>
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
