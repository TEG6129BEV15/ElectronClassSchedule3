import { useCallback, useEffect, useState } from 'react';
import { mergeClasses } from '@fluentui/react-components';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import { ChevronDownRegular, ChevronUpRegular } from '@fluentui/react-icons';
import { ipcRenderer } from '../../common/electron.js';
import { useStyles } from './styles.js';

const { Badge, Button, Field, Input, Switch } = fluentComponents;

// “安全设置”页：独立密码保护 + 逐模块保护开关。
// 密码不写入 settings.js：主进程用「加盐 scrypt 哈希 + safeStorage（Windows 下为
// DPAPI，绑定当前系统用户）整体加密」保存到用户数据目录下的密钥文件。
// 启用密码保护期间，密钥文件与全部程序文件（含 scheduleConfig.js）均无法被删除或改名；
// 在本页关闭密码保护后，才可用普通方式删除密钥文件完成重置。
export default function SecurityPage({ onStatus, settingsRef }) {
  const styles = useStyles();
  const [status, setStatus] = useState(null);
  const [modules, setModules] = useState([]);
  const [moduleValues, setModuleValues] = useState({});
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // 页面顶部实现细节默认折叠；「密码保护」卡片按需求不保留任何解释性文字
  const [showIntroDetail, setShowIntroDetail] = useState(false);

  const refresh = useCallback(() => {
    ipcRenderer.invoke('security-status')
      .then((result) => setStatus(result || null))
      .catch(() => setStatus(null));
    ipcRenderer.invoke('security-modules-get')
      .then((result) => {
        setModules(Array.isArray(result?.modules) ? result.modules : []);
        setModuleValues(result?.values || {});
      })
      .catch(() => { /* 读取失败时保持空列表 */ });
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const toggleModule = (moduleId, enabled) => {
    setModuleValues((values) => ({ ...values, [moduleId]: enabled }));
    ipcRenderer.invoke('security-modules-set', { module: moduleId, enabled })
      .then((result) => {
        if (result && result.ok) {
          setModuleValues(result.values || {});
          // 同步更新软件设置窗口的 settingsRef，避免后续保存其它设置时
          // 用旧的 security_protect 覆盖掉刚改的模块开关
          if (settingsRef && settingsRef.current) {
            settingsRef.current.security_protect = result.values || {};
          }
          onStatus?.(enabled ? '该模块已启用密码保护' : '该模块已取消密码保护');
        } else {
          setError((result && result.error) || '保存失败');
          refresh();
        }
      })
      .catch(() => { setError('保存失败'); refresh(); });
  };

  const submit = (action) => {
    if (busy) return;
    setError('');
    if (action === 'set') {
      if (newPassword.length < 4) { setError('密码至少 4 位'); return; }
      if (newPassword !== confirmPassword) { setError('两次输入的密码不一致'); return; }
    }
    if (status && status.enabled && !currentPassword) { setError('请输入当前密码'); return; }
    setBusy(true);
    const request = action === 'set'
      ? ipcRenderer.invoke('security-set-password', { currentPassword, password: newPassword })
      : ipcRenderer.invoke('security-remove-password', { currentPassword });
    request.then((result) => {
      setBusy(false);
      if (!result || !result.ok) {
        setError((result && result.error) || '操作失败');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      refresh();
      if (action === 'set') {
        onStatus?.('密码保护已启用（任务管理器无法结束本程序；程序文件、课表配置与密钥文件均无法被删除或改名）');
      } else {
        onStatus?.('已关闭密码保护，进程与文件删除保护均已解除，恢复正常状态');
      }
    }).catch((err) => {
      setBusy(false);
      setError(String((err && err.message) || err));
    });
  };

  const enabled = !!(status && status.enabled);
  return (
    <>
      <div className={styles.pageHeader}>
        <h1 className={styles.pageTitle}>安全设置</h1>
        <p className={styles.pageIntro}>
          为程序页面、托盘操作与程序文件加锁。启用后需密码才能修改保护范围，关闭后全部恢复原状。
        </p>
        <Button
          appearance="subtle"
          size="small"
          icon={showIntroDetail ? <ChevronUpRegular /> : <ChevronDownRegular />}
          onClick={() => setShowIntroDetail((open) => !open)}
        >
          {showIntroDetail ? '收起详情' : '了解详情'}
        </Button>
        {showIntroDetail && (
          <p className={styles.fieldHelp}>
            受保护的操作：打开“软件设置 / 课表配置编辑器 / 安全设置”，以及托盘中的退出、重启、
            上课隐藏、窗口置顶、课上计时、显示次日课程。启用期间任务管理器可正常打开，
            但无法结束本进程；即使被管理员强行结束，后台守护进程也会重新拉起课表。
            程序目录与用户数据目录下的文件（含课表配置与密钥文件）不可删除、改名或整目录移除，
            程序内保存配置、临时调课不受影响。托盘正常退出、关闭密码保护和关机注销不会触发重启，
            也不会修改系统注册表。
          </p>
        )}
      </div>

      <div className={styles.panel}>
        <div className={styles.listToolbar}>
          <h3 className={styles.panelTitle}>密码保护</h3>
          <Badge appearance="tint" color={enabled ? 'brand' : 'informative'}>
            {enabled ? '已启用' : '未启用'}
          </Badge>
        </div>
        <p className={styles.fieldHelp}>
          {enabled
            ? '已启用：打开设置页、课表配置编辑器需要验证密码，受保护的托盘操作与程序文件同样被锁定。'
            : '未启用：任何人都可以打开设置与课表配置，程序文件也可以被直接删除或改名。'}
        </p>
        {status && status.encryptionAvailable === false && (
          <p className={mergeClasses(styles.fieldHelp, styles.securityWarning)}>当前系统不支持安全存储（safeStorage 不可用），无法启用密码保护。</p>
        )}
      </div>

      <div className={styles.panel}>
        <div className={styles.listToolbar}>
          <h3 className={styles.panelTitle}>密码保护范围</h3>
          <span className={styles.fieldHelp}>{enabled ? '逐项开关，立即生效' : '启用密码保护后可逐项设置'}</span>
        </div>
        {['page', 'tray'].map((group) => (
          <div className={styles.securityGroup} key={group}>
            <div className={styles.securityGroupTitle}>{group === 'page' ? '页面' : '托盘菜单控制项'}</div>
            {modules.filter((item) => item.group === group).map((item) => (
              <div
                className={styles.securityRow}
                key={item.id}
                onClick={(event) => {
                  // 整行可切换：点在开关本体上时交给 Switch 自己的 onChange，避免双触发
                  if (!enabled || event.target.closest('.fui-Switch')) return;
                  toggleModule(item.id, moduleValues[item.id] === false);
                }}
              >
                <span className={styles.securityLabel}>{item.label}</span>
                <Switch
                  checked={enabled && moduleValues[item.id] !== false}
                  disabled={!enabled}
                  aria-label={`密码保护：${item.label}`}
                  onChange={(_event, data) => toggleModule(item.id, data.checked === true)}
                />
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className={styles.panel}>
        <h3 className={styles.panelTitle}>{enabled ? '修改 / 关闭密码' : '设置密码'}</h3>
        {enabled && (
          <Field label="当前密码">
            <Input
              type="password"
              autoComplete="off"
              value={currentPassword}
              onChange={(event) => { setError(''); setCurrentPassword(event.target.value); }}
            />
          </Field>
        )}
        <Field label={enabled ? '新密码' : '密码'}>
          <Input
            type="password"
            autoComplete="off"
            placeholder="至少 4 位"
            value={newPassword}
            onChange={(event) => { setError(''); setNewPassword(event.target.value); }}
          />
        </Field>
        <Field label={`确认${enabled ? '新密码' : '密码'}`}>
          <Input
            type="password"
            autoComplete="off"
            value={confirmPassword}
            onChange={(event) => { setError(''); setConfirmPassword(event.target.value); }}
          />
        </Field>
        <div className={styles.errorText} aria-live="polite">{error}</div>
        <div className={styles.rowActions}>
          <Button
            appearance="primary"
            disabled={busy || !status || status.encryptionAvailable === false}
            onClick={() => submit('set')}
          >
            {enabled ? '保存新密码' : '启用密码保护'}
          </Button>
          {enabled && (
            <Button
              className={styles.dangerButton}
              disabled={busy}
              onClick={() => submit('remove')}
            >
              关闭密码保护
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
