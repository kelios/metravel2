import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { render } from '@testing-library/react-native';

import { MapScreenShell } from '@/components/MapPage/MapScreenParts/MapScreenShell';
import { getStyles } from '@/screens/tabs/map.styles';

// #2155 — on iPad (≥ 768pt) the desktop chrome must sit in ONE row with the
// map host; a column gave the host 0pt height and an empty screen.
describe('MapScreenShell on native tablet width (#2155)', () => {
  const originalOS = Platform.OS;
  const themedColors: any = {
    background: '#ffffff',
    surface: '#ffffff',
    surfaceMuted: '#f5f5f5',
    surfaceAlpha40: 'rgba(255,255,255,0.4)',
    borderLight: '#eeeeee',
    overlay: 'rgba(0,0,0,0.35)',
    shadows: {
      medium: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
      heavy: { shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
    },
    boxShadows: { card: '0 1px 2px rgba(0,0,0,0.1)', medium: '0 6px 16px rgba(0,0,0,0.12)' },
  };

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS });
  });

  const renderShell = async (isMobile: boolean, statusBarBackdrop?: { height: number; backgroundColor: string }) => {
    const styles = getStyles(isMobile, 0, themedColors);
    const utils = await render(
      <MapScreenShell
        styles={styles}
        statusBarBackdrop={statusBarBackdrop}
        seoBlock={null}
        isMobile={isMobile}
        mapComponent={<View testID="map-canvas" />}
        chrome={
          <View testID="panel">
            <Text>panel</Text>
          </View>
        }
      />,
    );
    // The host node that holds the chrome as a DIRECT child is the shell row.
    const findParentOf = (node: any, testID: string): any => {
      if (!node || typeof node !== 'object') return null;
      const kids: any[] = node.children ?? [];
      if (kids.some((kid) => kid?.props?.testID === testID)) return node;
      for (const kid of kids) {
        const found = findParentOf(kid, testID);
        if (found) return found;
      }
      return null;
    };
    const row = findParentOf(utils.toJSON(), 'panel');
    return { ...utils, row };
  };
  const hasCanvas = (node: any): boolean =>
    node?.props?.testID === 'map-canvas' || (node?.children ?? []).some(hasCanvas);

  it.each(['android', 'ios'])('#5409 %s: the status bar covers only the inset and lets touches through', async (os) => {
    Object.defineProperty(Platform, 'OS', { value: os });
    const backdrop = { height: 38, backgroundColor: '#18241f' };
    const screen = await renderShell(true, backdrop);
    const overlay = screen.getByTestId('map-status-bar-backdrop');
    expect(overlay.props.pointerEvents).toBe('none');
    expect(StyleSheet.flatten(overlay.props.style)).toMatchObject({
      position: 'absolute', top: 0, left: 0, right: 0, ...backdrop,
    });
    expect(screen.row.children[0].children.map((node: { props: { testID: string } }) => node.props.testID))
      .toEqual(['map-canvas', 'map-status-bar-backdrop']);
    await screen.unmount();
    const tablet = await renderShell(false, backdrop);
    expect(tablet.queryByTestId('map-status-bar-backdrop')).toBeNull();
    await tablet.unmount();
    const landscape = await renderShell(true, { ...backdrop, height: 0 });
    expect(landscape.queryByTestId('map-status-bar-backdrop')).toBeNull();
  });

  it('ios, isMobile=false: panel then map host in one row container', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios' });
    const { row } = await renderShell(false);

    expect(StyleSheet.flatten(row.props.style).flexDirection).toBe('row');
    const siblings = row.children as any[];
    expect(siblings).toHaveLength(2);
    expect(siblings[0].props.testID).toBe('panel');
    expect(StyleSheet.flatten(siblings[1].props.style).flex).toBe(1);
    expect(hasCanvas(siblings[1])).toBe(true);
  });

  it('ios, isMobile=true: column container, chrome after the full-bleed host', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios' });
    const { row } = await renderShell(true);

    expect(StyleSheet.flatten(row.props.style).flexDirection).toBe('column');
    const siblings = row.children as any[];
    expect(hasCanvas(siblings[0])).toBe(true);
    expect(siblings[siblings.length - 1].props.testID).toBe('panel');
  });
});
