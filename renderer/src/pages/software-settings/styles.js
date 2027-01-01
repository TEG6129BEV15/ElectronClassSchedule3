import { makeStyles, shorthands, tokens } from '@fluentui/react-components';
import { FONT_DISPLAY } from '../../common/fonts.js';

// 软件设置窗口的全部样式：Griffel makeStyles + Fluent 语义 token。
// 不再依赖 tokens.css / chrome.css / software-settings.css，窗口材质由主进程 Mica 提供。
// 层次：窗口透明（Mica）→ 页面底色 Background3 → 卡片 Background1 + 1px 描边。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';
const SIDEBAR_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 7 + ${tokens.spacingHorizontalM})`;
const SIDEBAR_COLLAPSED = `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalL} + ${tokens.spacingHorizontalXXS})`;
const CONTROL_HEIGHT = `calc(${tokens.spacingVerticalXL} + ${tokens.spacingVerticalM})`;

export const useStyles = makeStyles({
  // ===== 窗口骨架 =====
  shell: {
    position: 'fixed',
    top: TITLEBAR_HEIGHT,
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    backgroundColor: 'transparent',
    zIndex: 1,
  },
  sidebar: {
    width: SIDEBAR_WIDTH,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    paddingTop: tokens.spacingVerticalSNudge,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
    // 浅色下侧栏是独立的浅灰白表面；深色保持透明（Mica 直接透出）
    backgroundColor: 'var(--app-sidebar-surface)',
    // 只让 navScroll 负责滚动：侧栏自身隐藏溢出，避免出现双滚动条
    overflow: 'hidden',
    transitionProperty: 'width',
    transitionDuration: tokens.durationNormal,
    transitionTimingFunction: tokens.curveDecelerateMid,
  },
  sidebarCollapsed: {
    width: SIDEBAR_COLLAPSED,
  },
  railTop: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalSNudge,
    height: `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalS})`,
    paddingBottom: tokens.spacingVerticalXS,
    flexShrink: 0,
  },
  navScroll: {
    position: 'relative',
    flex: 1,
    overflowY: 'auto',
    overflowX: 'hidden',
  },
  // Win11 共享指示条：位置/高度由 useNavIndicator 驱动，切换时伸长→移动→缩短
  navIndicator: {
    position: 'absolute',
    left: '2px',
    top: 0,
    width: '3px',
    height: 0,
    borderRadius: '999px',
    backgroundColor: 'var(--nav-indicator-color, #0078D4)',
    pointerEvents: 'none',
    zIndex: 2,
    transitionProperty: 'background-color',
    transitionDuration: tokens.durationFast,
  },
  navItem: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    overflow: 'visible',
    minHeight: `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalS})`,
    columnGap: tokens.spacingHorizontalS,
    // 左侧只留 6px：图标中心与顶部汉堡按钮图标中心对齐（不再整体右漂）
    ...shorthands.padding(tokens.spacingVerticalSNudge, tokens.spacingHorizontalSNudge),
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    borderRadius: tokens.borderRadiusMedium,
    // 关闭 Fluent 自带指示条，避免与共享蓝条叠加
    '&::after': {
      display: 'none',
    },
    // 图标放大到 18px 并与文字共用垂直中心（消除 flex-start 造成的偏高）
    '& .fui-NavItem__icon': {
      width: `calc(${tokens.spacingHorizontalL} + ${tokens.spacingHorizontalXXS})`,
      height: `calc(${tokens.spacingHorizontalL} + ${tokens.spacingHorizontalXXS})`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
      lineHeight: 1,
      margin: 0,
    },
    '& .fui-NavItem__icon svg': {
      display: 'block',
      width: '18px',
      height: '18px',
    },
    // 选中胶囊底：浅绿/深色各自的低透明叠色（蓝条由共享指示条绘制）。
    // 双写 .fui-NavItem 是为了压过 WinUI 主题包自带的选中底色规则。
    '&.fui-NavItem.fui-NavItem[aria-current="page"]': {
      backgroundColor: 'var(--app-selection-surface)',
    },
  },
  navItemCollapsed: {
    justifyContent: 'flex-start',
    columnGap: tokens.spacingHorizontalNone,
    ...shorthands.padding(tokens.spacingVerticalSNudge, tokens.spacingHorizontalSNudge),
  },
  main: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  scroll: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    overflowX: 'hidden',
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalXXXL,
    paddingLeft: `calc(${tokens.spacingHorizontalXXXL} - ${tokens.spacingHorizontalXS})`,
    paddingRight: `calc(${tokens.spacingHorizontalXXXL} - ${tokens.spacingHorizontalXS})`,
  },
  // 状态提示（toast）：浮在内容右下角，短暂显示后自动淡出，不占页脚布局
  statusToast: {
    position: 'fixed',
    right: tokens.spacingHorizontalXXXL,
    bottom: tokens.spacingVerticalXL,
    zIndex: 50,
    display: 'flex',
    alignItems: 'center',
    maxWidth: `calc(${tokens.spacingHorizontalXXXL} * 12)`,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    borderRadius: tokens.borderRadiusLarge,
    border: '1px solid var(--app-card-border)',
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    boxShadow: tokens.shadow16,
    opacity: 0,
    transform: `translateY(${tokens.spacingVerticalS})`,
    transitionProperty: 'opacity, transform',
    transitionDuration: tokens.durationNormal,
    transitionTimingFunction: tokens.curveDecelerateMid,
    pointerEvents: 'none',
  },
  statusToastVisible: {
    opacity: 1,
    transform: 'translateY(0)',
  },

  // ===== 页面标题 =====
  pageHeader: {
    marginBottom: tokens.spacingVerticalXL,
  },
  pageTitle: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalXXS),
    fontFamily: FONT_DISPLAY,
    // 与 Win11 / ClassIsland 设置页一致：28px 标题 + 14px 描述
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  pageIntro: {
    ...shorthands.margin(0),
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },

  // ===== 卡片与表单 =====
  panel: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    // Win11 卡片：半透明浅表面 + 1px 细描边 + 8px 圆角，让 Mica 蓝灰底透出来
    backgroundColor: 'var(--app-card-surface)',
    border: '1px solid var(--app-card-border)',
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: 'var(--app-card-shadow)',
    padding: tokens.spacingHorizontalL,
    marginBottom: tokens.spacingVerticalL,
    transitionProperty: 'border-color, background-color',
    transitionDuration: '120ms',
    transitionTimingFunction: tokens.curveEasyEase,
    '&:hover': {
      borderColor: tokens.colorNeutralStroke1,
    },
  },
  panelTitle: {
    ...shorthands.margin(0),
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  panelDisabled: {
    opacity: 0.55,
    pointerEvents: 'none',
  },
  settingsGrid: {
    display: 'grid',
    // ClassIsland 的 SettingsCard 是单列纵向列表：每项一行，标题在左、控件在右
    gridTemplateColumns: 'minmax(0, 1fr)',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXS,
  },
  // Win11 设置里下拉/输入不会铺满整行，限制在便于扫读的宽度
  controlWidth: {
    maxWidth: `calc(${tokens.spacingHorizontalXXXL} * 11)`,
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
    minWidth: 0,
  },
  fieldHelp: {
    ...shorthands.margin(0),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  inlineHelp: {
    ...shorthands.margin(0),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    whiteSpace: 'nowrap',
  },
  empty: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalXXS,
    paddingRight: tokens.spacingHorizontalXXS,
  },
  rowActions: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
    marginTop: tokens.spacingVerticalM,
  },
  errorText: {
    minHeight: tokens.spacingVerticalXL,
    color: tokens.colorStatusDangerForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  checkboxRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalMNudge,
    minHeight: CONTROL_HEIGHT,
    color: tokens.colorNeutralForeground1,
    cursor: 'pointer',
  },
  timeOffsetField: {
    display: 'flex',
    alignItems: 'flex-end',
    columnGap: tokens.spacingHorizontalM,
    // 行式设置卡片需要整行宽度，不能限制最大宽度（否则标题列会被挤成窄条）
    width: '100%',
  },
  timeOffsetInput: {
    width: `calc(${tokens.spacingHorizontalXXXL} * 7)`,
  },
  rotationRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    marginBottom: tokens.spacingVerticalSNudge,
  },
  rotationLabel: {
    flex: `0 0 calc(${tokens.spacingHorizontalXXXL} * 2)`,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  rotationSelect: {
    flex: 1,
    minWidth: 0,
  },
  fieldEnd: {
    alignSelf: 'flex-end',
  },
  audioRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
  },
  audioInput: {
    flex: 1,
    minWidth: 0,
  },
  colorInput: {
    width: `calc(${tokens.spacingHorizontalXXXL} * 2 + ${tokens.spacingHorizontalM})`,
  },
  // 强调色预览：同一基础色在浅色/深色半透明底上的文字与进度条效果
  accentPreview: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
  },
  accentPreviewTile: {
    flex: '1 1 0',
    minWidth: `calc(${tokens.spacingHorizontalXXXL} * 4)`,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    rowGap: tokens.spacingVerticalXXS,
    padding: tokens.spacingVerticalM,
    borderRadius: tokens.borderRadiusMedium,
    border: '1px solid var(--app-card-border)',
  },
  accentPreviewLight: {
    backgroundColor: 'var(--accent-preview-bg, rgba(250, 251, 250, 0.9))',
    color: '#2B3035',
  },
  accentPreviewDark: {
    backgroundColor: 'rgba(32, 32, 32, 0.9)',
    color: 'rgba(255, 255, 255, 0.92)',
  },
  accentPreviewValue: {
    color: 'var(--accent-preview)',
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightSemibold,
  },
  accentPreviewBar: {
    width: '100%',
    height: '3px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: 'var(--accent-preview)',
  },
  accentPreviewLabel: {
    fontSize: tokens.fontSizeBase100,
    opacity: 0.7,
  },
  accentWarning: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorStatusWarningBackground1,
    color: tokens.colorStatusWarningForeground1,
    fontSize: tokens.fontSizeBase200,
  },
  // 危险操作：不再用实心红块，默认与普通按钮一致，悬停才显示危险语义
  dangerButton: {
    color: tokens.colorNeutralForeground2,
    backgroundColor: 'transparent',
    border: '1px solid transparent',
    '&:hover': {
      backgroundColor: tokens.colorStatusDangerBackground1,
      color: tokens.colorStatusDangerForeground1,
    },
    '&:hover:active': {
      backgroundColor: tokens.colorStatusDangerBackground2,
      color: tokens.colorStatusDangerForeground1,
    },
  },

  // ===== 外观页：参数行 =====
  cssVarList: {
    display: 'flex',
    flexDirection: 'column',
  },
  cssVarRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
    '&:last-child': {
      borderBottomStyle: 'none',
    },
  },
  cssVarLabel: {
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
  },
  cssVarControl: {
    flex: `0 0 calc(${tokens.spacingHorizontalXXXL} * 7 + ${tokens.spacingHorizontalL})`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: tokens.spacingHorizontalMNudge,
    minWidth: 0,
  },
  cssVarControlWide: {
    flex: `0 0 calc(${tokens.spacingHorizontalXXXL} * 8)`,
  },
  cssVarSlider: {
    flex: '1 1 auto',
    minWidth: 0,
    // Win11 滑块：4px 细轨道、品牌色已填充、圆形拇指；去掉 Fluent 用
    // repeating-linear-gradient 画的步进刻度（外观页 step=1，刻度非常密）。
    '& .fui-Slider__rail': {
      height: '4px',
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorNeutralStroke1,
    },
    '& .fui-Slider__rail::before': {
      backgroundImage: 'none',
    },
    '& .fui-Slider__thumb': {
      width: '16px',
      height: '16px',
      border: 'none',
      transitionProperty: 'transform',
      transitionDuration: tokens.durationFast,
      transitionTimingFunction: tokens.curveEasyEase,
    },
    '& .fui-Slider__thumb:hover': {
      transform: 'scale(1.08)',
    },
    '& .fui-Slider__thumb:active': {
      transform: 'scale(0.96)',
    },
  },
  cssVarValue: {
    flex: '0 0 auto',
    minWidth: `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalS})`,
    textAlign: 'right',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: 'tabular-nums',
  },
  // 单位通过 Input 的 contentAfter 放进输入框内部（不再做外挂 span），
  // 双数值框等宽、间距 8px、基线对齐。
  unitInput: {
    flex: '1 1 0',
    minWidth: 0,
  },
  // 字体下拉项：家族名由行内 CSS 变量提供（数据），这里只声明使用变量
  fontOption: {
    fontFamily: 'var(--font-preview-family)',
  },
  pairInputs: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    minWidth: 0,
  },

  // ===== 组件设置页 =====
  componentsToolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalS,
  },
  componentRows: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
  },
  componentRow: {
    display: 'grid',
    gridTemplateColumns: `calc(${tokens.spacingHorizontalXXXL} * 2) 1fr auto`,
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    padding: tokens.spacingVerticalM,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
    transitionProperty: 'border-color, background-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  componentRowOver: {
    border: `1px solid ${tokens.colorCompoundBrandStroke}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  componentRowTitle: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    cursor: 'grab',
    userSelect: 'none',
    touchAction: 'none',
  },
  componentOrder: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    minHeight: CONTROL_HEIGHT,
    alignItems: 'center',
    padding: tokens.spacingVerticalXS,
    border: `1px dashed transparent`,
    borderRadius: tokens.borderRadiusMedium,
    transitionProperty: 'border-color, background-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  componentOrderOver: {
    border: `1px dashed ${tokens.colorCompoundBrandStroke}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  componentChip: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalSNudge,
    paddingTop: tokens.spacingVerticalXXS,
    paddingBottom: tokens.spacingVerticalXXS,
    paddingLeft: tokens.spacingHorizontalSNudge,
    paddingRight: tokens.spacingHorizontalSNudge,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    cursor: 'grab',
    touchAction: 'none',
  },
  componentChipDragging: {
    opacity: 0.45,
  },
  componentDragHandle: {
    display: 'inline-flex',
    alignItems: 'center',
    color: tokens.colorBrandForeground1,
    userSelect: 'none',
    paddingLeft: tokens.spacingHorizontalXXS,
    paddingRight: tokens.spacingHorizontalXXS,
  },
  componentTypeIcon: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    color: tokens.colorNeutralForeground3,
  },
  chipRemove: {
    color: tokens.colorStatusDangerForeground1,
  },
  componentLibrary: {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(calc(${tokens.spacingHorizontalXXXL} * 5), 1fr))`,
    gap: tokens.spacingHorizontalMNudge,
  },
  componentLibraryCard: {
    display: 'flex',
    alignItems: 'flex-start',
    columnGap: tokens.spacingHorizontalMNudge,
    minHeight: `calc(${tokens.spacingVerticalXXXL} * 2)`,
    padding: tokens.spacingVerticalM,
    textAlign: 'left',
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    cursor: 'grab',
    touchAction: 'none',
    transitionProperty: 'border-color, background-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
    '&:hover': {
      border: `1px solid ${tokens.colorCompoundBrandStroke}`,
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    '&[data-dragging]': {
      opacity: 0.45,
    },
  },
  componentLibraryText: {
    minWidth: 0,
  },
  componentLibraryName: {
    display: 'block',
    marginBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  componentLibraryDesc: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  componentEditor: {
    display: 'none',
    marginTop: tokens.spacingVerticalL,
    paddingTop: tokens.spacingVerticalL,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  componentEditorActive: {
    display: 'block',
  },
  componentEditorTitle: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
  },
  componentEditorName: {
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  componentEditorFields: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalL,
  },
  componentEditorEmpty: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
  },

  // 容器组件（合并/轮播）子组件面板
  containerPanel: {
    marginTop: `calc(-1 * ${tokens.spacingVerticalXXS})`,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
  },
  containerPanelHead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalMNudge,
    paddingBottom: tokens.spacingVerticalMNudge,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  containerPanelTitle: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  containerPanelBody: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    padding: tokens.spacingVerticalL,
  },
  containerInterval: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalSNudge,
    maxWidth: `calc(${tokens.spacingHorizontalXXXL} * 8)`,
  },
  containerDropzone: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    alignContent: 'flex-start',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    minHeight: `calc(${tokens.spacingVerticalXXXL} * 3)`,
    padding: tokens.spacingVerticalM,
    border: `1px dashed ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
    transitionProperty: 'border-color, background-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  containerDropzoneOver: {
    border: `1px dashed ${tokens.colorCompoundBrandStroke}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  containerChild: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalSNudge,
    maxWidth: '100%',
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    cursor: 'pointer',
    userSelect: 'none',
  },
  containerChildActive: {
    border: `1px solid ${tokens.colorCompoundBrandStroke}`,
  },
  containerChildLabel: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  containerChildActions: {
    display: 'inline-flex',
    flexShrink: 0,
    columnGap: tokens.spacingHorizontalXXS,
  },
  containerDropzoneHint: {
    alignSelf: 'center',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  containerChildEditor: {
    paddingTop: tokens.spacingVerticalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  containerChildEditorHead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
  },

  // ===== 主题 / 插件列表 =====
  listToolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
  },
  listEmpty: {
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    lineHeight: tokens.lineHeightBase400,
  },
  packList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalMNudge,
  },
  packCard: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
    cursor: 'pointer',
    transitionProperty: 'border-color, background-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
    '&:hover': {
      border: `1px solid ${tokens.colorNeutralStroke1}`,
      backgroundColor: tokens.colorNeutralBackground2Hover,
    },
  },
  packCardActive: {
    border: `1px solid ${tokens.colorCompoundBrandStroke}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  packInfo: {
    minWidth: 0,
  },
  packName: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  packMeta: {
    marginTop: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  pluginVersion: {
    marginLeft: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground3,
  },
  pluginActions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalMNudge,
  },
  pluginDetailBar: {
    marginBottom: tokens.spacingVerticalS,
  },
  pluginSettingsPanel: {
    marginTop: tokens.spacingVerticalL,
  },
  pluginMount: {
    minHeight: tokens.spacingVerticalXXL,
    '& .field, & .row': {
      marginBottom: tokens.spacingVerticalM,
    },
    '& label b': {
      color: tokens.colorNeutralForeground1,
    },
    '& .hint': {
      marginTop: tokens.spacingVerticalS,
      fontSize: tokens.fontSizeBase200,
      color: tokens.colorNeutralForeground3,
    },
    '& .list': {
      display: 'flex',
      flexWrap: 'wrap',
      gap: tokens.spacingHorizontalS,
      marginTop: tokens.spacingVerticalMNudge,
    },
    '& .list-item': {
      display: 'flex',
      alignItems: 'center',
      columnGap: tokens.spacingHorizontalS,
      paddingTop: tokens.spacingVerticalXS,
      paddingBottom: tokens.spacingVerticalXS,
      paddingLeft: tokens.spacingHorizontalMNudge,
      paddingRight: tokens.spacingHorizontalMNudge,
      border: `1px solid ${tokens.colorNeutralStroke2}`,
      borderRadius: tokens.borderRadiusMedium,
      backgroundColor: tokens.colorNeutralBackground2,
      fontSize: tokens.fontSizeBase300,
    },
  },

  // ===== 安全设置 =====
  securityWarning: {
    color: tokens.colorStatusDangerForeground1,
  },
  securityGroup: {
    marginTop: tokens.spacingVerticalMNudge,
  },
  securityGroupTitle: {
    marginBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  securityRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
    '&:hover': {
      backgroundColor: 'var(--app-selection-surface)',
    },
  },
  securityLabel: {
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
  },

  // ===== 提醒页 =====
  reminderProviderList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXS,
  },
  reminderProviderRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalMNudge,
    paddingRight: tokens.spacingHorizontalMNudge,
    borderRadius: tokens.borderRadiusLarge,
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
    '&:hover': {
      backgroundColor: tokens.colorNeutralBackground2Hover,
    },
  },
  reminderProviderIcon: {
    flex: '0 0 auto',
    width: `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalXXS})`,
    height: `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalXXS})`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeBase400,
  },
  reminderProviderText: {
    flex: '1 1 auto',
    minWidth: 0,
  },
  reminderProviderName: {
    display: 'block',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  reminderProviderDesc: {
    display: 'block',
    marginTop: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
    lineHeight: tokens.lineHeightBase300,
  },
  reminderProviderMeta: {
    flex: '0 0 auto',
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  reminderItemCard: {
    marginTop: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  reminderItemHead: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalL,
  },
  reminderItemHeading: {
    minWidth: 0,
  },
  reminderItemTitle: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  reminderItemBody: {
    marginTop: tokens.spacingVerticalMNudge,
    paddingTop: tokens.spacingVerticalMNudge,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalMNudge,
  },
  reminderMasterRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalL,
  },
  reminderMasterOff: {
    border: `1px solid ${tokens.colorCompoundBrandStroke}`,
  },
  subTabs: {
    marginBottom: tokens.spacingVerticalL,
  },
  customReminderHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: tokens.spacingVerticalM,
    columnGap: tokens.spacingHorizontalM,
  },
  customReminderItem: {
    marginBottom: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  colorFieldRow: {
    alignSelf: 'flex-end',
  },

  // ===== 天气页 =====
  weatherPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spacingVerticalL,
  },
  weatherPreviewMain: {
    flex: '1 1 auto',
    minWidth: 0,
  },
  weatherLine: {
    display: 'flex',
    alignItems: 'baseline',
    columnGap: tokens.spacingHorizontalM,
  },
  weatherIcon: {
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
  },
  weatherText: {
    fontFamily: FONT_DISPLAY,
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  weatherTemp: {
    fontFamily: FONT_DISPLAY,
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  weatherCity: {
    marginTop: tokens.spacingVerticalSNudge,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  weatherMeta: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalXXL,
  },
  weatherMetaItem: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  weatherMetaValue: {
    fontSize: tokens.fontSizeBase400,
    color: tokens.colorNeutralForeground1,
  },
  weatherRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke3}`,
  },
  weatherRowFirst: {
    borderTopStyle: 'none',
  },
  weatherRowStack: {
    flexDirection: 'column',
    alignItems: 'stretch',
    rowGap: tokens.spacingVerticalS,
  },
  weatherRowText: {
    flex: `1 1 calc(${tokens.spacingHorizontalXXXL} * 8)`,
    minWidth: 0,
  },
  weatherRowName: {
    display: 'block',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  weatherRowDesc: {
    display: 'block',
    marginTop: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
    lineHeight: tokens.lineHeightBase300,
  },
  weatherRowActions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    flex: '0 1 auto',
  },
  weatherCityInput: {
    width: `calc(${tokens.spacingHorizontalXXXL} * 7)`,
    minWidth: `calc(${tokens.spacingHorizontalXXXL} * 5)`,
  },
  weatherResults: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalMNudge,
  },
  weatherExcludeInput: {
    width: '100%',
    minHeight: `calc(${tokens.spacingVerticalXXXL} * 2 + ${tokens.spacingVerticalL})`,
    resize: 'vertical',
  },
  weatherCityOption: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    rowGap: tokens.spacingVerticalXXS,
    height: 'auto',
    minHeight: 'auto',
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground3,
    textAlign: 'left',
    '&:hover': {
      backgroundColor: tokens.colorNeutralBackground3Hover,
    },
  },
  weatherRowSelect: {
    flex: '0 0 auto',
    width: `calc(${tokens.spacingHorizontalXXXL} * 4 + ${tokens.spacingHorizontalS})`,
  },

  // ===== 更新 / 关于 =====
  versionRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalL,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground2,
  },
  versionValue: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  updateActions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalMNudge,
    rowGap: tokens.spacingVerticalS,
    marginTop: tokens.spacingVerticalM,
  },
  updateError: {
    color: tokens.colorStatusDangerForeground1,
  },
  updateNotes: {
    maxHeight: `calc(${tokens.spacingVerticalXXXL} * 7 + ${tokens.spacingVerticalL})`,
    overflow: 'auto',
    margin: 0,
    padding: tokens.spacingVerticalM,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground2,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase400,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  },
  aboutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalXL,
  },
  aboutLogo: {
    flex: `0 0 calc(${tokens.spacingVerticalXXXL} * 2)`,
    width: `calc(${tokens.spacingVerticalXXXL} * 2)`,
    height: `calc(${tokens.spacingVerticalXXXL} * 2)`,
    objectFit: 'contain',
  },
  aboutName: {
    margin: 0,
    marginBottom: tokens.spacingVerticalXS,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  aboutVersion: {
    margin: 0,
    marginBottom: tokens.spacingVerticalXS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
  },

  // ===== 自动化页 =====
  ruleList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
  },
  ruleCard: {
    display: 'block',
    cursor: 'default',
    '&:hover': {
      border: `1px solid ${tokens.colorNeutralStroke2}`,
      backgroundColor: tokens.colorNeutralBackground2,
    },
  },
  ruleHead: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    marginBottom: tokens.spacingVerticalS,
  },
  ruleGrow: {
    flex: 1,
    minWidth: 0,
  },
  ruleSection: {
    marginBottom: tokens.spacingVerticalS,
  },
  ruleSectionHead: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalXS,
    marginBottom: tokens.spacingVerticalXS,
  },
  ruleLine: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalSNudge,
    marginBottom: tokens.spacingVerticalXS,
    alignItems: 'center',
  },
  ruleGrowSelect: {
    minWidth: `calc(${tokens.spacingHorizontalXXXL} * 4 - ${tokens.spacingHorizontalL})`,
  },
  ruleOffsetSelect: {
    minWidth: `calc(${tokens.spacingHorizontalXXXL} * 2 + ${tokens.spacingHorizontalXL})`,
  },
  ruleSecondsInput: {
    width: `calc(${tokens.spacingHorizontalXXXL} * 3 - ${tokens.spacingHorizontalS})`,
  },
  ruleShutdownInput: {
    width: `calc(${tokens.spacingHorizontalXXXL} * 3 + ${tokens.spacingHorizontalM})`,
  },

  // ===== 窗口位置示意图 =====
  // 用一个“屏幕”矩形展示 8 个位点：顶部/底部各三档、左右两档竖排。
  // 点击位点即切换位置，当前位点用品牌色高亮。
  positionPicker: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    rowGap: tokens.spacingVerticalXS,
  },
  positionScreen: {
    position: 'relative',
    width: '360px',
    maxWidth: '100%',
    height: '176px',
    borderRadius: tokens.borderRadiusLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  positionDot: {
    position: 'absolute',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '26px',
    height: '26px',
    padding: 0,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: '50%',
    backgroundColor: tokens.colorNeutralBackground1,
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color, box-shadow',
    transitionDuration: '120ms',
    transitionTimingFunction: tokens.curveEasyEase,
    '&:hover': {
      border: `1px solid ${tokens.colorBrandStroke1}`,
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
    '&:focus-visible': {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: '1px',
    },
  },
  positionDotActive: {
    border: `1px solid ${tokens.colorBrandBackground}`,
    backgroundColor: tokens.colorBrandBackground,
    boxShadow: `0 0 0 1px ${tokens.colorBrandBackground}`,
    '& span': {
      backgroundColor: tokens.colorNeutralForegroundOnBrand,
    },
  },
  positionDotBar: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: tokens.colorNeutralForeground4,
    transitionProperty: 'background-color',
    transitionDuration: '120ms',
  },
  positionCaption: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
});
