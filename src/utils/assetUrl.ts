/// <reference types="vite/client" />

export function resolveAssetUrl(assetPath: string): string {
  const clean = assetPath.replace(/^\/+/, '');
  const base = import.meta.env.BASE_URL || './';
  return base.endsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
}
