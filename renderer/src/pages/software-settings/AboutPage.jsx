import { useEffect, useState } from 'react';
import { Button } from '@fluentui/react-components';
import { ipcRenderer } from '../../common/electron.js';

// “关于”页：展示版本号、开源协议与项目主页入口。
export default function AboutPage() {
  const [info, setInfo] = useState(null);

  useEffect(() => {
    ipcRenderer.invoke('get-app-info').then((data) => setInfo(data || null)).catch(() => {});
  }, []);

  const openUrl = (url) => {
    if (!url) return;
    ipcRenderer.invoke('open-external-url', url).catch(() => {});
  };

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">关于</h1>
        <p className="page-intro">电子课表 —— 一款简洁的桌面课表工具。</p>
      </div>

      <div className="panel about-card">
        <div className="about-logo">课</div>
        <div className="about-meta">
          <h2>电子课表</h2>
          <p className="about-version">版本 v{info?.version || '—'}</p>
          <p className="field-help">桌面课表条，支持课程提醒、主题包与插件扩展。</p>
        </div>
      </div>

      <div className="panel">
        <h3>项目信息</h3>
        <div className="about-row">
          <span>开源协议</span>
          <span>{info?.license || 'GPLv3'}</span>
        </div>
        <div className="about-row">
          <span>GitHub 主页</span>
          <span>{info?.repoUrl || 'github.com/TEG6129BEV15/ElectronClassSchedule3'}</span>
        </div>
        <div className="update-actions">
          <Button appearance="primary" onClick={() => openUrl(info?.repoUrl)}>打开 GitHub 主页</Button>
          <Button onClick={() => openUrl(info?.issuesUrl)}>问题反馈</Button>
          <Button onClick={() => openUrl(info?.releasesUrl)}>查看更新日志</Button>
        </div>
      </div>
    </>
  );
}
