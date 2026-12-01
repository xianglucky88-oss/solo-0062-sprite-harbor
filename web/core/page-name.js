const tag=page=>String(page+1).padStart(2,'0');
export function pageName(page) { return `sprites-${tag(page)}.png`; }
export function mipPageName(level,page) { return `sprites-l${level}-${tag(page)}.png`; }
export function mipManifestName(level,page) { return `sprites-l${level}-${tag(page)}.json`; }
