import { makeStyles, shorthands, tokens } from '@fluentui/react-components';

// 课程融合窗口的全部样式：Griffel makeStyles + Fluent 语义 token。
// 不再依赖 tokens.css / chrome.css / course-fusion.css，窗口材质由主进程 Mica 提供。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';
const CONTENT_MAX_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 22)`;
const LESSON_TILE_MIN_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 4 + ${tokens.spacingHorizontalXS})`;
const LESSON_MIN_HEIGHT = `calc(${tokens.spacingVerticalXXXL} * 2 - ${tokens.spacingVerticalSNudge})`;
const TARGET_MIN_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 6)`;
const TARGET_MIN_HEIGHT = `calc(${tokens.spacingVerticalXXXL})`;
const PANEL_PADDING_VERTICAL = `calc(${tokens.spacingVerticalL} + ${tokens.spacingVerticalXXS})`;

export const useStyles = makeStyles({
  app: {
    maxWidth: CONTENT_MAX_WIDTH,
    ...shorthands.margin(0, 'auto'),
    paddingTop: `calc(${TITLEBAR_HEIGHT} + ${tokens.spacingVerticalL})`,
    paddingBottom: tokens.spacingVerticalXXXL,
    paddingLeft: tokens.spacingHorizontalXXL,
    paddingRight: tokens.spacingHorizontalXXL,
    color: tokens.colorNeutralForeground1,
  },
  intro: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalL),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase400,
  },
  panel: {
    paddingTop: PANEL_PADDING_VERTICAL,
    paddingBottom: PANEL_PADDING_VERTICAL,
    paddingLeft: tokens.spacingHorizontalXL,
    paddingRight: tokens.spacingHorizontalXL,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  fieldLabel: {
    display: 'block',
    ...shorthands.margin(0, 0, tokens.spacingVerticalXS),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },

  // ===== 当前加载的课表（不可切换） =====
  current: {
    display: 'flex',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalMNudge,
  },
  currentName: {
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  tempTag: {
    marginLeft: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalXXS,
    paddingBottom: tokens.spacingVerticalXXS,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
    fontStyle: 'normal',
    fontWeight: tokens.fontWeightSemibold,
  },
  empty: {
    marginTop: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    textAlign: 'center',
  },

  // ===== 课节瓦片 =====
  lessons: {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${LESSON_TILE_MIN_WIDTH}, 1fr))`,
    gap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalL,
  },
  lessonButton: {
    justifyContent: 'flex-start',
    minHeight: LESSON_MIN_HEIGHT,
    minWidth: 0,
    height: 'auto',
    whiteSpace: 'normal',
    textAlign: 'left',
    fontWeight: tokens.fontWeightRegular,
    transitionProperty: 'background-color, border-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  tileText: {
    display: 'block',
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  lessonMeta: {
    display: 'block',
    marginBottom: tokens.spacingVerticalXS,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightRegular,
  },
  lessonName: {
    display: 'block',
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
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
  tileNameSelected: {
    fontWeight: tokens.fontWeightSemibold,
  },

  // ===== 融合目标 =====
  choices: {
    display: 'none',
    marginTop: tokens.spacingVerticalL,
    paddingTop: tokens.spacingVerticalL,
    borderTop: `1px solid ${tokens.colorNeutralStroke3}`,
  },
  choicesVisible: {
    display: 'block',
  },
  choicesHint: {
    ...shorthands.margin(tokens.spacingVerticalXS, 0, tokens.spacingVerticalMNudge),
  },
  targetList: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalS,
    rowGap: tokens.spacingVerticalS,
  },
  targetButton: {
    flex: `1 1 ${TARGET_MIN_WIDTH}`,
    justifyContent: 'flex-start',
    minHeight: TARGET_MIN_HEIGHT,
    minWidth: 0,
    height: 'auto',
    whiteSpace: 'normal',
    textAlign: 'left',
    fontWeight: tokens.fontWeightRegular,
    transitionProperty: 'background-color, border-color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  targetIcon: {
    color: tokens.colorNeutralForeground3,
  },
  targetIconSelected: {
    color: tokens.colorBrandForeground1,
  },
  optionCheckbox: {
    marginTop: tokens.spacingVerticalL,
  },

  // ===== 状态与操作 =====
  status: {
    minHeight: tokens.spacingVerticalXL,
    marginTop: tokens.spacingVerticalM,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  actions: {
    display: 'flex',
    justifyContent: 'flex-end',
    columnGap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalL,
  },
});
