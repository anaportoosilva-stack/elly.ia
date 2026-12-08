import { CSSProperties } from 'react';
import { UserProfile } from '../types/elly';

export type SupportedSizeOption = 'pequeno' | 'medio' | 'grande' | 'muito-grande';
export type SupportedLineSpacing =
  | 'compacto'
  | 'normal'
  | 'amplo'
  | 'muito-amplo'
  | 'padrao'
  | 'confortavel';

export interface AppearanceConfig {
  menuSize: SupportedSizeOption;
  titleSize: SupportedSizeOption;
  compact: boolean;
  reduceMotion: boolean;
  lineSpacing: SupportedLineSpacing;
  cssVars: CSSProperties;
}

export function getAppearanceConfig(profile?: Partial<UserProfile>): AppearanceConfig {
  const menuSize: SupportedSizeOption = profile?.menuSize || 'medio';
  const titleSize: SupportedSizeOption = profile?.titleSize || 'medio';
  const compact = Boolean(profile?.compactInterface);
  const reduceMotion = Boolean(profile?.reduceMotion);
  const lineSpacing = (profile?.lineSpacing || 'normal') as SupportedLineSpacing;

  const menuScale =
    menuSize === 'pequeno'
      ? '0.88'
      : menuSize === 'grande'
        ? '1.08'
        : menuSize === 'muito-grande'
          ? '1.16'
          : '1';
  const titleScale =
    titleSize === 'pequeno'
      ? '0.86'
      : titleSize === 'grande'
        ? '1.16'
        : titleSize === 'muito-grande'
          ? '1.26'
          : '1';

  const lineHeight =
    lineSpacing === 'compacto'
      ? '1.38'
      : lineSpacing === 'amplo' || lineSpacing === 'confortavel'
        ? '1.78'
        : lineSpacing === 'muito-amplo'
          ? '1.98'
          : '1.56';

  const densityPadding = compact ? '0.68rem' : '1rem';

  return {
    menuSize,
    titleSize,
    compact,
    reduceMotion,
    lineSpacing,
    cssVars: {
      '--elly-menu-scale': menuScale,
      '--elly-title-scale': titleScale,
      '--elly-line-height': lineHeight,
      '--elly-density-pad': densityPadding,
    } as CSSProperties,
  };
}
