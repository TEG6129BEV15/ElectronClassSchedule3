import { makeStyles, shorthands, tokens } from '@fluentui/react-components';
import { FONT_DISPLAY } from '../../common/fonts.js';

// 课表选择对话框窗口的全部样式：Griffel makeStyles + Fluent 语义 token。
// 整窗无边框窗口（保留 TitleBar），因此不使用页面内 <Dialog>。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';
const OPTION_MIN_HEIGHT = `calc(${tokens.spacingVerticalXXXL} + ${tokens.spacingVerticalXXS})`;

export const useStyles = makeStyles({
  root: {
    position: 'fixed',
    top: TITLEBAR_HEIGHT,
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    paddingTop: tokens.spacingVerticalXL,
    paddingBottom: tokens.spacingVerticalL,
    paddingLeft: tokens.spacingHorizontalXXL,
    paddingRight: tokens.spacingHorizontalXXL,
  },
  title: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalSNudge),
    fontFamily: FONT_DISPLAY,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeHero700,
    lineHeight: tokens.lineHeightHero700,
    fontWeight: tokens.fontWeightSemibold,
    letterSpacing: '-0.02em',
  },
  subtitle: {
    ...shorthands.margin(0, 0, tokens.spacingVerticalL),
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  buttonList: {
    flex: '1 1 auto',
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalSNudge,
    marginBottom: tokens.spacingVerticalM,
    paddingTop: tokens.spacingVerticalXXS,
    paddingBottom: tokens.spacingVerticalXXS,
    paddingLeft: tokens.spacingHorizontalXXS,
    paddingRight: tokens.spacingHorizontalXXS,
    overflowY: 'auto',
  },
  // 选项按钮：整行左对齐，默认项以品牌色表达“已选择”
  optionButton: {
    width: '100%',
    flexShrink: 0,
    justifyContent: 'flex-start',
    minHeight: OPTION_MIN_HEIGHT,
    height: 'auto',
    whiteSpace: 'normal',
    textAlign: 'left',
    fontWeight: tokens.fontWeightRegular,
  },
  optionDefault: {
    borderTopColor: tokens.colorBrandStroke1,
    borderRightColor: tokens.colorBrandStroke1,
    borderBottomColor: tokens.colorBrandStroke1,
    borderLeftColor: tokens.colorBrandStroke1,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground2,
    fontWeight: tokens.fontWeightSemibold,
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
  toolbar: {
    flex: '0 0 auto',
    display: 'flex',
    justifyContent: 'flex-end',
    columnGap: tokens.spacingHorizontalS,
    marginTop: tokens.spacingVerticalS,
  },
});
