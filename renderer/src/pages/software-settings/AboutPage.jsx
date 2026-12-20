import { useEffect, useState } from 'react';
import { mergeClasses } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import { ipcRenderer } from '../../common/electron.js';
import { useStyles } from './styles.js';
// 与桌面快捷方式共用同一套应用图标（image/icon.png 会被内联进单文件产物）
import appIcon from '../../../../image/icon.png';

const { Button } = fluentComponents;

// “关于”页：展示版本号、开源协议与项目主页入口。
export default function AboutPage() {
  const styles = useStyles();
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
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>关于</h1>
      </div>

      <div className={mergeClasses(styles.panel, styles.aboutCard)}>
        <img className={styles.aboutLogo} src={appIcon} alt="电子课表图标" />
        <div>
          <h2 className={styles.aboutName}>电子课表</h2>
          <p className={styles.aboutVersion}>版本 v{info?.version || '—'}</p>
        </div>
      </div>

      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>项目信息</h3>
        <div className={styles.versionRow}>
          <span>开源协议</span>
          <span>{info?.license || 'GPLv3'}</span>
        </div>
        <div className={styles.versionRow}>
          <span>GitHub 主页</span>
          <span>{info?.repoUrl || 'github.com/TEG6129BEV15/ElectronClassSchedule3'}</span>
        </div>
        <div className={styles.updateActions}>
          <Button appearance="secondary" onClick={() => openUrl(info?.repoUrl)}>打开 GitHub 主页</Button>
          <Button onClick={() => openUrl(info?.issuesUrl)}>问题反馈</Button>
          <Button onClick={() => openUrl(info?.releasesUrl)}>查看更新日志</Button>
        </div>
      </div>
    </>
  );
}
