import { describe, expect, it } from 'vitest';
import {
  normalizeLookPreset,
  parseAtlasUrlState,
  resolveLegacySystemIds,
  serializeAtlasUrlHash,
} from '../atlasUrlState';

describe('atlasUrlState', () => {
  it('parses multi-system RASA-style query params', () => {
    const state = parseAtlasUrlState(
      new URLSearchParams('body=male&systems=cardiac,arterial,nervous,venous,skeletal&view=oblique&fma=FMA15742'),
    );
    expect(state).toEqual({
      body: 'male',
      systems: ['cardiac', 'arterial', 'nervous', 'venous', 'skeletal'],
      view: 'iso',
      fma: 'FMA15742',
    });
  });

  it('maps legacy single-system links transparently', () => {
    expect(resolveLegacySystemIds('muscles_fascia')).toEqual(['muscular']);
    expect(resolveLegacySystemIds('digestive')).toEqual(['alimentary']);
    expect(resolveLegacySystemIds('reproductive')).toEqual(['genital']);
    expect(resolveLegacySystemIds('cardiovascular')).toEqual(['cardiac', 'arterial', 'venous']);

    const parsed = parseAtlasUrlState(new URLSearchParams('system=cardiovascular&fma=FMA7234'));
    expect(parsed.systems).toEqual(['cardiac', 'arterial', 'venous']);
    expect(parsed.fma).toBe('FMA7234');
  });

  it('round-trips serialized hash URLs and ignores unknown systems', () => {
    const hash = serializeAtlasUrlHash({
      systems: ['skeletal', 'muscular', 'integumentary', 'skeletal'],
      view: 'front',
      fma: 'FMA13295',
    });
    expect(hash).toBe('#/atlas?body=male&systems=skeletal%2Cmuscular&view=front&fma=FMA13295');

    const [, qs] = hash.split('?');
    const reparsed = parseAtlasUrlState(new URLSearchParams(qs));
    expect(reparsed.systems).toEqual(['skeletal', 'muscular']);
    expect(reparsed.view).toBe('front');
    expect(reparsed.fma).toBe('FMA13295');
    expect(normalizeLookPreset('invalid')).toBeNull();
  });
});
