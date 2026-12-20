import { makeStyles, shorthands, tokens } from '@fluentui/react-components';

// 提前放学窗口的全部样式：Griffel makeStyles + Fluent 语义 token。
// 不再依赖 tokens.css / chrome.css / early-dismissal.css，窗口材质由主进程 Mica 提供。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';
const CONTENT_MAX_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 14 + ${tokens.spacingHorizontalL})`;
const TIME_INPUT_MIN_WIDTH = `calc(${tokens.spacingHorizontalXXXL} * 4 + ${tokens.spacingHorizontalM})`;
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
  current: {
    display: 'flex',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    columnGap: tokens.spacingHorizontalMNudge,
    paddingBottom: tokens.spacingVerticalM,
    borderBottom: `1px solid ${tokens.colorNeutralStroke3}`,
  },
  currentValue: {
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  currentValueActive: {
    color: tokens.colorBrandForeground1,
  },
  form: {
    marginTop: tokens.spacingVerticalL,
  },
  inputRow: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalXS,
  },
  timeInput: {
    minWidth: TIME_INPUT_MIN_WIDTH,
  },
  status: {
    minHeight: tokens.spacingVerticalXL,
    marginTop: tokens.spacingVerticalM,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
});
