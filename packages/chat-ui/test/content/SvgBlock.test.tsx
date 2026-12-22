// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiEnvironmentProvider } from '../../src/environment';
import { Markdown } from '../../src/content/Markdown';
import { sanitizeSvgMarkup } from '../../src/content/sanitizeSvg';

afterEach(cleanup);

describe('SvgBlock and SVG sanitization', () => {
  it('strips script tags, event handlers, and unsafe URLs before rendering SVG markup', () => {
    const dirty = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40" onload="alert(1)">',
      '<script>alert(2)</script>',
      '<foreignObject width="20" height="20"><div xmlns="http://www.w3.org/1999/xhtml">bad</div></foreignObject>',
      '<a href="javascript:alert(3)"><rect width="120" height="40" fill="red" onclick="alert(4)"/></a>',
      '<path d="M0 20 L120 20" stroke="#7c5cff" />',
      '</svg>',
    ].join('');
    const result = sanitizeSvgMarkup(dirty);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.markup).not.toMatch(/<script/i);
    expect(result.markup).not.toMatch(/foreignObject/i);
    expect(result.markup).not.toMatch(/onload|onclick|javascript:/i);
    expect(result.markup).toContain('#7c5cff');
    expect(result.width).toBe(120);
    expect(result.height).toBe(40);
  });

  it('renders a live SVG graphic after streaming settles and toggles cleanly between preview and source', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80"><path d="M0 60 L240 10" stroke="#7c5cff"/></svg>\n';
    const text = `\`\`\`svg\n${svg}\`\`\``;
    const copyText = vi.fn(async () => {});
    const { rerender } = render(
      <UiEnvironmentProvider value={{ assistantName: 'Droid', copyText }}>
        <Markdown text={text} streaming />
      </UiEnvironmentProvider>,
    );
    expect(screen.getByRole('region', { name: 'svg code' }).textContent).toBe(svg);

    rerender(
      <UiEnvironmentProvider value={{ assistantName: 'Droid', copyText }}>
        <Markdown text={text} streaming={false} />
      </UiEnvironmentProvider>,
    );
    expect(screen.getByRole('img', { name: 'SVG graphic' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'View source' }));
    expect(screen.getByRole('region', { name: 'svg code' }).textContent).toBe(svg);

    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await waitFor(() => expect(copyText).toHaveBeenCalledWith(svg));

    fireEvent.click(screen.getByRole('button', { name: 'Hide source' }));
    expect(screen.getByRole('img', { name: 'SVG graphic' })).toBeTruthy();
  });
});
