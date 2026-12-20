import { makeStyles, shorthands, tokens } from '@fluentui/react-components';

// 首次启动欢迎向导的全部样式：Griffel makeStyles + Fluent 语义 token。
// 不再依赖 tokens.css / chrome.css / welcome.css，窗口材质由主进程 Mica 提供。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';
const STEPS_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 7 + ${tokens.spacingHorizontalS})`;
const LOGO_SIZE = `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalS})`;
const STEP_INDEX_SIZE = `calc(${tokens.spacingHorizontalXL})`;
const FIELD_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 10)`;
const SLIDER_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 14 + ${tokens.spacingHorizontalS})`;
const SLIDER_VALUE_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 2 + ${tokens.spacingHorizontalM})`;
const DONE_ICON_SIZE = `calc(${tokens.spacingVerticalXXXL} * 2)`;
const DONE_HINT_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 13)`;
const CONTENT_PADDING_TOP = `calc(${tokens.spacingVerticalXXL} + ${tokens.spacingVerticalXS})`;
const CONTENT_PADDING_SIDE = `calc(${tokens.spacingHorizontalXXXL} + ${tokens.spacingHorizontalXXS})`;
const BRAND_PADDING_BOTTOM = `calc(${tokens.spacingVerticalXL})`;

export const useStyles = makeStyles({
  // ===== 窗口骨架 =====
  app: {
    position: 'fixed',
    top: TITLEBAR_HEIGHT,
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
  },
  body: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
  },

  // ===== 左侧步骤导航 =====
  steps: {
    width: STEPS_WIDTH,
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    paddingTop: tokens.spacingVerticalXL,
    paddingBottom: tokens.spacingVerticalXL,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
    borderRight: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalXS,
    paddingBottom: BRAND_PADDING_BOTTOM,
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    flex: `0 0 ${LOGO_SIZE}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  brandName: {
    display: 'block',
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  brandDesc: {
    ...shorthands.margin(tokens.spacingVerticalXXS, 0, 0),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  step: {
    display: 'flex',
    alignItems: 'flex-start',
    columnGap: tokens.spacingHorizontalMNudge,
    paddingTop: tokens.spacingVerticalMNudge,
    paddingBottom: tokens.spacingVerticalMNudge,
    paddingLeft: tokens.spacingHorizontalMNudge,
    paddingRight: tokens.spacingHorizontalMNudge,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground3,
    transitionProperty: 'background-color, color',
    transitionDuration: tokens.durationFast,
    transitionTimingFunction: tokens.curveEasyEase,
  },
  stepActive: {
    backgroundColor: tokens.colorNeutralBackground2Selected,
    color: tokens.colorNeutralForeground1,
  },
  stepDone: {
    color: tokens.colorNeutralForeground1,
  },
  stepIndex: {
    width: STEP_INDEX_SIZE,
    height: STEP_INDEX_SIZE,
    flex: `0 0 ${STEP_INDEX_SIZE}`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.borderRadiusCircular,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase100,
    '& svg': {
      fontSize: tokens.fontSizeBase200,
    },
  },
  stepIndexMarked: {
    backgroundColor: tokens.colorBrandBackground,
    border: `1px solid ${tokens.colorBrandBackground}`,
    color: tokens.colorNeutralForegroundOnBrand,
  },
  stepText: {
    minWidth: 0,
  },
  stepLabel: {
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  stepDesc: {
    marginTop: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    color: tokens.colorNeutralForeground3,
  },

  // ===== 右侧内容 =====
  main: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    paddingTop: CONTENT_PADDING_TOP,
    paddingBottom: tokens.spacingVerticalXL,
    paddingLeft: CONTENT_PADDING_SIDE,
    paddingRight: CONTENT_PADDING_SIDE,
  },
  content: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
  },
  loading: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  panelTitle: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalS),
    fontSize: tokens.fontSizeBase600,
    lineHeight: tokens.lineHeightBase600,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  hint: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalXL),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase400,
  },
  fieldControl: {
    display: 'block',
    maxWidth: FIELD_WIDTH,
    marginBottom: tokens.spacingVerticalL,
  },
  sliderBlock: {
    maxWidth: SLIDER_WIDTH,
    marginBottom: tokens.spacingVerticalXL,
  },
  sliderRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
  },
  slider: {
    flex: '1 1 auto',
    minWidth: 0,
  },
  sliderValue: {
    flex: '0 0 auto',
    minWidth: SLIDER_VALUE_WIDTH,
    textAlign: 'right',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    fontVariantNumeric: 'tabular-nums',
  },
  switchList: {
    display: 'flex',
    flexDirection: 'column',
  },
  switchItem: {
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalM,
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
    '&:last-child': {
      borderBottomStyle: 'none',
    },
  },
  switchDesc: {
    ...shorthands.margin(tokens.spacingVerticalXS, 0, 0),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
  },
  done: {
    paddingTop: `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalS})`,
    textAlign: 'center',
  },
  doneIcon: {
    width: DONE_ICON_SIZE,
    height: DONE_ICON_SIZE,
    ...shorthands.margin(0, 'auto', tokens.spacingVerticalL),
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
    fontSize: tokens.fontSizeHero800,
    lineHeight: tokens.lineHeightHero800,
  },
  doneHint: {
    maxWidth: DONE_HINT_WIDTH,
    ...shorthands.margin(0, 'auto'),
    textAlign: 'center',
  },

  // ===== 底部操作栏 =====
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalL,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  footerRight: {
    display: 'flex',
    columnGap: tokens.spacingHorizontalMNudge,
  },
});
