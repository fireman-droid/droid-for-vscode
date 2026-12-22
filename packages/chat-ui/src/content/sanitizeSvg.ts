const DISALLOWED_SVG_TAGS = new Set([
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video',
  'applet',
  'base',
  'link',
  'meta',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'handler',
  'animate',
  'set',
  'animatemotion',
  'animatetransform',
]);

const UNSAFE_CSS_PATTERN = /@import|url\s*\(|expression\s*\(/i;

export type SanitizedSvg =
  | { readonly ok: true; readonly markup: string; readonly width: number; readonly height: number }
  | { readonly ok: false };

function parseViewBoxDimensions(svg: SVGSVGElement): { readonly width: number; readonly height: number } {
  const rawViewBox = svg.getAttribute('viewBox');
  if (rawViewBox) {
    const parts = rawViewBox.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every((value) => Number.isFinite(value)) && parts[2]! > 0 && parts[3]! > 0) {
      return { width: parts[2]!, height: parts[3]! };
    }
  }
  const width = Number.parseFloat(svg.getAttribute('width') ?? '');
  const height = Number.parseFloat(svg.getAttribute('height') ?? '');
  if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
    if (!rawViewBox) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    return { width, height };
  }
  return { width: 640, height: 360 };
}

export function sanitizeSvgMarkup(raw: string): SanitizedSvg {
  const trimmed = raw.trim();
  if (!trimmed || typeof DOMParser === 'undefined') return { ok: false };
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(trimmed, 'image/svg+xml');
  } catch {
    return { ok: false };
  }
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    return { ok: false };
  }

  const stack: Element[] = [root];
  while (stack.length > 0) {
    const current = stack.pop()!;
    const tag = current.tagName.toLowerCase();
    if (current !== root && DISALLOWED_SVG_TAGS.has(tag)) {
      current.remove();
      continue;
    }
    if (tag === 'style' && UNSAFE_CSS_PATTERN.test(current.textContent ?? '')) {
      current.textContent = '';
    }
    for (const attribute of Array.from(current.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith('on')) {
        current.removeAttribute(attribute.name);
        continue;
      }
      if (name === 'style' && UNSAFE_CSS_PATTERN.test(attribute.value)) {
        current.removeAttribute(attribute.name);
        continue;
      }
      if ((name === 'href' || name === 'xlink:href' || name === 'src') && !attribute.value.trim().startsWith('#')) {
        current.removeAttribute(attribute.name);
      }
    }
    for (const child of Array.from(current.children)) {
      stack.push(child);
    }
  }

  const size = parseViewBoxDimensions(root as unknown as SVGSVGElement);
  root.removeAttribute('width');
  root.removeAttribute('height');
  if (!root.getAttribute('preserveAspectRatio')) {
    root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  }
  if (!root.getAttribute('xmlns')) {
    root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  const markup = new XMLSerializer().serializeToString(root);
  return { ok: true, markup, width: size.width, height: size.height };
}
