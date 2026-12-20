import { makeStyles, shorthands, tokens } from '@fluentui/react-components';

// 临时调课窗口的全部样式：Griffel makeStyles + Fluent 语义 token。
// 不再依赖 tokens.css / chrome.css / temp-adjust.css，窗口材质由主进程 Mica 提供。
// 层次：窗口透明（Mica）→ 卡片 Background1 + 1px 描边 → 选中项品牌色。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';
const CONTENT_MAX_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 46)`;
const LESSON_MIN_HEIGHT = `calc(${tokens.spacingVerticalXXXL} * 2)`;
const WEEK_LESSON_MIN_HEIGHT = `calc(${tokens.spacingVerticalXXXL} * 2 - ${tokens.spacingVerticalSNudge})`;
const SUBJECT_MIN_HEIGHT = `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalL} + ${tokens.spacingVerticalXS})`;
const SUBJECTS_PANE_MIN_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 9)`;
const WEEK_GRID_MIN_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 31)`;
const LESSON_TILE_MIN_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 4 + ${tokens.spacingHorizontalM})`;
const SUBJECT_TILE_MIN_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 4 + ${tokens.spacingHorizontalS})`;
const WEEK_DAY_HEADER_HEIGHT = `calc(${tokens.spacingVerticalXXXL} * 2 + ${tokens.spacingVerticalXXS})`;

export const useStyles = makeStyles({
  app: {
    maxWidth: CONTENT_MAX_WIDTH,
    ...shorthands.margin(0, 'auto'),
    paddingTop: `calc(${TITLEBAR_HEIGHT} + ${tokens.spacingVerticalL})`,
    paddingBottom: `calc(${tokens.spacingVerticalXXXL} * 3)`,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
    color: tokens.colorNeutralForeground1,
  },
  intro: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalL),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase400,
  },

  // ===== 当日调课：左右两栏 =====
  dayLayout: {
    display: 'grid',
    gridTemplateColumns: `minmax(0, 1.35fr) minmax(${SUBJECTS_PANE_MIN_WIDTH}, 0.85fr)`,
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalL,
    alignItems: 'start',
  },
  pane: {
    minWidth: 0,
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  paneHeader: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    marginBottom: tokens.spacingVerticalM,
  },
  paneHeading: {
    minWidth: 0,
  },
  paneTitle: {
    ...shorthands.margin(0),
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  paneMeta: {
    ...shorthands.margin(tokens.spacingVerticalXS, 0, 0),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  paneTag: {
    flexShrink: 0,
    paddingTop: tokens.spacingVerticalXXS,
    paddingBottom: tokens.spacingVerticalXXS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold,
  },

  // ===== 课节 / 科目瓦片 =====
  lessonList: {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${LESSON_TILE_MIN_WIDTH}, 1fr))`,
    gap: tokens.spacingHorizontalS,
  },
  subjectList: {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${LESSON_TILE_MIN_WIDTH}, 1fr))`,
    gap: tokens.spacingHorizontalS,
  },
  weekSubjectList: {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, minmax(${SUBJECT_TILE_MIN_WIDTH}, 1fr))`,
    gap: tokens.spacingHorizontalS,
  },
  weekDayLessonList: {
    display: 'grid',
    gridTemplateColumns: '1fr',
    gap: tokens.spacingHorizontalS,
  },
  tile: {
    justifyContent: 'flex-start',
    height: 'auto',
    whiteSpace: 'normal',
    textAlign: 'left',
    fontWeight: tokens.fontWeightRegular,
    transitionProperty: 'background-color, border-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  lessonButton: {
    minHeight: LESSON_MIN_HEIGHT,
    minWidth: 0,
  },
  weekLessonButton: {
    minHeight: WEEK_LESSON_MIN_HEIGHT,
  },
  subjectButton: {
    minHeight: SUBJECT_MIN_HEIGHT,
    minWidth: 0,
  },
  tileSelected: {
    borderTopColor: tokens.colorBrandStroke1,
    borderRightColor: tokens.colorBrandStroke1,
    borderBottomColor: tokens.colorBrandStroke1,
    borderLeftColor: tokens.colorBrandStroke1,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    '&:hover': {
      backgroundColor: tokens.colorBrandBackground2Hover,
      borderTopColor: tokens.colorBrandStroke1,
      borderRightColor: tokens.colorBrandStroke1,
      borderBottomColor: tokens.colorBrandStroke1,
      borderLeftColor: tokens.colorBrandStroke1,
      color: tokens.colorBrandForeground2,
    },
    '&:hover:active': {
      backgroundColor: tokens.colorBrandBackground2Pressed,
      color: tokens.colorBrandForeground2Pressed,
    },
  },
  tileText: {
    display: 'block',
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  tileMeta: {
    display: 'block',
    marginBottom: tokens.spacingVerticalXS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
  },
  tileName: {
    display: 'block',
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  tileNameSelected: {
    fontWeight: tokens.fontWeightSemibold,
  },
  subjectValue: {
    display: 'block',
    marginTop: tokens.spacingVerticalXXS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
  },
  empty: {
    gridColumn: '1 / -1',
    paddingTop: tokens.spacingVerticalXXL,
    paddingBottom: tokens.spacingVerticalXXL,
    paddingLeft: tokens.spacingHorizontalSNudge,
    paddingRight: tokens.spacingHorizontalSNudge,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    textAlign: 'center',
  },

  // ===== 一周视图 =====
  weekView: {
    display: 'flex',
    flexDirection: 'column',
  },
  weekScroll: {
    overflowX: 'auto',
    paddingTop: tokens.spacingHorizontalXXS,
    paddingBottom: tokens.spacingVerticalS,
  },
  weekGrid: {
    display: 'grid',
    gridTemplateColumns: `repeat(7, minmax(${SUBJECT_TILE_MIN_WIDTH}, 1fr))`,
    columnGap: tokens.spacingHorizontalS,
    minWidth: WEEK_GRID_MIN_WIDTH,
  },
  weekDay: {
    minWidth: 0,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalSNudge,
    paddingRight: tokens.spacingHorizontalSNudge,
  },
  weekDayHeader: {
    minHeight: WEEK_DAY_HEADER_HEIGHT,
    marginBottom: tokens.spacingVerticalSNudge,
  },
  weekDayTitle: {
    display: 'inline',
    ...shorthands.margin(0),
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  weekDayDate: {
    float: 'right',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  weekDayMeta: {
    ...shorthands.margin(tokens.spacingVerticalXS, 0, 0),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  weekSubjects: {
    marginTop: tokens.spacingVerticalM,
  },

  // ===== 状态与底栏 =====
  status: {
    minHeight: tokens.spacingVerticalXL,
    marginTop: tokens.spacingVerticalM,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  statusError: {
    color: tokens.colorStatusDangerForeground1,
  },
  footer: {
    position: 'fixed',
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 90,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
  },
  footerLeading: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalL,
  },
  footerActions: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
  },
});
