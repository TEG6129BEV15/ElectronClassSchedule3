import { makeStyles, shorthands, tokens } from '@fluentui/react-components';
import { FONT_DISPLAY } from '../../common/fonts.js';

// 课表配置编辑器窗口的全部样式：Griffel makeStyles + Fluent 语义 token。
// 本窗口不再引入任何全局样式表或页面级样式表，窗口材质由主进程 Mica 提供。
// 层次：窗口透明（Mica）→ 页面标题 → 卡片（Background1 + 1px 描边）。
// 分组：窗口骨架 / 页面标题 / 通用卡片与表格 / 科目页 / 课表页 / 时间表页 / 时间线 / 弹窗。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';
const SIDEBAR_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 7 + ${tokens.spacingHorizontalM})`;
const SIDEBAR_COLLAPSED = `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalL} + ${tokens.spacingHorizontalXXS})`;
// Fluent 间距 token 最大到 XXXL（32px），更大的固定尺寸用 calc 组合
const SPACE_40_H = `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalS})`;
const SPACE_48_H = `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalL})`;
const SPACE_40_V = `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalS})`;
// 时间线画布左侧的时间刻度槽宽（与刻度标签宽度配套）
const TIMELINE_GUTTER = `calc(${SPACE_48_H} + ${tokens.spacingHorizontalS})`;
const TIMELINE_TICK_WIDTH = `calc(${SPACE_40_H} - ${tokens.spacingHorizontalXS})`;

const tableCellPadding = {
  paddingTop: tokens.spacingVerticalS,
  paddingBottom: tokens.spacingVerticalS,
  paddingLeft: tokens.spacingHorizontalS,
  paddingRight: tokens.spacingHorizontalS,
};

// Win11 卡片表面：半透明浅表面 + 1px 细描边 + 8px 圆角（变量按深浅色切换，见 common/theme）
const cardSurface = {
  backgroundColor: 'var(--app-card-surface)',
  ...shorthands.border('1px', 'solid', 'var(--app-card-border)'),
  borderRadius: tokens.borderRadiusLarge,
  boxShadow: 'var(--app-card-shadow)',
};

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
    // 只让 navScroll 负责滚动，侧栏自身隐藏溢出，避免双滚动条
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
    // 双写 .fui-NavItem 是为了压过 WinUI 主题包自带的选中底色规则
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
  // 页面头部只有一层：左侧标题 + 说明，右侧课表文件与命令（对齐 Win11 设置页头部）
  headerBar: {
    flexShrink: 0,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalM,
    flexWrap: 'wrap',
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: `calc(${tokens.spacingHorizontalXXXL} - ${tokens.spacingHorizontalXS})`,
    paddingRight: `calc(${tokens.spacingHorizontalXXXL} - ${tokens.spacingHorizontalXS})`,
  },
  headerTitles: {
    // 让说明文字在剩余空间里换行，保证“标题 + 文件 + 命令”始终排在同一行
    flex: '1 1 0',
    minWidth: 0,
  },
  headerTools: {
    display: 'flex',
    alignItems: 'flex-end',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
    marginLeft: 'auto',
    flexShrink: 0,
  },
  fileField: {
    flexShrink: 0,
    minWidth: `calc(${SPACE_40_H} * 3 + ${tokens.spacingHorizontalL})`,
  },
  toolbar: {
    minWidth: 0,
    justifyContent: 'flex-end',
    columnGap: tokens.spacingHorizontalXS,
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

  // ===== 页面标题（与文件、命令同处头部一行） =====
  pageTitle: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalXXS),
    fontFamily: FONT_DISPLAY,
    // 与软件设置统一：28px 标题 + 14px 描述
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    whiteSpace: 'nowrap',
  },
  pageIntro: {
    ...shorthands.margin(0),
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
  },

  // ===== 通用卡片 / 表格 / 表单 =====
  panel: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    ...cardSurface,
    padding: tokens.spacingHorizontalL,
    marginBottom: tokens.spacingVerticalL,
  },
  groupCard: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
    // 时间段面板占满右栏并限制最大宽度（替代原先按像素测量的 JS 钳制）
    width: '100%',
    maxWidth: `calc(${SPACE_40_H} * 22)`,
    minWidth: 0,
    ...cardSurface,
    padding: tokens.spacingHorizontalL,
  },
  panelTitle: {
    ...shorthands.margin(0),
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  fieldHelp: {
    ...shorthands.margin(0),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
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
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
    marginTop: tokens.spacingVerticalM,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    // 数据行悬停使用统一的浅色叠加，和侧栏选中态同一层次
    '& tbody tr': {
      transitionProperty: 'background-color',
      transitionDuration: tokens.durationFast,
      transitionTimingFunction: tokens.curveEasyEase,
    },
    '& tbody tr:hover': {
      backgroundColor: 'var(--app-selection-surface)',
    },
  },
  headCell: {
    ...tableCellPadding,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    textAlign: 'left',
    verticalAlign: 'top',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
  },
  cell: {
    ...tableCellPadding,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    textAlign: 'left',
    verticalAlign: 'top',
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
  },
  cellInput: {
    width: '100%',
    minWidth: 0,
  },
  // Field 内的控件默认是 inline-flex（按内容收缩），统一拉满整行
  wideControl: {
    width: '100%',
    minWidth: 0,
  },

  // ===== 危险操作按钮（删除时间段 / 删除科目 / 删除课表） =====
  // 默认中性，悬停才出现危险语义，不再整块实心红
  dangerButton: {
    color: tokens.colorNeutralForeground2,
    backgroundColor: 'transparent',
    ...shorthands.border('1px', 'solid', 'transparent'),
    '&:hover': {
      backgroundColor: tokens.colorStatusDangerBackground1,
      color: tokens.colorStatusDangerForeground1,
      ...shorthands.border('1px', 'solid', 'transparent'),
    },
    '&:hover:active': {
      backgroundColor: tokens.colorStatusDangerBackground2,
      color: tokens.colorStatusDangerForeground1,
      ...shorthands.border('1px', 'solid', 'transparent'),
    },
  },
  // 行内垃圾桶：subtle 图标按钮，默认中性灰，悬停浅红底 + 红图标
  dangerIconButton: {
    flexShrink: 0,
    minWidth: `calc(${tokens.spacingHorizontalXXXL} - ${tokens.spacingHorizontalXXS})`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: 'transparent',
    color: tokens.colorNeutralForeground3,
    ...shorthands.border('1px', 'solid', 'transparent'),
    '&:hover': {
      backgroundColor: tokens.colorStatusDangerBackground1,
      color: tokens.colorStatusDangerForeground1,
      ...shorthands.border('1px', 'solid', 'transparent'),
    },
    '&:hover:active': {
      backgroundColor: tokens.colorStatusDangerBackground2,
      color: tokens.colorStatusDangerForeground1,
      ...shorthands.border('1px', 'solid', 'transparent'),
    },
  },

  // ===== 科目名称页 =====
  colShort: {
    width: '30%',
  },
  colFull: {
    width: '50%',
  },
  colActions: {
    width: '20%',
  },

  // ===== 课表页 · 每天加载的课表 =====
  colDayName: {
    width: '12%',
  },
  colMode: {
    width: `calc(${SPACE_40_H} * 3 + ${tokens.spacingHorizontalL})`,
  },
  dayLoadRow: {
    display: 'flex',
    alignItems: 'flex-start',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
  },
  dayLoadSelect: {
    width: `calc(${SPACE_48_H} * 4)`,
    flexShrink: 0,
  },
  dayRotation: {
    display: 'flex',
    alignItems: 'flex-end',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
    flex: 1,
    minWidth: 0,
  },
  dayRotationCycle: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    minWidth: `calc(${SPACE_48_H} * 3)`,
  },
  dayRotationEntry: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    minWidth: `calc(${SPACE_48_H} * 3)`,
  },
  // ===== 课表页 · 课表编辑 =====
  dailyLayout: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalL,
    alignItems: 'flex-start',
    minHeight: `calc(${SPACE_40_V} * 13)`,
  },
  dayNav: {
    width: `calc(${tokens.spacingHorizontalXXXL} * 6 - ${tokens.spacingHorizontalXS})`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    ...cardSurface,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
  },
  dayNavAdd: {
    width: '100%',
    marginBottom: tokens.spacingVerticalS,
  },
  dayNavItem: {
    width: '100%',
    justifyContent: 'flex-start',
    textAlign: 'left',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
  },
  dayNavItemActive: {
    backgroundColor: tokens.colorNeutralBackground1Selected,
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
  },
  dayEditor: {
    flex: 1,
    minWidth: 0,
  },
  dayEditorCard: {
    display: 'flex',
    alignItems: 'flex-start',
    columnGap: tokens.spacingHorizontalL,
    width: '100%',
    minWidth: 0,
  },
  dayTablePanel: {
    flex: '1 1 auto',
    minWidth: `calc(${SPACE_40_H} * 8)`,
    maxWidth: `calc(${SPACE_40_H} * 19)`,
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    ...cardSurface,
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
  },
  propertyPanel: {
    width: `calc(${SPACE_40_H} * 7)`,
    minWidth: `calc(${SPACE_40_H} * 7)`,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
    ...cardSurface,
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
  },
  slotRotationControl: {
    maxWidth: `calc(${SPACE_40_H} * 6)`,
  },
  weeklyInputs: {
    display: 'grid',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    width: '100%',
    marginTop: tokens.spacingVerticalS,
  },
  weeklyColumns1: {
    gridTemplateColumns: 'minmax(0, 1fr)',
  },
  weeklyColumns2: {
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  },
  weeklyColumns3: {
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  },
  weeklyColumns4: {
    gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
  },
  weeklyInput: {
    minWidth: 0,
  },
  slotCell: {
    width: `calc(${SPACE_40_H} * 2 + ${tokens.spacingHorizontalXXXL})`,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground3,
    textAlign: 'center',
    whiteSpace: 'nowrap',
  },

  // ===== 时间表页 =====
  timetableLayout: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalL,
    alignItems: 'flex-start',
    minHeight: `calc(${SPACE_40_V} * 13)`,
  },
  timetableNav: {
    width: `calc(${tokens.spacingHorizontalXXXL} * 6 - ${tokens.spacingHorizontalXS})`,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    ...cardSurface,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
  },
  timetableNavItem: {
    position: 'relative',
    width: '100%',
    justifyContent: 'flex-start',
    textAlign: 'left',
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    borderRadius: tokens.borderRadiusMedium,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  // 与侧栏一致的 Win11 选中态：浅填充 + 左侧强调竖条，不使用亮白描边
  timetableNavItemActive: {
    backgroundColor: 'var(--app-selection-surface)',
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    '&::before': {
      content: '""',
      position: 'absolute',
      left: 0,
      top: '50%',
      width: '3px',
      height: `${tokens.spacingHorizontalL}`,
      transform: 'translateY(-50%)',
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorBrandForeground1,
    },
  },
  timetableDefaults: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
    marginTop: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  defaultsHeading: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  viewTabs: {
    marginBottom: tokens.spacingVerticalM,
  },
  timetableHelp: {
    marginBottom: tokens.spacingVerticalM,
  },

  // ===== 时间表 · 时间段卡片列表 =====
  cardList: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalMNudge,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    backgroundColor: 'var(--app-card-surface)',
    ...shorthands.border('1px', 'solid', 'var(--app-card-border)'),
    borderRadius: tokens.borderRadiusMedium,
    transitionProperty: 'border-color, box-shadow, opacity',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveDecelerateMid,
    '&:hover': {
      ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke1),
    },
  },
  cardDivider: {
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.border('1px', 'dashed', tokens.colorNeutralStroke1),
  },
  cardInvalid: {
    ...shorthands.border('1px', 'solid', tokens.colorStatusDangerBorder1),
    boxShadow: `0 0 0 1px ${tokens.colorStatusDangerBorder1}`,
  },
  // 定位闪烁：原来的 1.2s 动画改为短暂描边强调，由 flash 状态控制 1.2 秒后还原
  cardFlash: {
    ...shorthands.border('1px', 'solid', tokens.colorCompoundBrandStroke),
    boxShadow: `0 0 0 2px ${tokens.colorCompoundBrandStroke}`,
  },
  typeSelect: {
    flex: `0 0 calc(${tokens.spacingHorizontalXXXL} * 2 + ${tokens.spacingHorizontalXXL})`,
    minWidth: `calc(${tokens.spacingHorizontalXXXL} * 2 + ${tokens.spacingHorizontalXXL})`,
  },
  timeInput: {
    flex: `0 0 calc(${SPACE_40_H} * 2 + ${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalXS})`,
    minWidth: `calc(${SPACE_40_H} * 2 + ${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalXS})`,
  },
  rangeSep: {
    flexShrink: 0,
    color: tokens.colorNeutralForeground3,
  },
  breakNameInput: {
    flex: '1 1 auto',
    minWidth: `calc(${SPACE_40_H} * 3)`,
  },
  classBadge: {
    flex: '1 1 auto',
    minWidth: 0,
    paddingLeft: tokens.spacingHorizontalXXS,
    paddingRight: tokens.spacingHorizontalXXS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  dividerMark: {
    flex: '1 1 auto',
    minWidth: 0,
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    paddingLeft: tokens.spacingHorizontalXXS,
    paddingRight: tokens.spacingHorizontalXXS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    whiteSpace: 'nowrap',
  },
  dividerMarkLine: {
    flex: '1 1 auto',
    minWidth: tokens.spacingHorizontalXXL,
    borderTop: `2px solid ${tokens.colorNeutralForeground3}`,
  },

  // ===== 图形化时间线 =====
  timelinePanel: {
    maxWidth: `calc(${SPACE_40_V} * 22)`,
    ...cardSurface,
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
  },
  timelineToolbar: {
    position: 'sticky',
    top: 0,
    zIndex: 6,
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
    flexWrap: 'wrap',
    paddingBottom: tokens.spacingVerticalS,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  timelineTitle: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    marginRight: tokens.spacingHorizontalXS,
  },
  timelineGroup: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    marginRight: 'auto',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  timelineNotice: {
    color: tokens.colorStatusDangerForeground1,
    fontSize: tokens.fontSizeBase200,
  },
  snapToggle: {
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
  },
  snapToggleOn: {
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    ...shorthands.border('1px', 'solid', tokens.colorBrandBackground),
    '&:hover': {
      backgroundColor: tokens.colorBrandBackground,
      color: tokens.colorNeutralForegroundOnBrand,
    },
  },
  zoomGroup: {
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalNone,
    marginLeft: tokens.spacingHorizontalXS,
  },
  zoomValue: {
    minWidth: `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalXL})`,
    fontVariantNumeric: 'tabular-nums',
  },
  timelineTip: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalS),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  timelineScroll: {
    maxHeight: `calc(100vh - ${SPACE_40_V} * 7)`,
    minHeight: `calc(${SPACE_40_V} * 8)`,
    overflowY: 'auto',
    overflowX: 'hidden',
    overscrollBehavior: 'contain',
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  timelineScrollDragging: {
    cursor: 'ns-resize',
    userSelect: 'none',
  },
  timelineCanvas: {
    position: 'relative',
    marginTop: tokens.spacingVerticalM,
    marginBottom: tokens.spacingVerticalM,
    marginLeft: tokens.spacingHorizontalL,
    marginRight: tokens.spacingHorizontalM,
  },
  tick: {
    position: 'absolute',
    left: TIMELINE_GUTTER,
    right: 0,
    height: 0,
    borderTopWidth: '1px',
    borderTopStyle: 'dashed',
    borderTopColor: tokens.colorNeutralStroke2,
  },
  tickHour: {
    borderTopStyle: 'solid',
  },
  tickLabel: {
    position: 'absolute',
    left: `calc(-1 * ${TIMELINE_GUTTER})`,
    top: tokens.spacingVerticalS,
    width: TIMELINE_TICK_WIDTH,
    textAlign: 'right',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    fontVariantNumeric: 'tabular-nums',
  },
  // 空档：悬停时用 CSS 变量把就地插入按钮显现出来（按钮是空档的直接子元素）
  gap: {
    '--tt-gap-actions': 0,
    position: 'absolute',
    left: TIMELINE_GUTTER,
    right: tokens.spacingHorizontalXXS,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.border('1px', 'dashed', tokens.colorTransparentStroke),
    transitionProperty: 'border-color, background-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveDecelerateMid,
    '&:hover': {
      '--tt-gap-actions': 1,
      ...shorthands.border('1px', 'dashed', tokens.colorNeutralStroke2),
      backgroundColor: tokens.colorNeutralBackground2,
    },
  },
  gapButton: {
    opacity: 'var(--tt-gap-actions, 0)',
    transitionProperty: 'opacity',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveDecelerateMid,
    color: tokens.colorNeutralForeground3,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusMedium,
  },
  // 方块：自身 hover 抬高层级，并用变量让上下手柄可命中、显示强调色
  block: {
    '--tt-handle-events': 'none',
    '--tt-handle-color': tokens.colorTransparentStroke,
    position: 'absolute',
    left: TIMELINE_GUTTER,
    right: tokens.spacingHorizontalXXS,
    zIndex: 1,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
    ...shorthands.border('1px', 'solid', tokens.colorTransparentStroke),
    transitionProperty: 'box-shadow, filter',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveDecelerateMid,
    touchAction: 'none',
    '&:hover': {
      '--tt-handle-events': 'auto',
      '--tt-handle-color': tokens.colorCompoundBrandStroke,
      zIndex: 3,
      filter: 'brightness(0.97)',
      boxShadow: `0 0 0 1px ${tokens.colorCompoundBrandStroke}`,
    },
  },
  blockClass: {
    backgroundColor: tokens.colorNeutralBackground1Selected,
    ...shorthands.border('1px', 'solid', tokens.colorBrandStroke1),
  },
  blockBreak: {
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
  },
  blockCompact: {
    overflow: 'hidden',
  },
  blockSelected: {
    boxShadow: `0 0 0 2px ${tokens.colorCompoundBrandStroke}`,
    zIndex: 3,
    '&:hover': {
      boxShadow: `0 0 0 2px ${tokens.colorCompoundBrandStroke}`,
      zIndex: 3,
    },
  },
  blockDragging: {
    '--tt-handle-events': 'auto',
    '--tt-handle-color': tokens.colorCompoundBrandStroke,
    filter: 'brightness(1.02)',
    boxShadow: tokens.shadow16,
    zIndex: 4,
    cursor: 'grabbing',
    '&:hover': {
      filter: 'brightness(1.02)',
      boxShadow: tokens.shadow16,
      zIndex: 4,
      cursor: 'grabbing',
    },
  },
  blockInner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: tokens.borderRadiusMedium,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: tokens.spacingVerticalXS,
    paddingLeft: tokens.spacingHorizontalMNudge,
    paddingRight: tokens.spacingHorizontalMNudge,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  blockTime: {
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: 'tabular-nums',
    lineHeight: tokens.lineHeightBase200,
  },
  blockTimeClass: {
    color: tokens.colorBrandForeground1,
  },
  blockMeta: {
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  // 上下边缘拖拽手柄：视觉仅一条细线，命中区域外扩
  handle: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: `calc(${tokens.spacingVerticalS} + ${tokens.spacingVerticalXXS})`,
    zIndex: 1,
    cursor: 'ns-resize',
    pointerEvents: 'var(--tt-handle-events, none)',
    '::after': {
      content: '""',
      position: 'absolute',
      left: tokens.spacingHorizontalS,
      right: tokens.spacingHorizontalS,
      top: '50%',
      height: `calc(${tokens.spacingVerticalXXS} + ${tokens.spacingVerticalXXS})`,
      borderRadius: tokens.borderRadiusSmall,
      backgroundColor: 'var(--tt-handle-color, transparent)',
      transform: 'translateY(-50%)',
    },
  },
  handleTop: {
    top: `calc(-1 * ${tokens.spacingVerticalXS})`,
  },
  handleBottom: {
    bottom: `calc(-1 * ${tokens.spacingVerticalXS})`,
  },
  // 分割线：单点时间，灰色横线始终压在方块之上
  divider: {
    '--tt-divider-label': 0,
    '--tt-divider-color': tokens.colorNeutralForeground3,
    '--tt-divider-width': '3px',
    position: 'absolute',
    left: TIMELINE_GUTTER,
    right: tokens.spacingHorizontalXXS,
    height: 0,
    zIndex: 5,
    cursor: 'ns-resize',
    touchAction: 'none',
    '&:hover': {
      '--tt-divider-label': 1,
      '--tt-divider-color': tokens.colorCompoundBrandStroke,
      zIndex: 6,
    },
  },
  dividerSelected: {
    '--tt-divider-label': 1,
    '--tt-divider-color': tokens.colorCompoundBrandStroke,
    zIndex: 6,
  },
  dividerDragging: {
    '--tt-divider-label': 1,
    '--tt-divider-color': tokens.colorCompoundBrandStroke,
    '--tt-divider-width': '4px',
    zIndex: 6,
  },
  dividerRule: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: `calc(-1 * ${tokens.spacingVerticalXXS})`,
    borderTopWidth: 'var(--tt-divider-width, 3px)',
    borderTopStyle: 'solid',
    borderTopColor: 'var(--tt-divider-color)',
  },
  dividerLabel: {
    position: 'absolute',
    left: tokens.spacingHorizontalS,
    top: `calc(-1 * (${tokens.spacingVerticalS} + ${tokens.spacingVerticalXXS}))`,
    paddingLeft: tokens.spacingHorizontalSNudge,
    paddingRight: tokens.spacingHorizontalSNudge,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
    fontVariantNumeric: 'tabular-nums',
    color: tokens.colorNeutralForeground3,
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusSmall,
    pointerEvents: 'none',
    opacity: 'var(--tt-divider-label, 0)',
    transitionProperty: 'opacity',
    transitionDuration: tokens.durationUltraFast,
    transitionTimingFunction: tokens.curveDecelerateMid,
  },
  editorBackdrop: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
  },
  editor: {
    position: 'fixed',
    zIndex: 101,
    width: `calc(${tokens.spacingHorizontalXXXL} * 7 + ${tokens.spacingHorizontalM})`,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke1),
    borderRadius: tokens.borderRadiusLarge,
    boxShadow: tokens.shadow16,
  },
  editorHidden: {
    opacity: 0,
    pointerEvents: 'none',
  },
  editorTitle: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  editorField: {
    width: '100%',
    minWidth: 0,
  },
  editorError: {
    ...shorthands.margin(0),
    color: tokens.colorStatusDangerForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  editorSpacer: {
    flex: 1,
  },
  editorActions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalS,
  },

  // ===== 弹窗（Dialog） =====
  dialogSurface: {
    maxWidth: `calc(${SPACE_40_V} * 13)`,
    paddingTop: tokens.spacingVerticalXL,
    paddingBottom: tokens.spacingVerticalXL,
    paddingLeft: tokens.spacingHorizontalXXL,
    paddingRight: tokens.spacingHorizontalXXL,
  },
  dialogContent: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalM,
  },
  importOptions: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalS,
  },
  importOption: {
    display: 'flex',
    justifyContent: 'flex-start',
    textAlign: 'left',
    height: 'auto',
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    ...shorthands.border('1px', 'solid', tokens.colorNeutralStroke2),
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    '&:hover': {
      ...shorthands.border('1px', 'solid', tokens.colorCompoundBrandStroke),
      backgroundColor: tokens.colorNeutralBackground2Hover,
    },
  },
  importOptionText: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    whiteSpace: 'normal',
    textAlign: 'left',
  },
  importOptionTitle: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  importOptionDesc: {
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground3,
    fontWeight: tokens.fontWeightRegular,
  },
  importTargetGroup: {
    rowGap: tokens.spacingVerticalS,
  },
  importTargetLabel: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    maxWidth: `calc(${SPACE_40_H} * 6)`,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
  },
  importTargetTitle: {
    fontWeight: tokens.fontWeightSemibold,
  },
  importTargetDesc: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
    fontStyle: 'normal',
  },
  modalError: {
    minHeight: tokens.spacingVerticalXL,
    color: tokens.colorStatusDangerForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
});
