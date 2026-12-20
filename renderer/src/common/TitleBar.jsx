import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { DismissRegular, SquareRegular, SubtractRegular } from '@fluentui/react-icons';
import { fluentComponents } from '@pstrikez/fluent-winui-theme';
import { ipcRenderer } from './electron';
import { TITLEBAR_HEIGHT } from './layout.js';

const { Button } = fluentComponents;

// Windows 11 自定义标题栏：整条可拖动，右侧三枚系统按钮。
// 高度 48px，按钮宽度 46 与 Win11 命中区域一致。
const CONTROL_WIDTH = `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalM} + ${tokens.spacingHorizontalXXS})`;

const useStyles = makeStyles({
  bar: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    height: TITLEBAR_HEIGHT,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: tokens.spacingHorizontalL,
    backgroundColor: 'transparent',
    WebkitAppRegion: 'drag',
    userSelect: 'none',
  },
  title: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase200,
    letterSpacing: '0.2px',
  },
  controls: {
    height: '100%',
    display: 'flex',
    WebkitAppRegion: 'no-drag',
  },
  control: {
    width: CONTROL_WIDTH,
    minWidth: CONTROL_WIDTH,
    height: '100%',
    minHeight: '100%',
    padding: 0,
    borderRadius: tokens.borderRadiusNone,
    color: tokens.colorNeutralForeground1,
  },
  close: {
    '&:hover': {
      backgroundColor: '#C42B1C',
      color: tokens.colorNeutralForegroundOnBrand,
    },
    '&:hover:active': {
      backgroundColor: '#B02A1D',
      color: tokens.colorNeutralForegroundOnBrand,
    },
  },
});

// 40px 高的自定义窗口标题栏（Win11 风格），与旧 HTML 窗口逐像素一致。
// close 行为可定制（如退出确认窗口的关闭等同取消），默认发送 window-control。
export default function TitleBar({
  title = '',
  minimize = true,
  maximize = true,
  close = true,
  onClose,
}) {
  const styles = useStyles();
  const sendControl = (action) => ipcRenderer.send('window-control', action);

  const handleDoubleClick = (event) => {
    if (event.target.closest('[data-window-controls]')) return;
    if (maximize) sendControl('toggle-maximize');
  };

  return (
    <div className={styles.bar} onDoubleClick={handleDoubleClick}>
      <span className={styles.title}>{title}</span>
      <div className={styles.controls} data-window-controls>
        {minimize && (
          <Button
            appearance="subtle"
            className={styles.control}
            title="最小化"
            aria-label="最小化"
            icon={<SubtractRegular fontSize={12} />}
            onClick={() => sendControl('minimize')}
          />
        )}
        {maximize && (
          <Button
            appearance="subtle"
            className={styles.control}
            title="还原/最大化"
            aria-label="还原/最大化"
            icon={<SquareRegular fontSize={12} />}
            onClick={() => sendControl('toggle-maximize')}
          />
        )}
        {close && (
          <Button
            appearance="subtle"
            className={mergeClasses(styles.control, styles.close)}
            title="关闭"
            aria-label="关闭"
            icon={<DismissRegular fontSize={12} />}
            onClick={() => (onClose ? onClose() : sendControl('close'))}
          />
        )}
      </div>
    </div>
  );
}
