import { makeStyles, shorthands, tokens } from '@fluentui/react-components';
import { FONT_DISPLAY } from '../../common/fonts.js';

// 退出确认窗口的全部样式：Griffel makeStyles + Fluent 语义 token。
// 整窗无边框窗口（保留 TitleBar），因此不使用页面内 <Dialog>。

import { TITLEBAR_HEIGHT } from '../../common/layout.js';

export const useStyles = makeStyles({
  root: {
    position: 'fixed',
    top: TITLEBAR_HEIGHT,
    left: 0,
    right: 0,
    bottom: 0,
    display: 'flex',
    flexDirection: 'column',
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
    whiteSpace: 'pre-wrap',
  },
  toolbar: {
    flex: '0 0 auto',
    marginTop: 'auto',
    display: 'flex',
    justifyContent: 'flex-end',
    columnGap: tokens.spacingHorizontalS,
  },
});
